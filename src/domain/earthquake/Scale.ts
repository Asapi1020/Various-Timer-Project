/** P2P地震情報の震度数値と表示用文字列の対応マップ */
const SCALE_MAP: Readonly<Record<number, string>> = {
	10: "1",
	20: "2",
	30: "3",
	40: "4",
	45: "5弱",
	50: "5強",
	55: "6弱",
	60: "6強",
	70: "7",
} as const;

/**
 * P2P地震情報の震度数値（maxScale / scale）を気象庁表記の震度文字列に変換する
 * @param scaleValue P2P地震情報の震度数値（10, 20, 30, 40, 45, 50, 55, 60, 70）
 * @returns 表示用震度文字列（例: "5弱"）、不明な値の場合は "不明" または "程度不明 (-1)"
 */
export function formatScale(scaleValue: number): string {
	// -1 などの特殊値（程度不明など）
	if (scaleValue === -1) {
		return "程度不明";
	}

	return SCALE_MAP[scaleValue] ?? "不明";
}

export interface ScaleConfig {
	color: string;
	radius: number;
}

/** P2P地震情報の scale 数値（10〜70）に対応する描画スタイル */
export const SCALE_STYLE_MAP: Readonly<Record<string, ScaleConfig>> = {
	"1": { color: "#a0a0a0", radius: 5 },
	"2": { color: "#00a0e9", radius: 6 },
	"3": { color: "#009944", radius: 7 },
	"4": { color: "#fff100", radius: 8 },
	"5弱": { color: "#ff9900", radius: 10 },
	"5強": { color: "#ff6600", radius: 11 },
	"6弱": { color: "#e60012", radius: 13 },
	"6強": { color: "#a00000", radius: 14 },
	"7": { color: "#b40068", radius: 16 },
} as const;

export const DEFAULT_SCALE_STYLE: ScaleConfig = {
	color: "#666666",
	radius: 5,
};
