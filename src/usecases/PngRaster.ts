import { deflateSync, inflateSync } from "node:zlib";

const PNG_SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

export type Raster = { width: number; height: number; pixels: Buffer };

export function decodePng(png: Buffer): Raster {
	if (!png.subarray(0, 8).equals(PNG_SIGNATURE)) {
		throw new Error("Tile response is not a PNG image");
	}
	let width = 0;
	let height = 0;
	let bitDepth = 0;
	let colorType = 0;
	let palette: Buffer | undefined;
	let transparency: Buffer | undefined;
	const compressed: Buffer[] = [];
	for (let offset = 8; offset < png.length; ) {
		const length = png.readUInt32BE(offset);
		const kind = png.toString("ascii", offset + 4, offset + 8);
		const data = png.subarray(offset + 8, offset + 8 + length);
		if (kind === "IHDR") {
			width = data.readUInt32BE(0);
			height = data.readUInt32BE(4);
			bitDepth = data[8];
			colorType = data[9];
		} else if (kind === "PLTE") {
			palette = data;
		} else if (kind === "tRNS") {
			transparency = data;
		} else if (kind === "IDAT") {
			compressed.push(data);
		} else if (kind === "IEND") {
			break;
		}
		offset += length + 12;
	}
	const channelsByColorType: Readonly<Record<number, number>> = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };
	const channels = channelsByColorType[colorType];
	const indexedDepthIsSupported = colorType === 3 && [1, 2, 4, 8].includes(bitDepth) && Boolean(palette);
	const byteDepthIsSupported = colorType !== 3 && bitDepth === 8 && channels !== undefined;
	if (!indexedDepthIsSupported && !byteDepthIsSupported) {
		throw new Error(`Unsupported tile PNG format (color type ${colorType}, bit depth ${bitDepth})`);
	}
	const rowBytes = Math.ceil((width * channels * bitDepth) / 8);
	const raw = inflateSync(Buffer.concat(compressed));
	const rows = Buffer.alloc(rowBytes * height);
	const bpp = Math.max(1, Math.ceil((channels * bitDepth) / 8));
	for (let y = 0; y < height; y++) {
		const filter = raw[y * (rowBytes + 1)];
		for (let x = 0; x < rowBytes; x++) {
			const value = raw[y * (rowBytes + 1) + 1 + x];
			const left = x >= bpp ? rows[y * rowBytes + x - bpp] : 0;
			const up = y ? rows[(y - 1) * rowBytes + x] : 0;
			const upperLeft = y && x >= bpp ? rows[(y - 1) * rowBytes + x - bpp] : 0;
			let predictor = 0;
			if (filter === 1) {
				predictor = left;
			} else if (filter === 2) {
				predictor = up;
			} else if (filter === 3) {
				predictor = Math.floor((left + up) / 2);
			} else if (filter === 4) {
				predictor = paeth(left, up, upperLeft);
			} else if (filter !== 0) {
				throw new Error(`Unsupported PNG filter ${filter}`);
			}
			rows[y * rowBytes + x] = (value + predictor) & 255;
		}
	}
	const pixels = Buffer.alloc(width * height * 4);
	for (let y = 0; y < height; y++) {
		for (let x = 0; x < width; x++) {
			const dest = (y * width + x) * 4;
			if (colorType === 3) {
				const bit = x * bitDepth;
				const packed = rows[y * rowBytes + Math.floor(bit / 8)];
				const index = (packed >> (8 - bitDepth - (bit % 8))) & ((1 << bitDepth) - 1);
				pixels[dest] = palette?.[index * 3] ?? 0;
				pixels[dest + 1] = palette?.[index * 3 + 1] ?? 0;
				pixels[dest + 2] = palette?.[index * 3 + 2] ?? 0;
				pixels[dest + 3] = transparency?.[index] ?? 255;
			} else {
				const source = y * rowBytes + x * channels;
				if (colorType === 0) {
					pixels[dest] = pixels[dest + 1] = pixels[dest + 2] = rows[source];
					pixels[dest + 3] = 255;
				} else if (colorType === 2) {
					pixels[dest] = rows[source];
					pixels[dest + 1] = rows[source + 1];
					pixels[dest + 2] = rows[source + 2];
					pixels[dest + 3] = 255;
				} else if (colorType === 4) {
					pixels[dest] = pixels[dest + 1] = pixels[dest + 2] = rows[source];
					pixels[dest + 3] = rows[source + 1];
				} else {
					pixels[dest] = rows[source];
					pixels[dest + 1] = rows[source + 1];
					pixels[dest + 2] = rows[source + 2];
					pixels[dest + 3] = rows[source + 3];
				}
			}
		}
	}
	return { width, height, pixels };
}

function paeth(a: number, b: number, c: number): number {
	const p = a + b - c;
	const pa = Math.abs(p - a);
	const pb = Math.abs(p - b);
	const pc = Math.abs(p - c);
	return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}

export function encodeRgbaPng(image: Raster): Buffer {
	const rows = Buffer.alloc((image.width * 4 + 1) * image.height);
	for (let y = 0; y < image.height; y++) {
		const start = y * (image.width * 4 + 1);
		rows[start] = 0;
		image.pixels.copy(rows, start + 1, y * image.width * 4, (y + 1) * image.width * 4);
	}
	const header = Buffer.alloc(13);
	header.writeUInt32BE(image.width, 0);
	header.writeUInt32BE(image.height, 4);
	header[8] = 8;
	header[9] = 6;
	return Buffer.concat([
		PNG_SIGNATURE,
		chunk("IHDR", header),
		chunk("IDAT", deflateSync(rows)),
		chunk("IEND", Buffer.alloc(0)),
	]);
}
function chunk(type: string, data: Buffer): Buffer {
	const name = Buffer.from(type, "ascii");
	const result = Buffer.alloc(data.length + 12);
	result.writeUInt32BE(data.length, 0);
	name.copy(result, 4);
	data.copy(result, 8);
	result.writeUInt32BE(crc32(Buffer.concat([name, data])), data.length + 8);
	return result;
}
function crc32(data: Buffer): number {
	let crc = 0xffffffff;
	for (const byte of data) {
		crc ^= byte;
		for (let bit = 0; bit < 8; bit++) {
			crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
		}
	}
	return (crc ^ 0xffffffff) >>> 0;
}
