# Personal-data minimization proposal — 2026-10-31

This is a proposal, not authorization to delete data or change retention. No production records were inspected. Inventory comes from `prisma/schema.prisma` and application code.

| Data                                                                   | Storage and current readers                                                                                                                                                                                       | Proposed reduction                                                                                                                                                                                                                                                                         |
| ---------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Birth date/time, birthplace, residence coordinates, companion profiles | `user_configs` columns and `presets` JSON; `src/lib/userConfig.ts`, `src/app/api/profile-presets/route.ts`: verified owner; personal MCP additionally requires a grant and allowed profile IDs (`mcpProfiles.ts`) | Keep anonymous calculations on device. Offer explicit per-profile cloud opt-in; retain date-only input if time is unknown; never infer a birth time/place or persist display defaults. Store exact coordinates only when the calculation needs them; offer coarse locations for discovery. |
| Conversations, consultation notes, third-party names                   | `user_configs.ask_data`, browser storage (`src/lib/askData.ts`); owner APIs and explicitly selected model context                                                                                                 | Separate “use for this calculation” from “save”; default to session storage for unsaved conversations, with a clear persistence choice. Propose 90-day inactivity expiry with advance notice and export. Do not silently change existing saves.                                            |
| Health-like baselines                                                  | `user_configs.baseline_hrv_*`, `baseline_gsr_*`; owner settings API                                                                                                                                               | Confirm active product need; stop accepting new values and offer deletion if unused. No inferred health conclusions or analytics export.                                                                                                                                                   |
| Places, journeys, property candidates, email connections               | `user_spots`, `RelocationHistory`, `RelocationSimulation`, `listing_candidates`, `listing_email_*`; owner APIs (legacy history is admin-only), encrypted Gmail token state                                        | Keep provider message bodies transient; retain only chosen candidates. Review journey retention, third-party notes and disconnected token removal.                                                                                                                                         |
| Birth-derived results, reminders, private memory                       | `saved_analyses`, `favorite_days`, `reminders`, `notification_consents`, encrypted `MemoryEntry`                                                                                                                  | Treat derived results as personal data too. Keep only user-requested saves; expire operational reminder state after an agreed period, retaining consent proof only as required.                                                                                                            |
| Contact details and inquiries                                          | `contact_messages`; server/admin DB access; POST returns only success                                                                                                                                             | Propose resolution + 90 days, with a documented exception for disputes. Remove user-agent collection unless there is a specific operational need. No contact text in logs.                                                                                                                 |
| Credentials and protocol state                                         | legacy `Account`/`Session`, encrypted Gmail/MCP state, `encrypted_gemini_key`                                                                                                                                     | Confirm whether legacy auth rows and stored user API keys remain necessary; remove only after owner review. Revoke expired grants and purge expired state. Encryption keys must remain outside DB backups.                                                                                 |
| Analytics and security identifiers                                     | `page_views`, `api_usage`, MCP audit/rate/lease and voice tables                                                                                                                                                  | Daily IP+UA hashes are pseudonymous, not anonymous; an unsalted hash can be guessed. Prefer aggregate counts and short raw retention. Evaluate keyed, rotating identifiers separately without exposing or inventing credentials in this branch.                                            |

Browser persistence is also personal-data storage: `src/lib/userSettings.ts`, `src/lib/accountData.ts`, `src/lib/profileConfig.ts`, and screen-specific storage keys retain copies. Same-origin scripts and anyone using the same browser profile can read them. Audit the full “delete my data” flow, including local-only spots/favorites explicitly excluded by `accountData.ts`, server legacy journeys, provider revocation, backups and exports. Existing deletion tests cover important subsets, not every historical copy.

RLS is defense in depth, not protection from a trusted DB owner or service role. The new SQL denies browser database roles entirely because the application uses server APIs. Operators and backups still have access. Verify owner-scoped queries on every new API; never accept a client-supplied owner ID as authority.

Public MCP calculations accept explicit user inputs and do not need site login. Those inputs must not enter logs. Personal MCP enforces token scope, grant ownership and profile allowlists; preserve its privacy guards. External AI/voice processing needs an accurate disclosure of which selected inputs leave the site, with default-deny paid features preserved.

Implementation order for the owner: approve a retention schedule and consent UX; identify legacy data with aggregate-only queries; implement export/deletion and expiration jobs with dry runs; test two-account isolation; then authorize deletion. Backups and downstream provider retention need separate handling. Historical public Git copies cannot be recalled by deleting current files; the existing `personalDataLeak.test.ts` documents that limitation without reproducing personal values here.

## 2026-11-17 実施分

この変更はソースとモックによる検証のみ。実 DB への接続、DDL の適用、既存データの削除は行っていない。

1. **生年月日・時刻・出生地・現住地・同行者の控え**: 既定は既存の localStorage にだけ保存する。`user_configs.personal_cloud_opt_in`（BOOLEAN NOT NULL DEFAULT false）を追加し、user-config の POST/PUT/PATCH は保存済み同意または同じ要求の明示的な true がある場合だけ個人情報を受ける。同じ要求の false を優先し、オフにしても既存値は消さない。無視した欄は `ignored_personal_fields` に返す。profile-presets POST は同意なしなら 403 / `PERSONAL_CLOUD_OPT_IN_REQUIRED`。所有者の GET と個人 MCP の読み方は維持する。時刻は従来の birth_date 内に保持され、独立した birth_time 列や新しい保存経路は作っていない。presets の書き込みは専用 API のまま。
2. **HRV/GSR**: PersonalProfileConfig は props の宣言のみで入力 UI はない。SolarTimeClock の 38 / 6.5 / 4.5 / 1.5 の初期値、既存値の読み込み、calculateBioMetrics の計算は維持し、4つの baseline\__ 列への新規入力とクライアント送信を止めた。raw hrv/gsr は元から API の許可リスト外で metaphysical_config にも保存されていなかったが、送信も外した。列と既存値は残す。控え JSON の baselineHrv_ / baselineGsr\* も新規送信・受付を止め、同じ id の控えに既存値がある場合だけ従来値を保持する。読み込みと端末の計算は変えない。
3. **問い合わせ**: 新規 user_agent の記録を止め、列は残した。nullable の `contact_messages.resolved_at`（TIMESTAMPTZ）を追加。handled を更新する管理 API/UI/スクリプトはリポジトリ内に見つからなかった。今後処理済みにする経路を作る際は true と同時に解決日時、false と同時に NULL を書く必要がある。保存期間は 2026-12-29 に「受付から180日」へ変えた（末尾の節）。
4. **会話**: 新規会話は sessionStorage のみ。既存 ask 画面のチェックで保存を選ぶと localStorage とログイン中の ask_data へ保存する。既存 localStorage・旧形式・サーバー保存は同意済みとして引き続き読み、明示的なオフは尊重する。オフは既存の写しの削除ではなく、その後の永続書き込みの停止。保存先の選択は画面のワークスペース（会話・相談メモ・人物全体）に適用される。「結果を保存する」からのログイン引継ぎも明示的な保存として扱う。API の POST は `persist:true` 必須（なければ400 / `ASK_DATA_PERSIST_REQUIRED`）。nullable の `user_configs.ask_data_last_used_at`（TIMESTAMPTZ）を追加し、所有者による ask-data の保存（POST）で更新する。読むだけ（GET・書き出し）では延ばさない。開くたびに延びると期限前の案内が一度も出ないため。従来の設定更新日時は進めない。最終利用から90日、14日前から notice、期限時刻以後は expired。GET は期限情報を返す。最終利用日不明の既存行は自動清掃せず、次に保存した時点から計時する。notice の場合だけ既存画面に期限と `/api/ask-data?format=export` のリンクを表示する。書き出しは同じ所有者認証、JSON attachment、no-store。ブラウザの保存済み写しはサーバー清掃では消えない。

SQL は **`prisma/sql/20261117_data_minimization.sql` 1本のみ（未適用）**。すべて ADD COLUMN IF NOT EXISTS の追加変更で、削除・バックフィルはない。schema.prisma と対応している。デプロイ時は所有者が先に SQL を確認・適用する必要がある。

書き込みの検索では user-config、profile-presets、ask-data と、userConfig.ts の旧所有者行の user_id 紐付けだけが見つかった。account/data の処理はこれらのクライアント経路を使い、relocation（wealth/simulator）と設定バーの直接 POST にも共通フィルタを入れた。SolarTimeClock の保存は userSettings、同行者は profilePresetSync で同意を確認してから送る。明示的なリクエスト入力で行う計算と MCP の既存保存の読み込みは変えていない。

保持期限処理は **未スケジュール・既定無効**。次は所有者が適用後の対象環境で手動実行するための手順であり、この作業では実行していない。

```sh
# 既定は候補件数・日時不明件数の確認だけ
node scripts/retention/ask-data-retention.mjs
# 実削除/NULL化には環境変数と --apply の両方が必要
ASK_DATA_RETENTION_ENABLED=true node scripts/retention/ask-data-retention.mjs --apply
```

関数 `runAskDataRetention` も dryRun=true が既定。環境変数だけ、または dryRun:false だけでは消さない。ask の清掃は日時がある期限切れ行の ask_data だけを SQL NULL にし、他のプロフィール列・日時不明行を触らない。

所有者の判断として残るもの:

- 既存の出生情報・控えを保持するか、個別削除するか、利用者へ確認するか。既存 baseline\_\* の削除・必要性も同様。
- 清掃の有効化と頻度、解決日時の記録経路、紛争等の保持例外、日時不明行の扱い。
- 期限前のメール等の通知経路は未実装（コードに TODO）。現状はアプリ内の notice だけであり、通知を見ないまま期限を迎えることがある。清掃の有効化前に決める。
- 日本語の同意文言と保存範囲の最終確認。新しいクライアントコンポーネント・スクリプト・追加バンドルの入口は作らず、既存 ProfileForm と McpExplorer にチェックと文言を足した。既存クライアント JS はその分だけ増えるという方針上の折り合い。
- ブラウザの永続保存・バックアップ・外部サービスの保持は、このサーバー清掃と別に扱う。

検証: tsc・lint（エラー0、警告は master と同数）・警告ゲート・Vitest・next build は PR の CI で確認する。

## 2026-11-25 実施分（案内役の同意制長期記憶 `guide_memory`）

- **対象と既定状態**: 案内役（`/annai`・`/annai/ask`・`/annai/memory`）の「次回も条件を覚える」機能。既定はオフ（`GUIDE_MEMORY_ENABLED === "true"` かつ 32 バイト base64 の `GUIDE_MEMORY_KEY` が設定されているときのみ有効）。利用者が未選択のチェックボックスにチェックを入れて「覚える」を押したときだけ書き込む。
- **保存項目（自由文・個人情報の排除）**: `payload` には zod strict スキーマで検証した `{ v: 1, star?: 1..9, pref?: "01".."47", topics: GuideMemoryTopicKey[] (最大5), slugs: string[] (最大20), plansConsentVersion?: "2026-12-02", plans?: GuideMemoryPlan[] (最大5) }` だけを保持する。質問文・回答文・生年月日・氏名・連絡先・IP アドレス、および過去の移動は保存しない。これからの移動予定（#1953）は同じ暗号化ペイロードに入り、新しい表や列は作らない。予定は日付または最長31日の期間、行き先の市区町村、目的（引越し・旅行・その他）だけで、出発地は利用者が「出発地も覚える」を選んだときだけ持つ。
- **識別子と暗号化**: ブラウザには 32 バイト乱数の base64url（43 文字）を HttpOnly / Secure / SameSite=Lax Cookie（`annai_mem`, `Path=/annai`, `Max-Age=7776000`）として置く。`GUIDE_MEMORY_KEY` から HKDF-SHA256 で `idKey` と `encKey` を分離導出し、DB 主キー `id_hash` には Cookie ID の HMAC-SHA256（64 文字 hex）のみを保存する（生の Cookie ID は保存しない）。`payload` は AES-256-GCM（12 バイト nonce + 16 バイト tag + 暗号文）で封印し、AAD `["guide-memory-v1", idHash, keyVersion]` により行の付け替えを防ぐ。利用者には `id_hash` 末尾 8 桁のみを記憶 ID として表示・JSON 書き出し（`/annai/memory/export`）する。
- **保持期間と期限切れ削除**: 有効期限は最終利用日から 90 日（`last_used_at + 90 days`）、ただし最長でも保存開始から 1 年（`created_at + 365 days`）を上限とする。Supabase 無料枠で `pg_cron` が使えない環境でも確実に消えるよう、アプリ側の読み出し・保存・削除のたびに期限切れ行を最大 200 件ずつ削除する（piggyback cleanup）。加えて、`pg_cron` が導入されている環境向けの任意 DDL（`prisma/sql/20261125_guide_memory_cron_optional.sql`）を同梱している。DDL（`prisma/sql/20261125_add_guide_memory.sql`）はすべて未適用で、`ENABLE ROW LEVEL SECURITY` と `REVOKE ALL ON guide_memory FROM anon, authenticated` を含む。有効化の手順と戻し方は [docs/annai-enable-runbook.md](../annai-enable-runbook.md) を参照する。

## 2026-12-29 実施分（お問い合わせの保存期間を「受付から180日」にする）

以前の「解決から90日」は、解決にする操作が無く、1件も対象にならなかった。所有者の承認で、対応済みかどうかに関係なく受付から180日に変えた。以前の手動スクリプトと環境変数は廃止した。

- **数え方**: 日本時間の日付で数える。受け付けた日を0日目とし、180日目が終わるまで残す。対象になるのは181日目の0時から。
- **動かし方**: `telemetry.yml` の `contact-retention` ジョブが毎日 `/api/cron/contact-retention` を呼ぶ。**既定は数えるだけで、消さない。**
- **上限**: 1回20件。超えたら1件も消さずに失敗する（数えるだけの間も失敗で知らせる）。
- **件数の見方**: 管理画面の `/admin/metrics`。ワークフローのログは公開されるので、件数も失敗の理由も出さない。
- **削除を始めるとき**: 所有者の承認を得て、Cloud Run の環境変数 `CONTACT_AUTO_DELETE_180D_ENABLED` を `true` にする。いまはどこにも設定していない。止めるときは外す。消した行はアプリからは戻せない。
- **残したいもの**（紛争など）: 除外の印は無い。期限の前に別の場所へ控える。
- **ポリシーの文**: 削除が実際に動いたことを確かめてから `/privacy` に書く。
