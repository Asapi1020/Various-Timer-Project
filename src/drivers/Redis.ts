import { Redis as UpstashRedis } from "@upstash/redis";

const EARTHQUAKE_LAST_ALERTED_KEY = "earthquake-last-alerted-date";

export class RedisClient {
	constructor(private readonly client: UpstashRedis = UpstashRedis.fromEnv()) {}

	async getEarthquakeLastAlertedDate(): Promise<Date> {
		const storedDate = await this.client.get<string>(EARTHQUAKE_LAST_ALERTED_KEY);
		if (storedDate === null) {
			return new Date(0);
		}

		const date = new Date(storedDate);
		if (Number.isNaN(date.getTime())) {
			throw new Error(`Invalid date stored at Redis key: ${EARTHQUAKE_LAST_ALERTED_KEY}`);
		}
		return date;
	}

	async setEarthquakeLastAlertedDate(date: Date): Promise<void> {
		if (Number.isNaN(date.getTime())) {
			throw new Error("Cannot store an invalid earthquake alert date");
		}
		await this.client.set(EARTHQUAKE_LAST_ALERTED_KEY, date.toISOString());
	}
}
