import type { VercelRequest, VercelResponse } from "@vercel/node";
import { EarthquakeRepository } from "../../src/infra";

export default async function handler(_req: VercelRequest, res: VercelResponse) {
	try {
		const earthquakeRepository = new EarthquakeRepository();
		const data = await earthquakeRepository.getEarthquakeData();
		res.status(200).json({ data });
	} catch (error) {
		res.status(500).json({ error: error.message });
	}
}
