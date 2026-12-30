export type TsunamiArea = {
	name: string; // 予報区名（例: "千葉県内房", "伊豆諸島"）
	grade?: "MajorWarning" | "Warning" | "Watch"; // 大津波警報 / 津波警報 / 津波注意報
	immediate?: boolean; // 直ちに津波が来襲すると予想されるか
	firstHeight?: {
		time?: string; // 到達予想時刻（例: "2026/08/14 19:40:00"）
		condition?: "津波到達中と見られる" | "第１波の到達を確認";
	};
	maxHeight?: {
		description?: string; // 予想される高さ（例: "３ｍ", "１ｍ", "巨大"）
		value?: number;
	};
};

export type TsunamiDetail = {
	id: string;
	code: 552;
	time: string;
	issue: {
		source?: string;
		time: string;
		type: string;
	};
	cancelled?: boolean; // 解除宣言かどうか
	areas?: TsunamiArea[];
};
