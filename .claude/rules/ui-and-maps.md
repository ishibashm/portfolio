---
paths:
  - "src/app/**"
  - "src/components/**"
  - "src/lib/**"
  - "scripts/build_blog_images.mjs"
  - ".gitignore"
---

# 画面・地図・見た目

> 旧 CLAUDE.md からの移し。経緯の全文は docs/claude-history.md。

## 地図の部品は 1 つにする。写しは必ず食い違う（旧 3 節）

### 地図の部品は 1 つにする。写しは必ず食い違う

Leaflet の地図は 5 つある（`ArbitrageMapInner`・`MagneticMapInner`・
`LocationPickerInner`・`nba/SimulatorMap`・`nba/PastMoveMap`）。
**共有する部品は `src/components/map/` と `src/lib/` に 1 つずつ。**

- 現在地（追従つき）… `map/CurrentLocationControl`（層だけなら
  `map/CurrentLocationLayer`、購読だけなら `lib/useWatchedPosition`）
- 明暗の切り替え … `lib/useMapTheme`
- 下地タイル（下地を選べない画面用）… `map/StandardBaseTile`
- 八方位の扇形の頂点 … `utils/directionGeo` の `directionWedgePoints`
- 地図クリックで座標を拾う … `map/MapClickPicker`
- 器のサイズ追従 … `map/InvalidateMapSize`
- 名所（一宮・名勝。Wikidata）… `map/PowerSpotLayer`（判定は
  `lib/powerSpots` の `spotFromBase`。SpotVerdict と同じ経路）
- 利用者が登録した地点（端末の localStorage だけ）… `map/UserSpotLayer`
  （置き場は `lib/userSpots`。**サーバーに送らない**）
- 4 層の盤から吹き出し用の 8 方位セルを組む … `lib/spotCellsFromLayers`
  （暦エンジンを引くので、物件検索の地図が読む `lib/powerSpots` には
  置かない）

集約する前は同じものが 2〜5 か所に写されていて、**4 件の実害が出て
いた**（#774〜#778 で解消）。

1. **扇形の縁が方位の境目から食い込む。**中心と弧の点しか置かず、
   縁を地図上の直線で結んでいた。境目は大圏なので、実測で最大
   2.71 度・**横に 24km**。境目から 24km 以内の街が、判定では吉方位
   なのに扇形の外に描かれていた（#776。物件の地図は共通関数を使って
   いて無事だった）
2. **明暗が別タブに伝わらない**（`storage` を購読していなかった。#774）
3. **地図に置いたボタンを押すと真下の座標が選ばれる。**クリックの
   守り（`.leaflet-control` を除く）が 3 か所のうち 1 か所にしか
   無かった（#778）
4. 現在地ボタンのクリックが地図へ漏れる。**React の `stopPropagation`
   では止まらない**（Leaflet は地図の器に直接 `addEventListener` して
   いて先に走る）。`L.DomEvent.disableClickPropagation` を使う（#778）

**新しく地図を足すとき・地図に何かを置くときは、まず上の一覧を見る。**

## React の props（旧 3 節）

### React の props

**未使用に見えても props を消さない。**呼び出し側とずれる。
interface の受け口は残し、分割代入からだけ外す（`BioMagneticDashboard` が見本）。

## 黙って別のものに落ちる 2 つ（旧 3 節）

### 黙って別のものに落ちる 2 つ

どちらも**画面は出来上がる**ので、見比べるまで気付けない。

**1. `.gitignore` の `*.txt` は、名前が `.txt` で終わるディレクトリごと消す。**
App Router では URL の綴りがそのままディレクトリ名になるので、`/llms.txt` の
ようなルートは中の `route.ts` まで巻き添えになる。`git add -A` は黙って
飛ばし、**手元では tsc が通る**（ファイルは存在する）。CI で初めて
`Cannot find module` として出た。除外を足す場所は `.gitignore` の

```
!src/app/ads.txt/
!src/app/llms.txt/
!src/app/llms-full.txt/
!src/app/indexnow-key.txt/
```

**4 回踏んでいる。**`.txt` で終わるルートを足したら、必ずここへ 1 行足す。

**2. フォントは名指ししても、無ければ fontconfig が代わりを返す。**
記事の図を作る `scripts/build_blog_images.mjs` は
`"Noto Sans CJK JP","Hiragino Sans",sans-serif` と指定していたが、どれも
入っていない環境では **WenQuanYi Zen Hei（中国語）** に落ちる。27 枚すべてが
それで描かれていた。漢字の字形が中国のものになる字があり（毎／每 など）、
日本語話者はそこに違和感を覚える。

指定しただけでは確かめたことにならない。**`fc-match` の返り値を突き合わせ、
一致しなければ止める**（同スクリプトの `checkFonts`）。

```bash
fc-match -f "%{family}" "Noto Sans CJK JP:lang=ja"   # 一致するか見る
apt-get install fonts-noto-cjk                        # 足りないとき
```

図の書体は**見出しが源ノ明朝・本文が源ノ角ゴシック**。記事ページの見出しが
`font-serif` なのと揃えてある。

## 頁の横幅（旧 3 節）

### 頁の横幅

**値は 2 つだけ。**新しい数字を増やさない。以前は道具の頁だけで
1024 / 1152 / 1280 / 1400 / 1600 の 5 通りあり、同じ作りの画面で幅が違っていた
（#218・#220・#227・#228 で揃えた）。

| 幅               | どの頁                                            | 理由                                   |
| ---------------- | ------------------------------------------------- | -------------------------------------- |
| `max-w-[2560px]` | 地図と一覧を左右に並べる（`arbitrage`・`wealth`） | 余った幅がそのまま地図の描画面積になる |
| `max-w-[1700px]` | **それ以外の全部**                                | 画面を余白で埋めない                   |

**記事も 1700px。**以前は読み幅（680〜860px）で止めていた。日本語は文字ごとに
折り返せるので長い行は追いにくい、という理由だったが、索引だけ広げた結果、
目次から章に入った瞬間に狭くなって不揃いだった。利用者の指示で全画面を
幅いっぱいに揃えた（#250〜#252）。**記事だけ狭くする例外を戻さないこと。**

読みにくさが問題になったら、器を狭めるのではなく**段落側**で対処する
（`max-w-[70ch]` を本文の段落に付ける、目次を横に置いて 2 段にする、など）。
器を狭めると同じ頁の表や升目まで巻き添えになる。

例外は**入力欄が主役の頁**だけ（`/login` の `max-w-md`）。横に伸ばしても
入力欄が間延びするだけで何も買わない。

**器を広げるときは、中の並べ方も一緒に見る。**1 列に札を積んだままだと、
説明が 1 行しかない札が 1600px に伸びるだけで幅が何も買わない。`xl` 以上で
列を増やす（`guide` の手順は 2 列、`houi` の星は 3 列）。ただし**中身の数を
見てから**決める。`houi` の年の一覧は 3 件しか無く、6 列にすると右半分が空いた。
縦の導線のように 1 列を前提にした飾りは、そこで消す。

**器を広げても中が広がるとは限らない。**ホームは外側を 1700px にしても
`SolarTimeClock` が自分の中に `max-w-4xl`（896px）を 15 か所持っていて効かなかった。
広げる前に、描画される部品の側にも上限が無いか見ること。

```bash
grep -rn "mx-auto" src/components --include=*.tsx | grep -E "max-w-(3xl|4xl|5xl|6xl|7xl)"
```

本文の行長は**器ではなく段落**で守る（`max-w-[70ch]` など）。器を狭めて
守ろうとすると、同じ頁の表や地図まで巻き添えになる。

---
