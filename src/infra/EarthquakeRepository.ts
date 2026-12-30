import * as cheerio from "cheerio";
import type { Earthquake } from "../domain";
import { toEarthquakes, toTsunami } from "./interface-adapters/earthquake";

export class EarthquakeRepository {
	private readonly baseURL = "https://api.p2pquake.net/v2/history";
	private readonly earthquakeInformationCode = "551";
	private readonly tsunamiInformationCode = "552";

	async getEarthquakeData(limit = 10): Promise<Earthquake.Data[]> {
		const params = new URLSearchParams({
			codes: this.earthquakeInformationCode,
			limit: limit.toString(),
		});

		const response = await fetch(`${this.baseURL}?${params.toString()}`);

		if (!response.ok) {
			throw new Error(`HTTP Error: ${response.status} ${response.statusText}`);
		}

		const data = await response.json();
		return toEarthquakes(data);
	}

	async getTsunamiData(): Promise<Earthquake.TsunamiDetail> {
		const response = await fetch(`${this.baseURL}?code=${this.tsunamiInformationCode}&limit=1`);

		if (!response.ok) {
			throw new Error(`HTTP Error: ${response.status} ${response.statusText}`);
		}

		const data = await response.json();

		return toTsunami(data);
	}

	async getEarthquakeImage(url: string): Promise<string | null> {
		const response = await fetch(url);
		const html = await response.text();
		const $ = cheerio.load(html);

		const imgElement = $("#earthquake-01 img");
		const urlImg = imgElement.attr("src");
		return urlImg?.endsWith(".png") ? urlImg : null;
	}
}
