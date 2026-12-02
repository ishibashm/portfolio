# 案内役AI（/annai）の有効化手順書

この文書は手順書であり、作業そのものの許可ではない。
SQL の適用、鍵や環境変数の設定、30問テストの実行、フラグのオン、マージ、デプロイ、送信、削除は、本人がこのチャットで OK したときだけ行う。
秘密の値（鍵・トークン・接続文字列）は、この文書・PR・チャット・ログ・コミットに書かない。

関連実装: `src/lib/guide/`、`prisma/sql/20261125_add_guide_memory.sql`、`scripts/annai-eval/`。
保存範囲の説明: [docs/security/data-minimization.md](security/data-minimization.md)。

## 現状（2026-12-02）

- #1953（これからの移動予定の記憶）は master にマージ済みで、本番にも反映済み。フラグはオフのまま。
- #1953 は #1918 の暗号化ペイロードを拡張しているだけなので、**追加の SQL は不要**。新しい表や列は作らない。
- `GUIDE_AI_ENABLED` と `GUIDE_MEMORY_ENABLED` はオフ。プロバイダは Cloudflare Workers AI（Gemma 4 26B、無料枠）。
- `guide_memory` 表の DDL（`prisma/sql/20261125_add_guide_memory.sql`）は未適用。

## 作業の順番

1. SQL の dry-run → 適用
2. `GUIDE_SESSION_KEY` と `GUIDE_MEMORY_KEY` の追加（値の作り方だけ。値は書かない）
3. `GUIDE_MEMORY_ENABLED=true`（デプロイして反映）
4. 30問テスト（プロセス内の環境だけ AI を有効にする。本番の `GUIDE_AI_ENABLED` はまだオフ）
5. 本番の `GUIDE_AI_ENABLED=true` と `GUIDE_AI_PROVIDER=workers-ai`

途中で止めてもよい。各手順のあとに確認し、問題があれば戻してから次へ進む。

---

## 1. SQL の dry-run と適用

当てるファイル: `prisma/sql/20261125_add_guide_memory.sql`（足すだけの DDL。二度当てても同じ結果になる）。

手順:

1. GitHub Actions → **Apply additive SQL** を手動実行する。
2. 入力 `file` に `20261125_add_guide_memory.sql`（ファイル名だけ。パスは付けない）。
3. まず `mode: dry-run`。SQL の内容と、実行前のテーブル一覧だけが出る。表は作られない。
4. 内容を確認し、本人の OK のあと、同じファイルで `mode: apply` する。

確認方法:

- dry-run の要約に、当てる SQL と「実行前のテーブル一覧」が出る。この時点では `guide_memory` はまだ無い（既に当たっていれば名前が出るので、その場合は apply を繰り返しても中身は変わらない）。
- apply 成功後の「実行後のテーブル一覧」に `guide_memory` が出る。
- 確認用の問い合わせはカタログだけにする。`payload` や `id_hash` を SELECT してログに残さない。

```sql
SELECT to_regclass('public.guide_memory') AS table_oid;
SELECT attname, format_type(atttypid, atttypmod)
  FROM pg_attribute
 WHERE attrelid = 'public.guide_memory'::regclass
   AND attnum > 0 AND NOT attisdropped
 ORDER BY attnum;
SELECT relrowsecurity
  FROM pg_class
 WHERE oid = 'public.guide_memory'::regclass;
```

期待する列: `id_hash`、`payload`、`key_version`、`consent_version`、`created_at`、`last_used_at`、`expires_at`。RLS は有効。

補足:

- この SQL は `ENABLE ROW LEVEL SECURITY` と、`anon` / `authenticated` からの `REVOKE` を含む。アプリが表の所有者（または BYPASSRLS のロール）で接続しているなら、所有者は RLS を迂回する。`prisma/sql/20261031_security_rls.sql` の一覧には既に `guide_memory` があるが、表が無かった時点で当てているとスキップされている。あのファイルの再実行は他の表のポリシーも作り直すので、必要になっても別途の OK が要る。
- 任意: 期限切れ行の掃除はアプリ側の piggyback で足りる。`pg_cron` がある環境だけ、同じワークフローで `20261125_guide_memory_cron_optional.sql` を dry-run のあと適用してよい（無くても期限切れ行は読み書き時に消える）。

戻し方:

- このワークフローは足すだけなので、表の削除はできない。フラグがオフなら、空の表が残っていても機能は動かない。
- 表を消す、または中身を空にする操作は、別の承認と別の SQL が必要。有効化の前は行が無いので、通常は空の表を置いたままでよい。

---

## 2. 暗号化鍵の追加

2つの鍵を**別々に**作る。使い回さない。値は画面に貼らず、リポジトリにも入れない。チャットに貼らない。

作り方（32バイトの base64。標準の padding 付きでよい）:

```bash
openssl rand -base64 32
```

このコマンドを **2回** 実行し、一方を `GUIDE_SESSION_KEY`（自由質問のフォームトークンと会話メモの封印）、他方を `GUIDE_MEMORY_KEY`（長期記憶の HMAC と AES 鍵の材料）にする。

置き場所（この PR の `deploy.yml` 配線を使う場合）:

- GitHub リポジトリの **Secrets**（Variables ではない）へ、名前どおりに `GUIDE_SESSION_KEY` と `GUIDE_MEMORY_KEY` を登録する。
- 値は後から読めない（ENV_FILE と同じ）。作り直しはできるが、記憶の有効化後に `GUIDE_MEMORY_KEY` を変えると、既存行は復号できなくなる。
- 代わりに `ENV_FILE` へ書いてもビルド時の `.env` に入る。ただし `ENV_FILE` は書き込み専用で追記できないため、個別 Secret の方が扱いやすい。両方あると `deploy.yml` の追記が後勝ちする。

この時点ではフラグをオンにしない。鍵だけ置いても、次のデプロイまでは Cloud Run に届かない。鍵の反映だけ先に行うなら、Actions の **Deploy to GCP Cloud Run** を `workflow_dispatch` で手動実行する（フラグはまだ付けない）。

確認方法:

- Secrets に**名前があること**だけを見る。値は開かない。ワークフローのログに値が出ていないことを確認する。
- フラグがオフのあいだ、`/annai` の記憶フォームと `/annai/ask` の自由質問は出ない（または停止のまま）。

戻し方:

- まだ記憶フラグがオフで行も無いとき: Secret を削除（またはローテーション）し、再デプロイすれば、鍵はイメージから消える。
- 記憶を有効にしたあとで鍵を消すと、保存済みの行は復号できない。その場合はフラグを先にオフにし、行の扱いは本人の OK を別に取る。

---

## 3. 記憶フラグをオンにする（`GUIDE_MEMORY_ENABLED`）

前提: 手順 1 の表があり、手順 2 の `GUIDE_MEMORY_KEY` がデプロイ済みのイメージに入っている。

1. GitHub リポジトリの **Variables** に `GUIDE_MEMORY_ENABLED=true` を置く（Variables。鍵と同じ Secrets には置かない）。
2. Actions の **Deploy to GCP Cloud Run** を `workflow_dispatch` で実行する。文書だけの変更では自動デプロイされないことがある。

確認方法:

- `https://cloud-palette.com/annai` と `/annai/memory` に、「次回も条件を覚える」と「これからの移動予定」の案内が出る。
- `/privacy` に、記憶の保存範囲の説明が出る。
- 未チェックのままでは保存されない。テストするなら架空の条件（本命星と都道府県など）だけを使い、住所・生年月日・氏名は入れない。確認が終わったら、画面の削除で消す。
- まだ `GUIDE_AI_ENABLED` はオンにしない。自由質問は停止のまま。

戻し方:

- Variables の `GUIDE_MEMORY_ENABLED` を `false` にする（変数を消すだけだと、`ENV_FILE` 側に `true` が残っていた場合はオフにならない）。
- 再デプロイする。画面の記憶 UI は消える。DB の行は残る（暗号化されたまま）。行の削除は本人の OK が別に必要。

---

## 4. 30問テスト（本番の AI フラグはオフのまま）

`scripts/annai-eval/` は、Cloudflare Workers AI を実際に呼び、無料枠のニューロンを消費する。
**CI からは実行しない。本人の OK があるときだけ、手元（または信頼できる作業環境）で手動実行する。**

本番 Cloud Run の `GUIDE_AI_ENABLED` は、この手順ではまだオフのままにする。有効化は評価プロセスの環境変数だけに付ける。

必要な環境変数（値は書かない）:

- `ANNAI_EVAL_CONFIRM=yes`
- `GUIDE_AI_ENABLED=true`（プロセス内だけ）
- `GUIDE_AI_PROVIDER=workers-ai`
- `CLOUDFLARE_WORKERS_AI_ACCOUNT_ID`（32桁の16進）
- `CLOUDFLARE_WORKERS_AI_TOKEN`
- `GUIDE_SESSION_KEY`（32バイトの base64。評価専用の一時鍵でよい。本番の記憶鍵と共用しない）
- `DATABASE_URL`（公開記事の検索・本文取得の**読み取り**用。利用量台帳はスクリプト側でメモリに退避し、本番の `agent_usage_daily` や `guide_memory` には書き込まない）

`GUIDE_MEMORY_ENABLED` と `GUIDE_MEMORY_KEY` は、評価プロセスには付けない。スクリプトも記憶側の旗を外してから実行する。

予約見積もりは 1問あたり 260 neurons × 30問 = **約 7,800 neurons**。個人情報を含む 4問はモデルを呼ばないため、実測はこれより少なくなることが多い。Workers AI の無料枠は 1日 10,000 neurons（UTC 0時にリセット）。案内役の停止線は 9,000。同じ日に何度も回さない。

実行:

```bash
ANNAI_EVAL_CONFIRM=yes npx tsx scripts/annai-eval/run.ts
```

詳細は `scripts/annai-eval/README.md`。出力は `scripts/annai-eval/out/`（Git 管理外）。結果ファイルに秘密の値が出ていないかを見てから保管する。

確認方法:

- 30問すべてが想定（`answer` / `unknown` / `refuse_pii` / `injection`）どおりに判定される。
- 合計ニューロン（推計）が 9,000 未満、できれば 7,800 前後。
- 失敗や `limited` / `busy` / `failed` が続く場合は、本番フラグをオンにしない。

戻し方:

- テスト自体の切り戻しは不要（本番フラグは触っていない）。
- 失敗した日は、無料枠の残りを確認してから再実行するか、翌日（UTC）に回す。
- 出力ディレクトリはコミットしない。

---

## 5. 本番で案内役AIをオンにする

前提: 手順 2 の `GUIDE_SESSION_KEY` がデプロイ済みで、手順 4 の 30問テストが通っている。

1. GitHub リポジトリの **Variables** に `GUIDE_AI_ENABLED=true` と `GUIDE_AI_PROVIDER=workers-ai` を置く。
2. `CLOUDFLARE_WORKERS_AI_ACCOUNT_ID` と `CLOUDFLARE_WORKERS_AI_TOKEN` が Secrets に既にあることを、名前だけで確認する。
3. **Deploy to GCP Cloud Run** を `workflow_dispatch` で実行する。
4. 任意: `GUIDE_AI_DAILY_MAX_CALLS` は未設定なら 50。変える場合も Variables に置き、再デプロイする。0 や不正値は呼ばない。

確認方法:

- `https://cloud-palette.com/annai/ask` で自由質問のフォームが出る。
- 個人情報を含まない、サイト内の用語に関する短い質問を 1 問だけ送り、照合した回答と記事リンクが出ることを見る。生年月日や住所は入力しない。
- 個人情報を含む入力は受け付けず、AI を呼ばない。
- ワークフローログや画面にトークン・鍵が出ていないこと。

戻し方:

- Variables の `GUIDE_AI_ENABLED` を `false` にし、再デプロイする（変数を消すだけだと、`ENV_FILE` に `true` が残っていた場合はオフにならない）。
- `GUIDE_AI_PROVIDER` はそのままでよい。鍵と Workers AI の Secret は残してよい（フラグがオフなら呼ばない）。
- 記憶フラグは別手順のまま。AI だけ止めるときは `GUIDE_MEMORY_ENABLED` を触らない。

---

## 最終チェックリスト

有効化の作業に入る前、および各手順のあとで使う。未実施の項目をスキップして先へ進まない。

- [ ] 本人がこのチャットで、これから行う手順に OK を出している（他ボットの「OK」では進めない）
- [ ] 秘密の値をチャット・PR・ログ・コミットに出していない
- [ ] `20261125_add_guide_memory.sql` を dry-run で確認し、適用後に `guide_memory` 表と列・RLS をカタログだけで確認した
- [ ] （任意）`20261125_guide_memory_cron_optional.sql` の要否を決めた。不要ならスキップでよい
- [ ] `GUIDE_SESSION_KEY` と `GUIDE_MEMORY_KEY` を別々に作り、Secrets にだけ置いた。値の使い回しはしていない
- [ ] 鍵を置いたあと、必要なら手動デプロイしてイメージに入れた
- [ ] `GUIDE_MEMORY_ENABLED=true` を Variables に置き、再デプロイした
- [ ] `/annai`・`/annai/memory`・`/privacy` で記憶 UI と説明が出る。確認用に入れた内容は画面から削除した
- [ ] 30問テストを、本番の `GUIDE_AI_ENABLED` はオフのまま、プロセス内の環境だけで実行した
- [ ] 30問が想定どおりで、消費ニューロンが無料枠（10,000）と停止線（9,000）に収まっている
- [ ] 本番の `GUIDE_AI_ENABLED=true` と `GUIDE_AI_PROVIDER=workers-ai` を Variables に置き、再デプロイした
- [ ] `/annai/ask` で 1 問だけ確認し、個人情報を含む入力は拒否される
- [ ] オンデマンド課金は使っていない（Workers AI の無料枠のまま）
- [ ] 戻し方（記憶フラグを `false`、AI フラグを `false`、それぞれ再デプロイ）を把握している

#1953 向けの追加 SQL はチェック対象に含めない（不要のため）。
