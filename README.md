# Various Timer Project

Vercel上で動作するTypeScript APIと、定期実行用のGoogle Apps Scriptをまとめたプロジェクトです。地震速報とSteam Workshop更新をDiscordへ通知します。

## 必要なもの

- Node.js
- pnpm 12.15.0
- Vercelプロジェクト（APIをデプロイする場合）
- Upstash Redis（地震速報の通知時刻を共有する場合）

## セットアップ

```sh
pnpm install
```

ローカル開発では `.env.sample` を参考に `.env.local` を作成し、次の値を設定します。

| 変数 | 用途 |
| --- | --- |
| `EARTHQUAKE_WEBHOOK_URL` | 地震速報のDiscord Webhook URL |
| `EARTHQUAKE_API_TOKEN` | `/api/earthquake/alert` のBearer認証トークン |
| `NOTIFICATION_URL` | API処理エラー通知用のDiscord Webhook URL |
| `UPSTASH_REDIS_REST_URL` または `KV_REST_API_URL` | Upstash Redis REST URL |
| `UPSTASH_REDIS_REST_TOKEN` または `KV_REST_API_TOKEN` | Upstash Redis REST token |

`Redis.fromEnv()` は上記URLとtokenの組み合わせを使います。`.env.sample` にはVercel KV互換の `KV_REST_API_*` 名を記載しています。`REDIS_URL`、`KV_URL`、`KV_REST_API_READ_ONLY_TOKEN` はこのクライアントのREST接続設定には使われません。`VERCEL_OIDC_TOKEN` だけではRedis接続を設定できません。

## 開発コマンド

```sh
pnpm run lint
pnpm run format
```

`pnpm run lint` はBiomeでリポジトリをチェックします。コミット時はHuskyのpre-commit hookからlint-stagedを実行し、ステージしたJS・TS・JSONファイルをチェックします。

## API

| Method / path | 内容 |
| --- | --- |
| `GET /api/status` | 稼働確認 |
| `GET /api/earthquake` | P2P地震情報の地震データを取得 |
| `GET /api/earthquake/alert` | 未通知の地震をDiscordへ送信。`Authorization: Bearer <EARTHQUAKE_API_TOKEN>` が必要 |
| `GET /api/workshop?appID=<id>&sort=lastUploaded`（または `lastUpdated`） | Steam Workshop一覧を取得 |
| `GET /api/workshop/alert?...` | Workshopの新規投稿・更新を通知 |

Workshop通知のクエリには `appID`、`lastAlerted`、`webhookUrl`、`lastUploadedThreadID`、`lastUpdatedThreadID` が必要です。詳細なパラメータ変換は `src/interface-adapters/workshop/Controller.ts` を参照してください。

## 地震速報の流れ

`/api/earthquake/alert` はRedisの `earthquake-last-alerted-date` を読み、P2P地震情報APIから取得したデータのうち、その時刻より新しいものを古い順に処理します。Discord通知が成功した直後に、その地震の時刻をRedisへ保存します。送信に失敗した地震の時刻は保存しないため、次回の実行で再試行します。

Redisにキーがない場合はUnix epochを初期値として扱います。初回実行時は、P2P地震情報APIから取得できた未処理データを通知します。

地震地点の画像には国土地理院の淡色地図タイルを使います。`code_p.json` の地点座標をWeb Mercatorへ変換し、固定サイズの震度マーカーを重ねた1024×1024 PNGを生成します。出典リンクはEmbedの説明欄に表示します。

タイル画像はプロセス内で24時間キャッシュし、最大128枚を保持します。同時取得数は4に制限します。タイル取得・画像合成に失敗した場合はフォールバック画像を使わず、APIエラーとして返します。地図を含まないデータ（地点情報なし、または座標を解決できない場合）は画像なしで通知します。

`main.gs` の `checkEarthquake` はBearer tokenを付けて `/api/earthquake/alert` を呼び出します。通知時刻はRedisで管理するため、Apps Script側で `lastAlerted` を渡す必要はありません。

## Google Apps Script (Deprecated)

GASとの併用は現在サポートしていません。

`main.gs` にはYouTube確認、地震速報、KF2 Workshop確認の関数があります。Apps Scriptのスクリプトプロパティに、利用する関数に応じて `TIMER_PROJECT_API`、`TIMER_PROJECT_TOKEN`、`YOUTUBE_ANNOUNCER_API`、`KF2_WORKSHOP_WEBHOOK_URL`、`KF2_WORKSHOP_LAST_UPLOADED_THREAD_ID`、`KF2_WORKSHOP_LAST_UPDATED_THREAD_ID` などを設定してください。各関数はApps Scriptの時間主導型トリガーから実行できます。

## 地点データ

`scripts/data/code_p.json` は地点名から座標への対応表です。座標は `[latitude × 100, longitude × 100]` の順で格納されています。地点名には末尾に `*` が付いたキーもあるため、利用側は両方を検索します。

元データは `scripts/data/code_p.dat` です。変換する場合は次を実行します。

```sh
node scripts/convert-station.js
```
