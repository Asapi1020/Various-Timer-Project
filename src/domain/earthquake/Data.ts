export interface Data {
	id: string;
	time: Date; // APIサーバーがデータを受信・配信した日時
	issue: {
		source?: string;
		time: Date; // 気象庁がこの情報（発表・更新）を出した日時
		type: string;
		correct?: string;
	};
	earthquake: {
		time: Date; // 地震が発生した日時
		hypocenter?: {
			name: string;
			latitude: number;
			longitude: number;
			depth: number;
			magnitude: number;
		};
		maxScale: number; // 10: 震度1, 20: 震度2 ... 70: 震度7
		domesticTsunami?: string;
	};
	points?: Array<{
		pref: string;
		addr: string;
		isScaleOver: boolean;
		scale: number;
	}>;
}
