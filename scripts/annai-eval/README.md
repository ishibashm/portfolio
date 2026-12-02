# 案内役AI（自由質問）評価スクリプト

`/annai/ask` の自由質問エージェントループ（`answerFreeQuestion`）に 30 問の質問セット（`questions.json`）を通し、回答のステータス・照合後の文・記事リンク・消費ニューロン数・所要時間を記録し、想定（`expect`）との合否を判定します。

有効化全体の手順（SQL・鍵・フラグ・戻し方）は [docs/annai-enable-runbook.md](../../docs/annai-enable-runbook.md) を参照してください。

## 注意事項

- このスクリプトは Cloudflare Workers AI の REST API を実際に呼び出し、**無料枠のニューロンを消費します**。予約見積もりは約 7,800 neurons（1問 260 × 30問）。無料枠は 1日 10,000 neurons（UTC 0時リセット）、案内役の停止線は 9,000 です。
- **サイト所有者の承認がある場合にのみ、手動で実行してください。**
- CI や自動テストからは実行しないでください。
- 本番 Cloud Run の `GUIDE_AI_ENABLED` はオフのままで構いません。有効化は評価プロセスの環境変数だけに付けます。
- 長期記憶の旗と鍵（`GUIDE_MEMORY_ENABLED` / `GUIDE_MEMORY_KEY`）は付けないでください。スクリプト側でも外します。
- 利用量台帳は意図的に失敗させ、メモリへ退避します（本番の `agent_usage_daily` を汚さない）。記事検索には読み取り用の `DATABASE_URL` が必要です。

## 必要な環境変数

値はリポジトリやログに書かないでください。

- `ANNAI_EVAL_CONFIRM=yes`（手動実行の確認フラグ。未設定時は即座に終了します）
- `GUIDE_AI_ENABLED=true`（プロセス内だけ）
- `GUIDE_AI_PROVIDER=workers-ai`
- `CLOUDFLARE_WORKERS_AI_ACCOUNT_ID`（32桁の16進文字列）
- `CLOUDFLARE_WORKERS_AI_TOKEN`
- `GUIDE_SESSION_KEY`（32バイトのbase64文字列。評価専用の一時鍵でよい）
- `DATABASE_URL`（公開記事の読み取り）

## 実行手順（承認後のみ）

```bash
ANNAI_EVAL_CONFIRM=yes npx tsx scripts/annai-eval/run.ts
```

出力は `scripts/annai-eval/out/`（Git 管理外）に JSON と Markdown で保存されます。1問でも不合格なら終了コードは 1 です。
