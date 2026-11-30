# 記事「今日の吉方位と時間帯」への YouTube 埋め込み（2026-11-30）

- 承認（2026-11-30 12:33 JST、質問カード t128s653）: 「動画の埋め込み、本番反映までいいよ」。対象はこの 1 件だけ。#1938 と #1941 には触れていない（どちらも開いたまま）。
- 対象頁: https://cloud-palette.com/blog/todays-lucky-direction-by-hour
- 動画: `_6fYdnZ-aZ4`（題名「今日の吉方位と時間帯はどう読む？｜日盤の凶は時盤で消えず、刻の境目は札幌と福岡で40分以上ずれる」、尺 6:55、方位すまい手帖、2026-11-30 公開）

## 変更

コード作業は box の Codex CLI。クラウドエージェントは使っていない。

既存記事と同じ方式にした。

- ファイル: `content/blog/todays-lucky-direction-by-hour.md` のみ
- frontmatter に `youtubeId` / `videoUploadDate` / `videoDuration` / `videoTitle` を追加（`videoTitle` は記事の題と動画の題が違うため。iframe の title と VideoObject の name に使う）
- 「先に結論」の直後に `::youtube` を 1 行挿入。本文の文言は変えていない。`updatedAt` もそのまま
- 埋め込みは既存の YouTubeFacade（youtube-nocookie、lazy、16:9）

ブランチ: `grok-bot/embed-video-lucky-direction-by-hour`（コミット `ed5edae8e714808aa08c72525054ae87958e6f41`、12:38:51 JST）

## PR とマージ

- PR: https://github.com/ishibashm/portfolio/pull/1942
- CI: https://github.com/ishibashm/portfolio/actions/runs/46348435200 （12:39:30 JST 開始、12:49:57 JST 完了、成功、10分23秒）
- squash マージ: `19d03c7966fb16d7ec9d6f7af956332e219c80bb`（2026-11-30 12:53:14 JST）
- コミットメッセージ: 「記事「今日の吉方位と時間帯」に YouTube 動画を埋め込む (#1942)」

## デプロイと取り込み

- Cloud Run 自動デプロイ（blog-471319 / portfolio-app）成功。スモークテスト通過。
- デプロイ: https://github.com/ishibashm/portfolio/actions/runs/46349817868
- 開始 12:53:18 JST、Cloud Run への反映 12:57:56 JST、スモークテスト完了 12:58:00 JST、ワークフロー完了 12:58:33 JST（約 5 分 15 秒）
- blog-import.yml（workflow_dispatch、mode=apply、overwrite=true、confirm=OVERWRITE、only=todays-lucky-direction-by-hour）: https://github.com/ishibashm/portfolio/actions/runs/46349849980
- 開始 12:53:37 JST、完了 12:55:12 JST。ログは「対象を 1 本に絞る」「~ todays-lucky-direction-by-hour: 上書き」「追加 0 / 上書き 1 / 更新日だけ 0 / 非公開 0 / 飛ばした 0」。IndexNow は当該記事と /blog の 2 件で HTTP 200。

## 本番確認（13:00 JST 頃）

https://cloud-palette.com/blog/todays-lucky-direction-by-hour は 200。

- iframe: `https://www.youtube-nocookie.com/embed/_6fYdnZ-aZ4?rel=0`、`loading="lazy"`
- iframe の title と VideoObject の name は動画の題名どおり
- VideoObject の duration は `PT6M55S`、uploadDate は `2026-11-30T00:00:00+09:00`
- 置き場所は「先に結論」の直後、次の見出し「日盤と時盤は、何が違うのか」の前

幅 390 / 1280 × ライト / ダークの 4 通りで確認。横はみ出しはなし。iframe の比は 1.778（16:9）。ダークで枠が白く浮くこともない。

スクショは箱の `/workspace/screens-cp23/`（全幅 4 枚 + 埋め込み付近 4 枚、計測結果 `result.json`）。

#1938 と #1941 は開いたまま（マージしていない）。この記録は docs ブランチにだけ置き、master には入れない。
