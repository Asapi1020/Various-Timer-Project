import stationCoordinates from "../../scripts/data/code_p.json";
import type { Earthquake } from "../domain";
import { DEFAULT_SCALE_STYLE, SCALE_STYLE_MAP, formatScale } from "../domain/earthquake";
import { type Raster, decodePng, encodeRgbaPng } from "./PngRaster";

const TILE_URL = "https://cyberjapandata.gsi.go.jp/xyz/pale";
const TILE_SIZE = 256;
const OUTPUT_SIZE = 1024;
const MARKER_RADIUS = 18;
const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const CACHE_MAX_ENTRIES = 128;
const SCALE_LABEL: Readonly<Record<number, string>> = {
	10: "1",
	20: "2",
	30: "3",
	40: "4",
	45: "5",
	50: "5",
	55: "6",
	60: "6",
	70: "7",
};

type Point = NonNullable<Earthquake.Data["points"]>[number];
type LocatedPoint = { point: Point; latitude: number; longitude: number };
type PositionedPoint = { point: Point; x: number; y: number };

const tileCache = new Map<string, { image: Buffer; expiresAt: number }>();
const pendingTiles = new Map<string, Promise<Buffer>>();
let tileFailureBackoffUntil = 0;

export async function createGsiEarthquakeMap(points: Earthquake.Data["points"]): Promise<Buffer | undefined> {
	if (!points?.length) {
		return undefined;
	}
	const located = points.flatMap((point): LocatedPoint[] => {
		const address = point.addr.trim();
		const coordinate =
			stationCoordinates[address as keyof typeof stationCoordinates] ??
			stationCoordinates[`${address}*` as keyof typeof stationCoordinates] ??
			stationCoordinates[`${point.pref}${address}` as keyof typeof stationCoordinates] ??
			stationCoordinates[`${point.pref}${address}*` as keyof typeof stationCoordinates];
		if (!coordinate) {
			return [];
		}
		return [{ point, latitude: coordinate[0] / 100, longitude: coordinate[1] / 100 }];
	});
	if (!located.length) {
		return undefined;
	}

	const { image, positioned } = await composeGsiTiles(located);
	drawMarkers(image, positioned);
	return encodeRgbaPng(image);
}

async function composeGsiTiles(points: LocatedPoint[]): Promise<{ image: Raster; positioned: PositionedPoint[] }> {
	const baseCoordinates = points.map(({ latitude, longitude }) => worldPixel(latitude, longitude, 0));
	const spreadX = getSpread(baseCoordinates.map(({ x }) => x));
	const spreadY = getSpread(baseCoordinates.map(({ y }) => y));
	const zoom = Math.max(
		5,
		Math.min(12, Math.floor(Math.log2((OUTPUT_SIZE * 0.68) / Math.max(spreadX, spreadY, 0.01)))),
	);
	const projected = points.map(({ point, latitude, longitude }) => ({
		point,
		...worldPixel(latitude, longitude, zoom),
	}));
	const centerX = (Math.min(...projected.map(({ x }) => x)) + Math.max(...projected.map(({ x }) => x))) / 2;
	const centerY = (Math.min(...projected.map(({ y }) => y)) + Math.max(...projected.map(({ y }) => y))) / 2;
	const left = Math.floor(centerX - OUTPUT_SIZE / 2);
	const top = Math.floor(centerY - OUTPUT_SIZE / 2);
	const firstTileX = Math.floor(left / TILE_SIZE);
	const lastTileX = Math.floor((left + OUTPUT_SIZE - 1) / TILE_SIZE);
	const firstTileY = Math.floor(top / TILE_SIZE);
	const lastTileY = Math.floor((top + OUTPUT_SIZE - 1) / TILE_SIZE);
	const tileCount = 2 ** zoom;
	const tiles: Array<{ key: string; left: number; top: number }> = [];
	for (let y = firstTileY; y <= lastTileY; y++) {
		if (y < 0 || y >= tileCount) {
			continue;
		}
		for (let x = firstTileX; x <= lastTileX; x++) {
			const wrappedX = ((x % tileCount) + tileCount) % tileCount;
			tiles.push({ key: `${zoom}/${wrappedX}/${y}`, left: x * TILE_SIZE - left, top: y * TILE_SIZE - top });
		}
	}
	const tileImages = await loadTiles(tiles.map(({ key }) => key));
	const image: Raster = {
		width: OUTPUT_SIZE,
		height: OUTPUT_SIZE,
		pixels: Buffer.alloc(OUTPUT_SIZE * OUTPUT_SIZE * 4, 255),
	};
	for (let i = 0; i < tiles.length; i++) {
		compositeTile(image, decodePng(tileImages[i]), tiles[i].left, tiles[i].top);
	}
	return {
		image,
		positioned: projected.map(({ point, x, y }) => ({ point, x: Math.round(x - left), y: Math.round(y - top) })),
	};
}

function worldPixel(latitude: number, longitude: number, zoom: number): { x: number; y: number } {
	const radians = (Math.max(-85.05112878, Math.min(85.05112878, latitude)) * Math.PI) / 180;
	const worldSize = TILE_SIZE * 2 ** zoom;
	return {
		x: ((longitude + 180) / 360) * worldSize,
		y: ((1 - Math.asinh(Math.tan(radians)) / Math.PI) / 2) * worldSize,
	};
}

function getSpread(values: number[]): number {
	return Math.max(...values) - Math.min(...values);
}

async function loadTiles(keys: string[]): Promise<Buffer[]> {
	const images = new Array<Buffer>(keys.length);
	let index = 0;
	const workers = Array.from({ length: Math.min(4, keys.length) }, async () => {
		while (index < keys.length) {
			const current = index++;
			images[current] = await getTile(keys[current]);
		}
	});
	await Promise.all(workers);
	return images;
}

async function getTile(key: string): Promise<Buffer> {
	const now = Date.now();
	const cached = tileCache.get(key);
	if (cached && cached.expiresAt > now) {
		tileCache.delete(key);
		tileCache.set(key, cached);
		return cached.image;
	}
	if (now < tileFailureBackoffUntil) {
		throw new Error("GSI tile requests are temporarily backed off");
	}
	const pending = pendingTiles.get(key);
	if (pending) {
		return pending;
	}
	const request = (async () => {
		const response = await fetch(`${TILE_URL}/${key}.png`, { signal: AbortSignal.timeout(7000) });
		if (!response.ok) {
			throw new Error(`GSI tile request failed: ${response.status}`);
		}
		const image = Buffer.from(await response.arrayBuffer());
		if (!image.length) {
			throw new Error("GSI returned an empty tile");
		}
		tileCache.set(key, { image, expiresAt: Date.now() + CACHE_TTL_MS });
		while (tileCache.size > CACHE_MAX_ENTRIES) {
			tileCache.delete(tileCache.keys().next().value as string);
		}
		return image;
	})();
	pendingTiles.set(key, request);
	try {
		return await request;
	} catch (error) {
		tileFailureBackoffUntil = Date.now() + 30_000;
		throw error;
	} finally {
		pendingTiles.delete(key);
	}
}

function compositeTile(destination: Raster, source: Raster, left: number, top: number): void {
	const startX = Math.max(0, left);
	const startY = Math.max(0, top);
	const endX = Math.min(destination.width, left + source.width);
	const endY = Math.min(destination.height, top + source.height);
	for (let y = startY; y < endY; y++) {
		for (let x = startX; x < endX; x++) {
			const sourceIndex = ((y - top) * source.width + x - left) * 4;
			const destinationIndex = (y * destination.width + x) * 4;
			const alpha = source.pixels[sourceIndex + 3] / 255;
			destination.pixels[destinationIndex] = Math.round(
				source.pixels[sourceIndex] * alpha + destination.pixels[destinationIndex] * (1 - alpha),
			);
			destination.pixels[destinationIndex + 1] = Math.round(
				source.pixels[sourceIndex + 1] * alpha + destination.pixels[destinationIndex + 1] * (1 - alpha),
			);
			destination.pixels[destinationIndex + 2] = Math.round(
				source.pixels[sourceIndex + 2] * alpha + destination.pixels[destinationIndex + 2] * (1 - alpha),
			);
		}
	}
}

function drawMarkers(image: Raster, points: PositionedPoint[]): void {
	points.sort((a, b) => a.point.scale - b.point.scale);
	for (const { point, x, y } of points) {
		const style = SCALE_STYLE_MAP[formatScale(point.scale)] ?? DEFAULT_SCALE_STYLE;
		const rgb = Number.parseInt(style.color.slice(1), 16);
		const color: [number, number, number, number] = [(rgb >> 16) & 255, (rgb >> 8) & 255, rgb & 255, 255];
		drawCircle(image, x, y, MARKER_RADIUS + 2, [255, 255, 255, 255]);
		drawCircle(image, x, y, MARKER_RADIUS, color);
		const label = SCALE_LABEL[point.scale];
		if (label) {
			drawDigit(image, x, y, label, color[0] + color[1] + color[2] < 360 ? 255 : 20);
		}
	}
}

function drawCircle(
	image: Raster,
	centerX: number,
	centerY: number,
	radius: number,
	color: [number, number, number, number],
): void {
	for (let y = Math.max(0, centerY - radius); y <= Math.min(image.height - 1, centerY + radius); y++) {
		for (let x = Math.max(0, centerX - radius); x <= Math.min(image.width - 1, centerX + radius); x++) {
			if ((x - centerX) ** 2 + (y - centerY) ** 2 > radius ** 2) {
				continue;
			}
			const index = (y * image.width + x) * 4;
			image.pixels[index] = color[0];
			image.pixels[index + 1] = color[1];
			image.pixels[index + 2] = color[2];
			image.pixels[index + 3] = 255;
		}
	}
}

const DIGITS: Readonly<Record<string, string[]>> = {
	"1": ["010", "110", "010", "010", "111"],
	"2": ["110", "001", "010", "100", "111"],
	"3": ["110", "001", "010", "001", "110"],
	"4": ["101", "101", "111", "001", "001"],
	"5": ["111", "100", "110", "001", "110"],
	"6": ["011", "100", "110", "101", "010"],
	"7": ["111", "001", "010", "010", "010"],
};
function drawDigit(image: Raster, centerX: number, centerY: number, digit: string, brightness: number): void {
	const glyph = DIGITS[digit];
	if (!glyph) {
		return;
	}
	const pixelSize = 3;
	const left = centerX - Math.floor((3 * pixelSize) / 2);
	const top = centerY - Math.floor((glyph.length * pixelSize) / 2);
	for (let y = 0; y < glyph.length; y++) {
		for (let x = 0; x < 3; x++) {
			if (glyph[y][x] !== "1") {
				continue;
			}
			for (let dy = 0; dy < pixelSize; dy++) {
				for (let dx = 0; dx < pixelSize; dx++) {
					const px = left + x * pixelSize + dx;
					const py = top + y * pixelSize + dy;
					if (px < 0 || py < 0 || px >= image.width || py >= image.height) {
						continue;
					}
					const index = (py * image.width + px) * 4;
					image.pixels[index] = brightness;
					image.pixels[index + 1] = brightness;
					image.pixels[index + 2] = brightness;
					image.pixels[index + 3] = 255;
				}
			}
		}
	}
}
