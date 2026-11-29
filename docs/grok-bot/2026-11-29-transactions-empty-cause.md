# 2026-11-29 本番の property_transactions が 0 件になった原因

確認時刻: 2026-11-29 12:00 過ぎ（Asia/Tokyo）。読むだけで、コード・DB・設定・ワークフローは実行していない。秘密の値（接続文字列・パスワード・API キー）は書かない。

関連: [2026-11-09 本番DBをSupabaseへ戻した作業記録](./2026-11-09-supabase-restore.md)、[2026-11-29 データ時点点検](./2026-11-29-data-freshness.md)。

## 結論

本番（Cloud Run）と週次集計が、2026-11-09 に接続先を旧ホスト `db.cloud-palette.com` から Supabase「Blog」（ymqiqscelqqkozqwoiko）へ切り替えた。約 206 万件の成約は切り替え前のホスト側にあり、切り替え後の Supabase 側の `property_transactions` は空のままだった。取り込みの失敗や国交省 API の仕様変更で行が消えたのではない。`20260816_reset_property_transactions.sql` も、空になった窓では当たっていない。

週次の購入相場・表面利回りが 3 週連続で失敗しているのは、空の表を読んだ結果であり、独立した原因ではない。

## いつ空に見えたか

| 時刻（Asia/Tokyo）     | できごと                                                                                                                                         | 根拠                                                                                                                                                                                                                                              |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2026-09-25 23:26       | 取り込みワークフローの最終成功（#24）。これ以降、成約の再取り込みは無い                                                                          | [run 36147445420](https://github.com/ishibashm/portfolio/actions/runs/36147445420)                                                                                                                                                                |
| 2026-11-03 16:46       | 購入相場の集計が成功。ソース 2,063,003 件（年 2020–2025）。この時点では行が存在する                                                              | [run 41598486996](https://github.com/ishibashm/portfolio/actions/runs/41598486996)（手動）。同日の定期実行 [run 41564943202](https://github.com/ishibashm/portfolio/actions/runs/41564943202) も成功。ログは接続先ホストが `db.cloud-palette.com` |
| 2026-11-03 16:47       | サイトが今も配っている `purchaseStats.json` の生成時刻（UTC 07:47:33）。訪問時は DB を叩かず、この JSON を読む                                   | `src/data/purchaseStats.json`                                                                                                                                                                                                                     |
| 2026-11-09 10:12       | Postgres の postmaster 起動。作業記録どおり、この日に Supabase の DB パスワードを再設定している                                                  | `pg_postmaster_start_time()`、[復旧記録](./2026-11-09-supabase-restore.md)                                                                                                                                                                        |
| 2026-11-09 18:21–18:23 | 足りない表・列を `restore_*` 名の追加系 SQL で作成。`reset_property_transactions` は意図して外している                                           | `list_migrations` の version `20261109092123` 以降。復旧記録の「飛ばした SQL」                                                                                                                                                                    |
| 2026-11-09 夜          | Secret `DATABASE_URL_OVERRIDE` を Session pooler に更新し、再デプロイ。以降のワークフローログはホスト `aws-1-ap-southeast-2.pooler.supabase.com` | 復旧記録、[housing 取り込み run 42713880034](https://github.com/ishibashm/portfolio/actions/runs/42713880034)、[apply-sql run 42713608194](https://github.com/ishibashm/portfolio/actions/runs/42713608194)                                       |
| 2026-11-10 11:42       | 購入相場の集計が初めて失敗。「対象が 0 件。property_transactions が空か、unit_price_sqm が入っていない。」                                       | 後述の失敗 3 件                                                                                                                                                                                                                                   |
| 2026-11-29 時点        | 本番 Supabase の `property_transactions` は 0 件。ヒープ 0 バイト（`relpages=0`、`relfilenode` は `land_price_points` に隣接する古い番号）       | 読み取り専用の `count(*)` と `pg_class`                                                                                                                                                                                                           |

空に見えた窓は、データが旧ホストで読めていた 2026-11-03 16:46（Asia/Tokyo）から、Supabase 側を読んで失敗した 2026-11-10 11:42（Asia/Tokyo）のあいだ。切替は 11-09。

## 原因の説明

2026-11-09 の作業は「本番 DB を Supabase へ戻す」ことだった。それまで Cloud Run の `database-url` と、集計・取り込みが使う `DATABASE_URL_OVERRIDE` は旧ホスト `db.cloud-palette.com` を向いていた。11-03 の購入相場成功ログがそれを示す。

戻した先の Supabase には、地価公示（926 件、更新 2026-08-20）や賃貸（約 46 万件）など、以前入っていたデータは残っていた。成約の表の定義も（2026-08 頃の `relfilenode` から見て）以前からあった。しかし行は無かった。復旧作業では郵便番号と住宅・土地統計、BlogPost の入れ直しは行っているが、成約の再取り込みはしていない。取り込みワークフローの最終実行は 2026-09-25 のままである。

したがって「11月に TRUNCATE / DELETE で消した」のではなく、「行があるホストから、行が無いホストへ本番と週次ジョブが移った」のが直接の原因である。旧ホストに今も 206 万件が残っているかは、この調査では接続しておらず未確認。復旧記録も「旧サーバーで 8 月以降に作られたデータは未復旧」と残している。

## 否定できたもの

- **`db-apply-sql` で reset SQL を当てた** — 空の窓と直後の実行が当たったファイルは、`20261101_add_mcp_public_rate.sql`、`20261017_add_reminders.sql`、その後の `20261103_add_agent_usage_daily.sql` と `20261117_data_minimization*.sql`。`20260816_reset_property_transactions.sql` は無い。復旧記録でも破壊的 SQL として意図的に外している。
- **取り込みワークフローが表を空にした** — スクリプトは `ON CONFLICT (id) DO UPDATE` で、DELETE / TRUNCATE は無い。最終実行は 9-25 で、空の窓より前。
- **`db-capacity` の掃除** — 対象は `rental_properties` のみ。最終実行は 2026-08-14。
- **国交省 API の仕様変更やキー失効で既存行が消えた** — 既存行を消す経路がコードに無い。エンドポイントは今も `XIT001`（[API マニュアル](https://www.reinfolib.mlit.go.jp/help/apiManual/xit001)）。2026 年 Q2 は 2026-11-09 に追加された（[国交省報道発表（令和8年11月9日）](https://www.mlit.go.jp/report/press/tochi_fudousan_kensetsugyo17_hh_000001_00091.html)）。キーの値は見ていない。地価公示は同じ `LIBRARY_API_KEY` を使い、2026-11-03 に取り込み成功（[run 41592988177](https://github.com/ishibashm/portfolio/actions/runs/41592988177)）。キーが完全に無効なら、それも失敗する。
- **直近の TRUNCATE / DROP** — リポジトリの SQL に `TRUNCATE` は無く、11-09 の Postgres ログにも `DELETE FROM property_transactions` / `TRUNCATE` は出ていない。`relfilenode` が地価公示表の近くの古い番号のままなので、最近の TRUNCATE や作り直し（新しいファイル番号になる）でもない。
- **週次集計そのもの** — 購入相場・表面利回りは表を読むだけ。失敗メッセージは空を検出した結果。

## 週次集計の 3 週連続失敗

購入相場（`build-purchase-stats`、cron `10 20 * * 1`。GitHub の開始時刻は遅れることがある）:

- 失敗（メッセージはいずれも「対象が 0 件。property_transactions が空か、unit_price_sqm が入っていない。」）
  - 2026-11-10 11:42（Asia/Tokyo）[run 42744562482](https://github.com/ishibashm/portfolio/actions/runs/42744562482)
  - 2026-11-17 11:54（Asia/Tokyo）[run 44006328351](https://github.com/ishibashm/portfolio/actions/runs/44006328351)
  - 2026-11-24 13:43（Asia/Tokyo）[run 45328381671](https://github.com/ishibashm/portfolio/actions/runs/45328381671)
- 最終成功: 2026-11-03（上記）。生成物は年 2020–2025、2,063,003 件。2026 年分は当時も入っていない（Q2 の公式追加は 11-09）。

表面利回り（`build-yield-stats`、cron `40 20 * * 2`）:

- 失敗（メッセージはいずれも「種別「中古マンション等」が 1 件も無い。」）
  - 2026-11-11 09:50（Asia/Tokyo）[run 42934506465](https://github.com/ishibashm/portfolio/actions/runs/42934506465)
  - 2026-11-18 11:33（Asia/Tokyo）[run 44224122250](https://github.com/ishibashm/portfolio/actions/runs/44224122250)
  - 2026-11-25 12:41（Asia/Tokyo）[run 45541747214](https://github.com/ishibashm/portfolio/actions/runs/45541747214)
- 最終成功: 2026-11-04 09:50（Asia/Tokyo）[run 41749751167](https://github.com/ishibashm/portfolio/actions/runs/41749751167)。分子は賃貸、分母は成約なので、成約が空なら必ず落ちる。

## 2026 年 Q2 まで入れ直す手順（未実行）

いまの Supabase の表は空なので、**reset SQL を当てる必要は無い**（当てても空のままだが、不要な書き込みになる）。旧ホストからのコピーも、残存が未確認なうえ、最後の取り込み（9-25）時点では 2026 年 Q2（11-09 公開）を含まない。本筋は国交省 API からの入れ直しである。

ワークフローは `Import property transactions`（[import-property-transactions.yml](https://github.com/ishibashm/portfolio/blob/master/.github/workflows/import-property-transactions.yml)）。`year_to` を空にすると「去年」（2026 年に走らせると 2025）になる。**Q2 まで入れるなら `year_from=2020`、`year_to=2026` を明示する。**

1. **接続先の確認（読み取り）**  
   最近成功した DB ワークフローのログに `DB の接続先を上書きした（ホスト: aws-1-ap-southeast-2.pooler.supabase.com）` が出ることを確認する。2026-11-17 の apply-sql（[run 44066574256](https://github.com/ishibashm/portfolio/actions/runs/44066574256)）ではこうなっていた。2026-11-14 の引き継ぎ時点では `ENV_FILE` / `MIGRATION_*` は古い値のまま、という記載がある。上書き Secret が空だと旧ホストか古いパスワードに戻る。ホスト名以外の資格情報はログに出さない。
2. **probe**（`stage=probe`、`year_from=2020`、`year_to=2026`）  
   DB には 1 行も書かない。応答の項目名が `toRow` の対応づけと合うこと、件数が 0 でないことを見る。合わなければ fetch に進まない。
3. **fetch**（同じ年範囲、全国、必要なら何度でも）  
   `TX_TIME_BUDGET_MIN` の既定は 50 分、ジョブの timeout は 60 分。上限に達したら途中で止まり、続きは次回（upsert なので重ねてよい）。2026-08 の初回も、この上限で何度も回している。
4. **件数の確認（読み取り）**  
   行数、`trade_year` の最大が 2026、四半期が Q2 まで、`unit_price_sqm` が入っていること。ここまで終わってから座標と集計に進む。
5. **isjfill**、そのあと **geocode**  
   座標が空の行を埋める。geocode は公共 API なので、夜間の他ジョブと重ねない。
6. **購入相場の再集計**（`build-purchase-stats`）  
   表を読むだけだが、成功すると `src/data/purchaseStats.json` をリポジトリへ push する。サイトの `/relocation/purchase` がこれを読む。
7. **表面利回りの再集計**（`build-yield-stats`）  
   **必ず購入相場の成功のあと。** 分母の成約（と JSON）が揃ってから。成功すると `src/data/yieldStats.json` を push し、`/relocation/yield` がそれを読む。
8. **記事の時点と件数を、新しい JSON に合わせて直す**（後述）。数字を推測で書き換えない。

### 本番への影響

- 取り込み中、表は少しずつ増える。`/relocation/purchase` と `/relocation/yield` は静的 JSON のままなので、集計の push / デプロイまで画面の数字は 11-03 時点（2020–2025）のまま。
- 生きた表を読む API（`/api/relocation/transactions`、`/api/relocation/appraisal`）は、今は空で、取り込みの途中は部分的な件数になる。
- 行数は以前と同規模（約 200 万件超＋2026 年分）まで戻る。ディスクと枠の使用量が増える。以前のコメントでは表が約 1,948 MB あった。
- 週次 cron は、データが揃う前に走るとうまく失敗する（今と同じ）。揃ったあとで手動再実行するか、次の定期実行を待つ。
- reset SQL や旧ホストへの書き込み、Secret の作り直しは、この手順の本筋には入れない。

### 本人の承認が必要な操作

この調査ではどれも実行していない。進めるときは、次はすべて本人の「いいよ」が要る。

- GitHub Secret（`DATABASE_URL_OVERRIDE` / `ENV_FILE` / `MIGRATION_*`）の確認や更新。
- `fetch` / `isjfill` / `geocode`（本番 DB への書き込み。所要は複数回になり得る）。
- `build-purchase-stats` と `build-yield-stats` の手動実行（JSON をリポジトリへ push し、公開ページの数字が変わる）。
- 記事修正の PR 作成とマージ。
- 旧ホスト `db.cloud-palette.com` への接続や、そこからのコピー。所在と残存が未確認。

`probe` は DB に書かないが、本番 Secret と国交省 API を使う。開始前に確認を取る。

## 表面利回りの順番

1. 成約の probe → fetch（2020–2026）→ 件数確認 → isjfill → geocode
2. **購入相場**（`build-purchase-stats`）が成功し、JSON が更新されたことを確認する
3. そのあと **表面利回り**（`build-yield-stats`）
4. 記事の数字・時点は、新しい JSON を見てから直す

利回りを先に走らせても、成約に「中古マンション等」が無ければ今と同じ失敗になる。賃貸（分子）の再収集はこの空の原因とは別件で、利回りの再実行の前提にはしない。

## 記事「土地の選び方」の直し方（案）

対象: `content/blog/how-to-choose-land.md`。いま 2 箇所が事実と違う。

- 「Cloud Palette はこのデータを毎晩集計しています。」（本文 §1）
- 「集計は毎晩更新されるため、最新の値は各ツールのページで確認してください。」（末尾）

実際の購入相場集計は週次（月曜 20:10 UTC＝火曜 05:10 Asia/Tokyo）で、取り込み自体は手動だけである。しかも 11-10 以降は失敗しており、「毎晩」「更新される」とは言えない。`/relocation/purchase` のページ側は「毎週の集計」と書いてある。表の「宅地（土地のみ）約 45.0 万件」などは、11-03 の JSON（土地のみ 450,125 件、㎡単価中央値約 5.7 万円）と整合しており、件数そのものは 2026 年 8 月時点という断りとも矛盾しない。

入れ直しと週次集計が終わる前に直す案（数字は触らない）:

> 国土交通省は、不動産の**成約価格**（売り出し価格ではなく、実際に取引が成立した額）を公開しています。Cloud Palette はこのデータを週次で集計しています。以下は 2026 年 8 月時点（集計ファイルは 2026-11-03）の全国の姿です。

> 数字は 2026 年 8 月時点の集計で、出典は国土交通省の不動産情報ライブラリ（成約価格情報・地価公示）です。購入相場の再集計は毎週の予定ですが、いま掲載している値の時点は各ツールのページで確認してください。

入れ直しが終わり、新しい `purchaseStats.json` が出てから、表の件数・単価と「2026 年 8 月時点」をその `generatedAt` と年範囲（Q2 2026 まで入ったか）に合わせて直す。先に数字だけ変えない。

## 根拠の補足（URL・ログ）

- 復旧記録: `docs/grok-bot/2026-11-09-supabase-restore.md`（コミット `485b6f49`、記録時刻 2026-11-09 20:51 Asia/Tokyo）
- 再デプロイ（復旧記録記載）: [run 42587171403](https://github.com/ishibashm/portfolio/actions/runs/42587171403)
- 取り込み最終成功: [run 36147445420](https://github.com/ishibashm/portfolio/actions/runs/36147445420)（2026-09-25）
- 購入相場 最終成功（旧ホスト）: [run 41598486996](https://github.com/ishibashm/portfolio/actions/runs/41598486996)、[run 41564943202](https://github.com/ishibashm/portfolio/actions/runs/41564943202)
- 購入相場 失敗 3 週: [42744562482](https://github.com/ishibashm/portfolio/actions/runs/42744562482)、[44006328351](https://github.com/ishibashm/portfolio/actions/runs/44006328351)、[45328381671](https://github.com/ishibashm/portfolio/actions/runs/45328381671)
- 表面利回り 最終成功: [41749751167](https://github.com/ishibashm/portfolio/actions/runs/41749751167)。失敗 3 週: [42934506465](https://github.com/ishibashm/portfolio/actions/runs/42934506465)、[44224122250](https://github.com/ishibashm/portfolio/actions/runs/44224122250)、[45541747214](https://github.com/ishibashm/portfolio/actions/runs/45541747214)
- 切替後に Supabase へ当たった例: [apply-sql 42713608194](https://github.com/ishibashm/portfolio/actions/runs/42713608194)、[housing 42713880034](https://github.com/ishibashm/portfolio/actions/runs/42713880034)、[apply-sql 44066574256](https://github.com/ishibashm/portfolio/actions/runs/44066574256)
- 国交省 Q2 追加: [報道発表 令和8年11月9日](https://www.mlit.go.jp/report/press/tochi_fudousan_kensetsugyo17_hh_000001_00091.html)、API は [XIT001](https://www.reinfolib.mlit.go.jp/help/apiManual/xit001)

調査中、地価公示の取り込み [run 46218691193](https://github.com/ishibashm/portfolio/actions/runs/46218691193) が 2026-11-29 12:04（Asia/Tokyo）頃から動いていた。この調査では起動していない。成約の表を触る作業ではない。

## 未確認

- 旧ホスト `db.cloud-palette.com` に、11-03 時点の約 206 万件が今も残っているか（未接続）。
- Supabase 側の表が、8 月の定義作成以降ずっと空だったのか、途中まで入って別経路で空になったのか。11-09 以降のログとコードからは、切替後に消した痕跡は無い。
- `ENV_FILE` 本体が、11-14 以降に作り直されたか。上書きホストは 11-17 時点で Session pooler だった。
