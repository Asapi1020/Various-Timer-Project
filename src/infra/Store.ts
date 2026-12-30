import * as DiscordWebhook from "./DiscordWebhookClient";
import { EarthquakeRepository } from "./EarthquakeRepository";

export class Infra {
	public discordWebhook: DiscordWebhook.Client;
	public earthquake: EarthquakeRepository;

	constructor(webhookURL: string) {
		this.discordWebhook = new DiscordWebhook.Client(webhookURL);
		this.earthquake = new EarthquakeRepository();
	}
}
