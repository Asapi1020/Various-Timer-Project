import { Earthquake } from "../domain";
import { DEFAULT_SCALE_STYLE, SCALE_STYLE_MAP } from "../domain/earthquake";
import type { RedisClient } from "../drivers";
import type { DiscordWebhook, Infra } from "../infra";
import { createGsiEarthquakeMap } from "./GsiEarthquakeMap";

export class EarthquakeUsecase {
	constructor(
		private infra: Infra,
		private redis: RedisClient,
	) {
		this.infra = infra;
	}

	async getEarthquakeData(): Promise<Earthquake.Data[] | null> {
		return await this.infra.earthquake.getEarthquakeData();
	}

	async alertEarthquake(): Promise<Date> {
		const lastAlerted = await this.redis.getEarthquakeLastAlertedDate();
		const data = await this.infra.earthquake.getEarthquakeData();
		const dataToAlertSorted = data
			.filter((datum) => datum.time.getTime() > lastAlerted.getTime() && datum.earthquake.maxScale >= 40)
			.sort((a, b) => a.time.getTime() - b.time.getTime());

		let latestTime = lastAlerted;
		for (const datum of dataToAlertSorted) {
			const buildEmbed = (): Promise<DiscordWebhook.Embed> => {
				switch (datum.issue.type) {
					case "ScalePrompt": {
						return this.buildScalePromptEmbed(datum);
					}
					case "Destination": {
						return this.buildDestinationEmbed(datum);
					}
					case "ScaleAndDestination":
					case "DetailScale": {
						return this.buildDetailsEmbed(datum);
					}
					default: {
						return this.buildOverviewEmbed(datum);
					}
				}
			};

			const embed = await buildEmbed();
			const image = await createGsiEarthquakeMap(datum.points);
			if (image) {
				embed.description = `${embed.description ?? ""}\n\n[地図：国土地理院 地理院タイル（淡色地図）](https://maps.gsi.go.jp/development/ichiran.html)`;
			}

			const isSuccess = await this.infra.discordWebhook
				.sendMessage(embed, image)
				.then(() => true)
				.catch(() => false);

			if (!isSuccess) {
				break;
			}

			latestTime = datum.time;
			await this.redis.setEarthquakeLastAlertedDate(latestTime);
		}
		return latestTime;
	}

	private async buildScalePromptEmbed(data: Earthquake.Data): Promise<DiscordWebhook.Embed> {
		const maxScale = Earthquake.formatScale(data.earthquake.maxScale);
		const areas = data.points ? Array.from(new Set(data.points.map((p) => p.pref))).join("、") : "情報なし/調査中";

		return {
			title: "⚠️地震速報",
			description: `最大震度: ${maxScale}\n主な地域: ${areas}`,
			author: { name: data.issue.source ?? "" },
			color: this.scaleToColor(maxScale),
			timestamp: data.earthquake.time.toISOString(),
		};
	}

	private async buildDestinationEmbed(data: Earthquake.Data): Promise<DiscordWebhook.Embed> {
		const hypocenter = data.earthquake.hypocenter?.name ?? "調査中";
		const maxScale = Earthquake.formatScale(data.earthquake.maxScale);
		const magnitude = data.earthquake.hypocenter?.magnitude ?? "不明";
		const tsunamiStatus = this.resolveTsunamiStatus(data.earthquake.domesticTsunami);

		return {
			title: "震源情報",
			description: `
						震源地: ${hypocenter}
						最大震度: ${maxScale}
						マグニチュード: ${magnitude}
						津波情報: ${tsunamiStatus}`,
			author: { name: data.issue.source ?? "" },
			color: this.scaleToColor(maxScale),
			timestamp: data.earthquake.time.toISOString(),
		};
	}

	private async buildDetailsEmbed(data: Earthquake.Data): Promise<DiscordWebhook.Embed> {
		const hypocenter = data.earthquake.hypocenter?.name ?? "調査中";
		const maxScale = Earthquake.formatScale(data.earthquake.maxScale);
		const magnitude = data.earthquake.hypocenter?.magnitude ?? "不明";
		const tsunamiStatus = this.resolveTsunamiStatus(data.earthquake.domesticTsunami);

		return {
			title: "地震情報",
			description: `
						震源地: ${hypocenter}
						最大震度: ${maxScale}
						マグニチュード: ${magnitude}
						津波情報: ${tsunamiStatus}`,
			author: { name: data.issue.source ?? "" },
			color: this.scaleToColor(maxScale),
			timestamp: data.earthquake.time.toISOString(),
		};
	}

	private async buildOverviewEmbed(data: Earthquake.Data): Promise<DiscordWebhook.Embed> {
		const maxScale = Earthquake.formatScale(data.earthquake.maxScale);

		return {
			title: "地震情報",
			description: `最大震度: ${maxScale}`,
			author: { name: data.issue.source ?? "" },
			color: this.scaleToColor(maxScale),
			timestamp: data.earthquake.time.toISOString(),
		};
	}

	private resolveTsunamiStatus = (domesticTsunami: string | undefined): string => {
		switch (domesticTsunami) {
			case "None": {
				return "津波の心配なし";
			}
			case "NonEffective": {
				return "若干の海面変動（被害の心配なし）";
			}
			case "Watch": {
				return "津波注意報 発表中";
			}
			case "Warning": {
				return "津波警報 発表中";
			}
			default: {
				return "不明";
			}
		}
	};

	private scaleToColor = (scale: string): number => {
		const style = SCALE_STYLE_MAP[scale] ?? DEFAULT_SCALE_STYLE;
		return Number.parseInt(style.color.replace("#", ""), 16);
	};
}
