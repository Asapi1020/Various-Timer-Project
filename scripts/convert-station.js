import fs from "node:fs/promises";
import path from "node:path";

const DAT_FILE_PATH = path.resolve("./scripts/data/code_p.dat");
const OUTPUT_JSON_PATH = path.resolve("./scripts/data/code_p.json");

/**
 * Convert Latitude/Longitude DMS format to Decimal Degrees.
 * Example: "353915" (35 deg 39 min 15 sec) -> 35.654167
 */
const parseDMS = (dmsStr) => {
	const num = Number.parseInt(dmsStr.trim(), 10);
	const deg = Math.floor(num / 10000);
	const min = Math.floor((num % 10000) / 100);
	const sec = num % 100;
	return Number((deg + min / 60 + sec / 3600).toFixed(6));
};

const convertDatToJson = async () => {
	try {
		const buffer = await fs.readFile(DAT_FILE_PATH);

		// 1. Decode using EUC-JP encoding
		const decoder = new TextDecoder("euc-jp");
		const textContent = decoder.decode(buffer);

		const lines = textContent.split(/\r?\n/);
		const result = {};

		for (const line of lines) {
			if (!line.trim() || line.startsWith("#")) {
				continue;
			}

			const normalizedLine = line.normalize("NFKC");

			// 2. Split by tab or consecutive whitespaces
			const cols = normalizedLine.split(/[\t\s]+/).map((col) => col.trim());

			if (cols.length < 4) {
				continue;
			}

			const name = cols[1];
			const rawLat = cols[2];
			const rawLng = cols[3];

			if (!name || !rawLat || !rawLng) {
				continue;
			}

			const lat = rawLat.length === 6 ? parseDMS(rawLat) : Number.parseFloat(rawLat);
			const lng = rawLng.length === 7 ? parseDMS(rawLng) : Number.parseFloat(rawLng);

			if (!Number.isNaN(lat) && !Number.isNaN(lng)) {
				result[name] = [lat, lng];
			}
		}

		// 3. Save as UTF-8 JSON
		const dirPath = path.dirname(OUTPUT_JSON_PATH);
		await fs.mkdir(dirPath, { recursive: true });
		await fs.writeFile(OUTPUT_JSON_PATH, JSON.stringify(result, null, 2), "utf-8");

		console.log(`Successfully generated: ${OUTPUT_JSON_PATH} (${Object.keys(result).length} items)`);
	} catch (error) {
		console.error("Failed to convert file:", error);
		process.exit(1);
	}
};

convertDatToJson();
