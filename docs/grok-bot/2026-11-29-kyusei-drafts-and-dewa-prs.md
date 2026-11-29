# 12月の月運下書きと「Cloud Paletteでは」の修正（2026-11-29）

- 依頼: 12月の九星月運シリーズ10本を draft: true のまま PR にする。既存ブログ9本の禁止表現「Cloud Paletteでは」も別 PR で直す。どちらもマージしない。本番 DB は読み取りのみ。
- 作業場所: `/workspace/cp-consult`（origin/master `5bc6e78a` から分岐）

## PR A

- https://github.com/ishibashm/portfolio/pull/1932 （未マージ。ブランチ `grok-bot/kyusei-2026-12-drafts`、コミット 00b82d56）
- まとめ1本と星ごと9本を `content/blog/` に追加。`publishedAt: 2026-12-04`、カテゴリ「暦とタイミング」、`draft: true`。
- Shorts 台本と出典一覧はサイトに出さない `docs/grok-bot/kyusei-2026-12/` に置いた。
- 検品: front matter は読み込み形式に合う。期間は大雪 2026-12-07 11:52:40 JST 〜 小寒 2027-01-05 23:10:00 JST、中宮は七赤、共通の凶は東＝五黄殺・西＝暗剣殺・南＝月破。星ごとの吉方・凶方は `getMonthDirections` と一致。`/houi/2026/N/12` は実在。個人情報と「Cloud Paletteでは」は無し。占いは断定していない。
- 直した点: 「サイト制作がコードから出した計算値」を「このサイトの計算値」へ。まとめ記事の見出し「九星気学の12月はいつからか」を「九星気学の12月の期間を先に」へ（同じ内容の FAQ が二重に拾われるため）。`articleFaq.test.ts` の FAQPage 記事数を 53 → 63。
- 判断が要る点: 題名の「運勢」は構成案どおり残している（本文では占いと研究を分けている。検索語でもある）。
- 確認: blogContent / blogOrphans / articleFaq / blogEmphasis は通過。本番 DB は未更新。

## PR B

- https://github.com/ishibashm/portfolio/pull/1933 （未マージ。ブランチ `grok-bot/remove-cloud-palette-dewa`、コミット 34225de8）
- 9本の「Cloud Paletteでは」（スペースありの表記ゆれ含む）を「このサイトでは」「このサイトの計算では」とするか、主語を省いて言い換えた。意味は変えていない。`blogTenchusatsuOriginClaims.test.ts` を追随。
- 本番 `public.BlogPost`（ref ymqiqscelqqkozqwoiko）の本文ヒット（excerpt / title は 0。すべて published）。**DB は更新していない。** 反映には本人承認のうえで overwrite の import か管理画面での保存が必要。
  - direction-or-timing-which-matters: 1
  - houi-and-tenchusatsu: 1
  - how-many-schools-are-there: 1
  - how-we-analyze-the-rental-market: 1
  - moving-during-tenchusatsu: 1
  - tenchusatsu-and-lucky-directions: 2
  - tenchusatsu-origin-and-what-not-to-do: 1
  - what-is-honmei-teki-satsu: 1
  - why-time-was-thought-lucky: 1
  - 合計 10。上記以外の BlogPost には残っていなかった。
- リポジトリの残件（この PR の対象外）: `src/data/faq.json` に 1 件。検査側の「含まないこと」を確かめるテストはそのまま。
