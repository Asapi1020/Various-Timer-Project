import { convertToString, isObject, isString, toNumber } from "@asp1020/type-utils";
import type { Earthquake } from "../../../domain";

export function toEarthquakes(data: unknown): Earthquake.Data[] {
	if (!Array.isArray(data)) {
		throw new Error("Invalid data format: expected an array");
	}

	return data.map(toEarthquake);
}

export function toEarthquake(datum: unknown): Earthquake.Data {
	if (!isObject(datum)) {
		throw new Error("Invalid datum format: expected an object");
	}

	if (!isObject(datum.issue) || !isObject(datum.earthquake) || !isObject(datum.earthquake.hypocenter)) {
		throw new Error("Invalid datum format: missing required properties");
	}

	return {
		id: convertToString(datum.id) ?? throwError("invalid id"),
		time: toDate(datum.time),
		issue: {
			source: convertToString(datum.issue.source),
			time: toDate(datum.issue.time),
			type: convertToString(datum.issue.type) ?? throwError("invalid issue.type"),
			correct: convertToString(datum.issue.correct),
		},
		earthquake: {
			time: toDate(datum.earthquake.time),
			hypocenter: {
				name: convertToString(datum.earthquake.hypocenter.name) ?? throwError("invalid earthquake.hypocenter.name"),
				magnitude:
					toNumber(datum.earthquake.hypocenter.magnitude) ?? throwError("invalid earthquake.hypocenter.magnitude"),
				latitude:
					toNumber(datum.earthquake.hypocenter.latitude) ?? throwError("invalid earthquake.hypocenter.latitude"),
				longitude:
					toNumber(datum.earthquake.hypocenter.longitude) ?? throwError("invalid earthquake.hypocenter.longitude"),
				depth: toNumber(datum.earthquake.hypocenter.depth) ?? throwError("invalid earthquake.hypocenter.depth"),
			},
			maxScale: toNumber(datum.earthquake.maxScale) ?? throwError("invalid earthquake.maxScale"),
			domesticTsunami: convertToString(datum.earthquake.domesticTsunami),
		},
		points: Array.isArray(datum.points)
			? datum.points.map((point) => ({
					pref: convertToString(point.pref) ?? throwError("invalid point.pref"),
					addr: convertToString(point.addr) ?? throwError("invalid point.addr"),
					isScaleOver: Boolean(point.isScaleOver),
					scale: toNumber(point.scale) ?? throwError("invalid point.scale"),
				}))
			: undefined,
	};
}

/**
 * P2P地震情報 APIの日時文字列（YYYY/MM/DD hh:mm:ss）を Date オブジェクトに変換する
 * @param time APIから取得した日時文字列（例: "2026/08/14 19:35:46"）
 * @returns Date オブジェクト
 */
export function toDate(time: unknown): Date {
	if (!isString(time)) {
		throw new Error(`Invalid time format received: ${time}`);
	}

	// "YYYY/MM/DD hh:mm:ss" -> "YYYY-MM-DDThh:mm:ss+09:00" に変換してISO形式（JST）にする
	const formattedStr = `${time.replaceAll("/", "-").replace(" ", "T")}+09:00`;
	const date = new Date(formattedStr);

	if (Number.isNaN(date.getTime())) {
		throw new Error(`Invalid time format received: ${time}`);
	}

	return date;
}

function throwError(message: string): never {
	throw new Error(message);
}

export function toTsunami(data: unknown): Earthquake.TsunamiDetail {
	return data as Earthquake.TsunamiDetail;
}
