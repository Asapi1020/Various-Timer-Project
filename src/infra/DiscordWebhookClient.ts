import { AttachmentBuilder, EmbedBuilder, type EmbedData, WebhookClient } from "discord.js";

export type Embed = EmbedData;

export class Client {
	private client: WebhookClient;

	constructor(webhookURL: string) {
		this.client = new WebhookClient({ url: webhookURL });
	}

	async sendMessage(data: Embed, image?: Buffer): Promise<void> {
		const fileName = "image.png";

		const embed = new EmbedBuilder(data);

		const files = [];
		if (image) {
			embed.setImage(`attachment://${fileName}`);
			const attachment = new AttachmentBuilder(image, { name: fileName });
			files.push(attachment);
		}

		await this.client.send({ embeds: [embed], files });
	}
}
