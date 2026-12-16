---
paths:
  - "src/utils/**"
  - "src/lib/**"
  - "src/components/**"
  - "src/app/**"
  - "scripts/**"
  - "__tests__/**"
---

# 判定・方位・暦（日本時間）

> 旧 CLAUDE.md からの移し。経緯の全文は docs/claude-history.md。

## 判定ロジック（旧 3 節）

### 判定ロジック

九星気学の判定が入っている。**しきい値・条件式・数値には触らない。**
変える必要があると思ったら、まず相談する。

判定の見え方が変わる変更（方位の割り当て、段階の境目など）は、

1. 変更前の実装をテストファイルに写す
2. 変更後と同じ答えになることを、広い入力範囲で固定する
3. **旧挙動を戻すとテストが落ちることを確認する**（空回りするテストを避ける）

この手順を踏むこと。過去の PR（#138〜#143）が見本。

### 方位の計算

**「方位角を八方位に落とす」実装は `src/utils/directionGeo.ts` の
`directionFromBearing` ただ 1 つ。**新しく書かない。

同じ処理が最大 7 か所に散っていたのを #135・#136・#140・#141・#142 で集約した。
探すときは**関数名ではなく実装のパターン**で引く（名前がバラバラだったため
名前で探して 2 回取りこぼした）。

```bash
grep -rn "b >= 345 || b < 15" src/     # 伝統区分のコピーが増えていないか
grep -rn "22.5) % 360) / 45" src/      # 45度等分のコピーが増えていないか
```

**時間軸（`layerMode`）を方位ごとのステータスに畳む実装も 1 つ。**
`src/utils/directionStatus.ts` の `statusForLayerMode`（1 方位）と
`vectorsForLayerMode`（8 方位まとめて）だけ。`layerMode === "year" ?
yearLayer : … : finalVectors` の if の連鎖を**新しく書かない。**同じ連鎖が
6 か所（ホームの 3 部品・municipalities-wealth・arbitrageAstro・
relocation/export）に写されていて、どれも 年+月／月+日／年+日 を知らず
全統合に落としていた（TacticalMagneticMap は空を返していた）。同じ画面で
地図は合成、スコアカードは全統合、という食い違いになる（#1118〜#1121）。

```bash
grep -rn '=== "year")' src/       # 連鎖が戻っていないか（gcpBilling の Intl は無関係）
```

**判定は必ず真北で行う。**磁北は「方位磁針で測るとずれる」注意としてのみ使う
（`DECLINATION_WARNING`、`magneticDirection`）。理由は `/houi` の記事が全国向けの
静的ページで偏角を持てないため。判定を磁北にすると記事と全ツールが恒久的に食い違う。

偏角は出発地ごとに `utils/geomagnetism` から引く。**取得できないときは 0（補正なし）**。
以前は東京の -8.2 度で埋めており、沖縄や北海道の利用者に東京の偏角を当てていた。

## 暦は日本時間で引く（旧 3 節）

### 暦は日本時間で引く（`Solar.fromDate` を使わない）

lunar-javascript の `Solar.fromDate(date)` は**実行環境のタイムゾーン**で
年月日を読む。本番（Cloud Run）は UTC なので、これを使うと日の境目が
日本時間の 0 時ではなく**9 時**になり、毎日 0〜9 時は前日の暦で判定が出る。
実際に古典盤がそうなっていた（#456。日盤の 37.3% がずれていた）。

必ず `getZonedDateTimeFields(date, 9)` を通して `Solar.fromYmdHms` で
組み立てる（`ephemerisEngine` の `solarInJst` が見本）。#456〜#459 で
総点検し、**コード上の `Solar.fromDate` は 0 件**にした。増やさないこと。

```bash
grep -rn "\.fromDate(" src/   # コメント（baziEngine の旧実装の記録）以外に出たら直す
# Solar だけでなく Lunar.fromDate も同じ罠。Solar の字面だけ探していて
# ClockDisplay の Lunar.fromDate を 1 件取りこぼした（#623 で訂正）
```

**暦だけの話ではない。軌道計算にも同じ罠がある**（2026-09-07 に 2 件）。
ユリウス日は**世界時の正午**で繰り上がるので、`Math.floor(jd)` を日の
指標に使うと日の境目が **21 時**に、`Math.floor(jd + 0.5)` なら **9 時**に
なる。独自モデルの日盤（#1073）と時盤（#1074）がそれぞれこれだった。
日盤は 21 時以降に翌日の星を出しており、**同じ画面の古典盤と別の日を
指す時間帯が毎晩 3 時間**あった。

上の grep は字面（`.fromDate(`）を見るので、こちらには当たらない。
**日を数える所は必ず日本時間で**（`jstNoonOf` / `getZonedDateTimeFields`）。

```bash
grep -rn "Math.floor(jd" src/   # 日の指標。日本時間の正午を通しているか見る
```

**生年月日の文字列も同じ罠**（#1092〜#1099。2026-09-07）。`new Date("1990-01-02T05:30")`
は時差の指定が無いので**実行環境のタイムゾーン**で読まれる。本番（UTC）では
日本時間のつもりの時刻が 9 時間ずれ、**立春の前後 9 時間に生まれた人は
本命星が 1 つ変わる**（1985-02-04T05:00 で古典 7 と 6 に割れた）。時刻を
入れた人は時柱が必ずずれる。ホームの入力欄は datetime-local なので実際に届く。

同じ規則が API に 6 つ写されていて、`api/nba` だけが素の `new Date` だった
（同じ人がホームとシミュレータで違う本命星を見ていた）。読み方は
`utils/japanDate` の **`parseJapanDateTime` ただ 1 つ**。画面側も同じ
（日本より西の端末で前日になる）。読む側（`getFullYear()` など）も
`getZonedDateTimeFields(d, 9)` で揃えないと元に戻る（#1093）。
**日付だけ（`YYYY-MM-DD`）の扱いは変えていない**（UTC の 0 時＝日本時間の
9 時。日本時間の 0 時に変えると時刻未入力の人の時柱が巳から子へ動く）。

```bash
grep -rn "new Date(birthDate" src/     # 0 件を保つ。見張りは birthInstantJst / clientBirthParseJst
```

**旧暦の月日も同じ罠の仲間**（#1838・#1839。2026-11-14）。lunar-javascript の
`getLunar().getMonth()` / `getDay()` は**中国の暦**で、朔を北京時間で日に丸める。
朔が日本時間の 0 時台に来る月は中国で前日が 1 日になり、**その月の六曜と
不成就日が全部 1 日ずれていた**（2026-10・2027-02・2028-01。2027-02-28 の
天赦日が大安と出ていたが日本の暦では仏滅）。日本時間で引いても直らない
（年月日の読み方ではなく、暦そのものの違い）。旧暦は `utils/lunar` の
**`getLunarDate` ただ 1 つ**から引く。干支・九星・節気は日中で同じなので
lunar-javascript のままでよい。

```bash
grep -rn "getLunar()\.getMonth()\|lunar\.getMonth()\|lunar\.getDay()" src/   # utils/lunar 以外に出たら直す
```

**サーバで描く頁の `toLocaleDateString("ja-JP")` は `timeZone` 必須**（#1107）。
省くと実行環境の日付になる。`/relocation/purchase` の「最終更新」は集計が
23:49 UTC（翌 08:49 JST）に走るため**常に 1 日前**だった。`"use client"` で
ない `src/app` を `serverPagesDateTimeZone.test.ts` が見張る。
