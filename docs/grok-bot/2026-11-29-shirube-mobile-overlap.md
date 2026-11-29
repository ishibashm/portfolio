# しるべのスマホ重なり修正（PR #1935、2026-11-29）

毎日の監査で記録した問題4（幅390で、右端の徘徊役しるべが本文の行末に少し重なる）を直した。マージはしていない。

- PR: https://github.com/ishibashm/portfolio/pull/1935
- ブランチ: `grok-bot/shirube-mobile-overlap`（origin/master `6f2f7fb5` = #1934 取り込み済みから作成）
- コミット: `717146eb`「スマホでしるべが本文に重ならないようにする」
- 作業は箱の worktree `/workspace/pf-shirube-mobile-overlap` で、Codex CLI が実装した

## 直し方

- 幅 640px 未満の `main.site-main-content` に右 52px のガターを確保し、本文の行末がしるべの定位置に入らないようにした
- 徘徊の左右移動もこのガター内に収めた。定位置のサイズと右余白（スマホ 84px 高・右 2px）は変えていない
- PC幅の見た目は変えていない。トップの指さしポーズ（`AgentEntry` の `pose="pointing"`）は触っていない。半透明にはしていない

## 確認

ローカル next dev（ダミー環境。本番DB・本番設定には未接続）で、幅 390 / 360 / 1280 × ライト / ダーク、対象は本命殺の記事・`/calendar/2027-04`・トップ・`/houi`。

- スマホ幅の本文重なりは解消（修正前は blog 390、calendar 390/360、houi 390 で重なりあり）
- html/body の横はみ出しなし
- トップの指さしポーズは残っている
- 1280px のサイズ・定位置は変更なし。calendar 右下の「大安」とのわずかな重なりは、PC幅を変えない方針のため未着手

関連テスト 79件、`tsc --noEmit`、prettier / eslint 通過。

スクショは箱の `/workspace/screens-shirube-overlap/`（修正前・修正後、レポート JSON つき）。代表は `before-blog-390-light.png` と `after-blog-390-light.png`、カレンダーは `before-calendar-390-light.png` / `after-calendar-390-light.png`。
