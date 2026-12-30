# リポジトリガイドライン

## コマンドと規約

* pnpm 12.15.0 を使用し、`package.json` の変更に合わせて `pnpm-lock.yaml` を同期してください。
* コード変更後に `pnpm run lint` を実行してください。Biome は `style.useBlockStatements` によりブロック文を必須とし、JavaScript/TypeScript はタブでフォーマットします。
* コミット前に Husky が `pnpm exec lint-staged` を実行します。ツール設定を変更する際も、`prepare` スクリプト、`lint-staged` 設定、`.husky/pre-commit` フックを削除しないでください。
* NodeNext 方式の TypeScript プロジェクトです。型のみのインポートには `import type` を付与してください。
* `.env`、`.env.local`、または Vercel 環境変数の値をログやドキュメントに出力・転載しないでください。

## 地震アラート

* `GET /api/earthquake/alert` は `lastAlerted` クエリパラメータを受け取りません。カーソルは `src/drivers/Redis.ts` によって Upstash Redis の `earthquake-last-alerted-date` キーに保存されます。
* カーソルが進むのは `discordWebhook.sendMessage` が成功したときのみです。失敗したメッセージが再試行されるよう、Redis への書き込みは成功判定の後に維持してください。
* Redis の値が未設定の場合は現在 Unix エポック扱いとなり、初回実行時に取得可能なフィードエントリが処理されます。
* `Redis.fromEnv()` には `UPSTASH_REDIS_REST_URL` と `UPSTASH_REDIS_REST_TOKEN`（SDK は `KV_REST_API_*` の組にも対応）が必要です。`VERCEL_OIDC_TOKEN` のみでは Redis の設定になりません。
* `main.gs` は `EARTHQUAKE_API_TOKEN` を用いてアラートエンドポイントを呼び出します。地震カーソルは保持しません。

## 地震マップ

* `src/usecases/GsiEarthquakeMap.ts` は地理院淡色地図タイルを 1024×1024 の PNG に描画します。タイル取得はプロセスローカルの 24 時間 LRU キャッシュ（上限 128 タイル）、同時実行数 4、短時間の失敗バックオフを使用します。
* タイル取得または画像合成の失敗は API へ伝播させる必要があります。静的 PNG へのフォールバックは意図的に設けていません。
* `code_p.json` の座標配列は `[緯度 × 100, 経度 × 100]` で、キーには末尾に `*` が付く場合があります。100 で割って変換し、両方の住所キー形式を確認してください。
* マーカーの色は `formatScale(point.scale)` を用いて `SCALE_STYLE_MAP` から取得します。すべてのマーカーは固定半径とし、震度が高いものが視認できるよう低い震度から描画してください。
* 国土地理院の帰属表示は Embed の `description` に Markdown リンクとして記載します。Discord Embed のフッターテキストではこのマスク付きリンク形式は描画されません。
* `src/usecases/PngRaster.ts` は取得したタイル PNG を結合するための PNG コーデックにすぎず、背景地図のフォールバックではありません。

## その他のコンポーネント

* `src/usecases/WorkshopUsecase.ts` は Steam Workshop の通知を処理します。`main.gs` には Apps Script のスケジュール実行用ヘルパーが含まれます。
* `scripts/data/code_p.dat` は `node scripts/convert-station.js` で `scripts/data/code_p.json` に変換されます。
