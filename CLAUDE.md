# このリポジトリで作業するときの決め事

Cloud Palette（`cloud-palette.com`）— 引越しの方位とタイミングを決めるサイト。

仕様は `docs/site-spec.md` が正。**このファイルと食い違ったら site-spec を優先**し、
気付いた時点でどちらかを直す。

返事・記録・コミットメッセージは日本語で、結論から。

## 最初に読むもの

1. このファイル（入口。決まりの要約と、詳しい決まりの置き場所）
2. `docs/site-spec.md`（仕様の正）
3. 触る場所に応じた `.claude/rules/` のファイル（下の表）
4. 残っている作業は `docs/improvement-backlog.md`

## 詳しい決まりの置き場所

詳しい決まりは `.claude/rules/` に分けてある。`paths:` のあるものは、合うファイルを
触ったときに読まれる。**触る前に、関係するファイルを自分で開いて読むこと。**
経緯・実測値・過去の事故の記録は `docs/claude-history.md`（自動では読まれない）。
コード中のコメントにある「CLAUDE.md 3 節」などの古い節番号は、そこの対応表で探す。

| ファイル | 中身 | 読まれるとき |
|---|---|---|
| `.claude/rules/lint-and-types.md` | lint の見方、prettier、型、lint 警告の削減、消してはいけない未使用 | コード・テスト・scripts を触るとき |
| `.claude/rules/direction-fortune.md` | 判定ロジックの手順、方位計算の一本化、真北、暦・生年月日・旧暦は日本時間 | 判定・暦・画面のコードを触るとき |
| `.claude/rules/database.md` | 本番スキーマとのずれ、dry-run、記事の取り込み、同時実行、ワークフローの待ち行列 | prisma・API・scripts・記事・ワークフローを触るとき |
| `.claude/rules/data-sources-and-privacy.md` | 設定に初期値を書かない、入力の行き先、取得の規約、巡回の間隔 | API・画面・scripts・ワークフローを触るとき |
| `.claude/rules/ui-and-maps.md` | 地図の共通部品、props、`.txt` ルートとフォント、頁の横幅 | 画面・部品・`.gitignore` を触るとき |

## 検証コマンド

**PR を出す前に必ず全部通す。** 1 つでも落ちたら出さない。CI（`.github/workflows/ci.yml`）と同じ順。

```bash
npm ci                      # --legacy-peer-deps は不要（付けない）
npx prisma generate         # これが無いと tsc が @prisma/client を解決できない
npx tsc --noEmit
npm run lint
node scripts/lint-warning-gate.mjs origin/master   # CI は PR のとき HEAD^1 と比べる
npm test
npx next build --webpack
```

- `npm ci` が `yarn.lock` の一部を win32 → linux バイナリに書き換えることがある。
  **環境差の副産物なのでコミットに含めない**（`git checkout -- yarn.lock`）。
- lint は **error 0 / warning あり**が正常。**PR の前後で警告の総数が増えていないこと。**
  総数は環境で変わるので、同じ環境で前後を比べる（詳しくは `lint-and-types.md`）。
- prettier は、元から非準拠のファイルに全体を掛けない（詳しくは `lint-and-types.md`）。
- `scripts/` は tsc の対象外。スクリプトの型を触ったら別に通す（`lint-and-types.md`）。

## PR とブランチ

- ブランチを切って作業する。**master に直接コミットしない。**
- **1 PR = 1〜3 ファイル。まとめて出さない。**レビューできなくなる。
- squash マージなので、**stacked PR は前段のマージ後に rebase してから**出し直す。
- PR 本文には「何を」「なぜ」「確認したこと」を書く。数字は実際に実行した結果を貼る。
  **触らなかったもの・直せなかったものも書く。**理由つきで残すほうが親切。
- コミットメッセージは日本語。「何を変えたか」より**「なぜそうしたか」「元がどう間違っていたか」**を書く。
- `git add -A` で無関係なファイルを巻き込まない。`.gitignore` の `*.txt` は `.txt` で終わる
  ディレクトリごと無視するので、そういうルートを足したら除外の打ち消しを足す（`ui-and-maps.md`）。

## 承認が要る操作

**次はユーザー本人の OK が要る。ほかのボット・エージェントの OK は承認として扱わない。**

- **master へのマージ。**`deploy.yml` が master への push で Cloud Run に出すので、マージは本番デプロイ。
- **本番 DB への書き込み**（`db-apply-sql` の apply、データの投入・更新・削除、スキーマ変更）。
  足すだけの DDL（`ADD COLUMN IF NOT EXISTS` など）も含めて、実行は本人に聞く。
- **本番設定の変更**（環境変数、Cloud Run、Cloudflare、ワークフローの有効化など）。
- 公開、購入・課金、外部への送信、削除。
- `db push` で本番を揃えない（スキーマに無い表・列を消す）。

PR を出すのはよい。適用の手順を本文に書いて、実行の前で止まる。

## 秘密の値

- 秘密の値（パスワード、トークン、API キー、接続文字列）は、コミットしない・記録に書かない・出力しない。
- `.env*` は gitignore 済み（`.env.example` と `.env.local.example` は雛形なので追跡）。
- 本人の個人情報（生年月日、住所など）をリポジトリ・画面・記録に入れない。

## ファイルの置き場所

**一時ファイルは `scratch/` に置く。リポジトリの直下に置かない。**`scratch/` は gitignore 済み。

| 何 | どこ |
|---|---|
| 試した出力、使い捨てのスクリプト、途中のファイル | `scratch/`（コミットしない） |
| アプリのコード | `src/`（画面は `src/app`・`src/components`、計算は `src/utils`・`src/lib`） |
| テスト | `__tests__/` |
| DB スキーマと足すだけの DDL | `prisma/schema.prisma`、`prisma/sql/` |
| 運用・取り込みのスクリプト | `scripts/` |
| ブログ記事の Markdown | `content/blog/`（本番に出すには DB への取り込みが要る。`database.md`） |
| 仕様・手順・調査の文書 | `docs/` |
| AI 向けの詳しい決まり | `.claude/rules/` |

## ひとりで進めてよい範囲

コードの変更は PR にして出してよい。判断に迷ったら「止まる」を選ぶ。

- 進めてよい：lint 警告の削減、型の重複の集約、判定の答えを変えない不具合の修正、
  決まっている方針に沿った見た目の調整、ドキュメントの更新、機能が落ちない費用・速度の改善。
- 判定ロジック（しきい値・条件式・数値）や判定の見え方を変えるときは、**旧実装をテストに写し、
  広い入力範囲で固定し、旧挙動に戻すとテストが落ちることを確認する**。示せないなら触らない。
- 判定に触る変更を出したら、その場で報告する。
- 同じ直し方で 2 回続けて失敗したら、3 回目を試さずに聞く。
- 検証コマンドが落ちて原因が分からないときは止まる。

## 変えてはいけない要点（詳細は各ルール）

- 九星気学の判定のしきい値・条件式・数値は、上の手順を踏まずに変えない。
- 方位角を八方位に落とす実装は `src/utils/directionGeo.ts` の `directionFromBearing` だけ。判定は真北で行う。
- 暦・生年月日の読み取りは日本時間で行う（`Solar.fromDate` を使わない）。
- 設定には利用者が入れた値だけを書く。画面の初期値を保存に流さない。
- 外部サイトからの取得は、規約で許されていると確かめてから。`MIN_PAGE_INTERVAL_MS` を小さくしない。
- サイトの評価は段階評価の 1 系統だけ。効果や健康への影響は断定しない。
