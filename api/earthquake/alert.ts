import type { VercelRequest, VercelResponse } from "@vercel/node";
import { RedisClient } from "../../src/drivers";
import { Infra } from "../../src/infra";
import { EarthquakeUsecase } from "../../src/usecases";
import { notifyError } from "../../src/usecases/ErrorHandler";

export default async function handler(req: VercelRequest, res: VercelResponse) {
	try {
		const authHeader = req.headers.authorization;
		const token = authHeader?.split("Bearer ")[1];
		if (!token || token !== process.env.EARTHQUAKE_API_TOKEN) {
			return res.status(401).json({ error: "Unauthorized" });
		}

		const webhookURL = process.env.EARTHQUAKE_WEBHOOK_URL;
		if (!webhookURL) {
			throw new Error("Webhook URL is not set");
		}

		const infra = new Infra(webhookURL);
		const redis = new RedisClient();
		const earthquakeUsecase = new EarthquakeUsecase(infra, redis);

		const data = await earthquakeUsecase.alertEarthquake();
		res.status(200).json({ data });
	} catch (error) {
		const errorMessage = error instanceof Error ? error.message : "Unknown error";
		console.error(errorMessage);

		await notifyError(error, "Earthquake Alert Error").catch((error) => {
			console.error("Failed to notify error", error);
		});

		res.status(500).json({ error: errorMessage });
	}
}
