---
paths:
  - "src/**"
  - "__tests__/**"
  - "scripts/**"
  - "prisma/**"
  - "*.mjs"
  - "*.ts"
---

# lint・型・整形

> 旧 CLAUDE.md からの移し。経緯の全文は docs/claude-history.md。

## lint の見方（旧 1 節）

### lint の見方

`npm run lint` は **error 0 / warning あり**が正常。警告の総数を減らす作業を
続けているので、**PR の前後で総数が増えていないこと**を必ず確認する。

```bash
npm run lint 2>&1 | tail -2
```

自分が足したコード（テストを含む）で警告を増やしてしまう事故が実際に起きている。
未使用の引数、不要になった `useMemo` の依存などに注意。

**総数は環境をまたいで比べない。**同じコミットでも実行する場所で違う。
実測でクラウド側 423 / ローカル 434 と 11 件ずれていた。原因の一部は
手元にだけある使い捨てスクリプトで、`eslint.config.mjs` の
`globalIgnores` を `.gitignore` に合わせて消した（10 件ぶん）。
残りの差は特定できていない。**必ず同じ環境で PR の前後を比べること。**

## prettier（旧 1 節）

### prettier

リポジトリには**元から prettier 非準拠のファイルが複数ある**。CI は prettier を
見ていない。`prettier --write` をファイル全体に掛けると**無関係な整形が大量に
混ざる**ので、次の手順を守る。

1. 触る前に `npx prettier --check <file>` で元の状態を記録する
2. 元から非準拠なら、自分が足した部分だけ手で整える（ファイル全体を整形しない）
3. 元から準拠していたファイルだけ `prettier --write` してよい

**1 の確認は、リポジトリの中のパスで行う。**`git show HEAD:<file>` を
`/tmp` に書き出して検査すると、**別の答えが返る。**2026-09-15 に踏んだ:
`CLAUDE.md` の写しは「準拠」と出たのにリポジトリの中では非準拠で、
その結果を信じて `--write` を掛け、**無関係な整形が 100 行以上混ざった**
（表の桁揃えと `financial_*` の escape）。prettier は掛ける対象のパスから
設定を解決するので、リポジトリの外に置いた時点で別物になる。

元から非準拠のファイルを触るときは、**掛かる差分の行数を前後で比べる**のが
確実。同じなら自分は何も増やしていない。

```bash
npx prettier <file> > /tmp/want.md   # 検査対象はリポジトリの中のまま
diff <file> /tmp/want.md | wc -l     # 触る前と後で同じ数か
```

---

## 型（旧 3 節）

### 型

- `any` を消すときは**実際の型に置き換える**。`unknown` にしてキャストで逃げない
- **新しく似た型を作らない。**既存の定義を使う
  （`utils/ephemerisEngine` の `Direction` / `StarFrequency` / `ActionIntent`、
  `utils/directionStatus` の `LayerMode`、`lib/userSettings` の `Settings` など）
- `catch (e: any)` は `src/lib/errorMessage.ts` の取り出しを使えば外せる。
  用途で使い分ける（4 節の表を見ること）。**キャストで押し通さない**

## 同じことを 2 か所に書かない（旧 3 節）

### 同じことを 2 か所に書かない

`docs/site-spec.md` の方針。実装を寄せるときは、**寄せ先が既にあるか先に探す**。
`lib/geoDirection.ts` は「集約するために作られたモジュール」が二重に存在していた例。

## lint 警告の削減（旧 4 節）

**今の数（2026-12-16、この box で master 44013e40 を実測）：警告 65 件 / error 0。**
内訳は react-hooks/set-state-in-effect 41、react-hooks/immutability 9、
react-hooks/exhaustive-deps 9、@next/next/no-location-assign-relative-destination 4、
react-hooks/purity 1、@typescript-eslint/no-unused-vars 1。
CI の警告ゲート（scripts/lint-warning-gate.mjs）は上限の数字を持たず、
同じランナーで比較元（HEAD^1）と数え比べて、**増えていないこと**だけを見る。
総数は環境で変わるので、環境をまたいで比べない。
2026-09-12 時点の内訳（総数 20）と、そこまでの経緯は docs/claude-history.md の旧 4 節。

### やってよいこと

- 未使用の import / 変数 / 引数を消す
- `any` を実際の型に置き換える
- `@ts-ignore` を `@ts-expect-error` にする
- `catch (e) {}` で `e` を読んでいないものを `catch {}` にする（省略可能 catch 束縛）

### やってはいけないこと

- 挙動を変える
- 数値・しきい値・条件式に触る
- ファイルやコンポーネントを丸ごと消す（未使用に見えても別途判断）
- `any` を `unknown` で埋めてキャストで逃げる（それなら手を付けないほうがよい）
- テストを消す・skip する
- 減らせないファイルを無理に触る（飛ばして報告する）

**新しく書くコードで set-state-in-effect を増やさない。**localStorage の値を
「効果の中で読んで setState する」形は必ずこれに当たる。`useSyncExternalStore`
を使えばサーバーでは既定値・クライアントでは保存値を読めて、水和のずれも
React が面倒を見る（#962 の `NewsCards` が見本）。

## catch の文言の取り出し（旧 4 節）

`catch (e: any)` は 65 件あって、**残りは `SolarTimeClock.tsx` の 4 件だけ**。
注釈を外すと `e` は `unknown` になって `.message` や `.code` が読めなくなるので、
`src/lib/errorMessage.ts` に取り出しを 3 つ置いた。**キャストは使っていない。**

| 関数                           | 何を返すか                                  | どこで使うか                 |
| ------------------------------ | ------------------------------------------- | ---------------------------- |
| `toUserMessage(err, 既定?)`    | 画面用に**加工した**文言。英語→日本語の案内 | 赤帯など、利用者が読むところ |
| `toLogMessage(err)`            | **加工しない**生の 1 行                     | ログ。原因を追う人が読む     |
| `toResponseMessage(err, 既定)` | Error の message か、無ければ既定           | API の応答本文               |
| `errorCode(err)`               | **文字列の** `code`（`ENOENT` / `P2037`）   | 種類で分岐するところ         |
| `errorStatus(err)`             | **数値の** `code`（401 / 403）              | 同上（SDK が数値で返す場合） |

`errorCode` と `errorStatus` は**互いに素**。文字列版は数値を、数値版は文字列を返さない。
`=== "ENOENT"` に数値が、`=== 401` に文字列の "401" が紛れ込むと、どの分岐にも入らない
まま静かに落ちるため。

**「catch を見たら一律に置換」ではない。**実際には 6 通りに分かれた。

| 形                             | どうするか                  | 例                                                   |
| ------------------------------ | --------------------------- | ---------------------------------------------------- |
| 応答にもログにも入れない       | 注釈を外すだけ              | `music/analyze`                                      |
| ログだけ                       | `toLogMessage`              | `site_guardian_daemon`・widget 各種                  |
| 応答に入れる（開発者向け）     | 英語の既定を足す            | `omni/*`・`timeline`                                 |
| 応答に入れる（**画面に届く**） | **日本語**の既定            | `api/nba`（`NBADashboard` が赤帯に出す）             |
| 応答が文言でなく**コード**     | コードを返す                | `relocation/auspicious-days`                         |
| 再試行や種類の判定に使う       | `errorCode` / `errorStatus` | `nifty_extractor`（P2037）・`api/twitter`（401/403） |

**置き換える前に「その応答の error を誰が読むか」を必ず確かめること。**
`api/nba` は画面に届くので、英語の既定だと `toUserMessage` に汎用の文言へ丸められて
何の失敗か伝わらなくなる。機械的に流していたら取りこぼしていた。

## 言葉と評価の一貫性（旧 4 節「次にやるとよいもの」1）

**1. サイトの言葉と評価の一貫性。**評価はサイト全体で段階評価
（S 三盤吉〜X 五大凶殺・天中殺）の 1 系統だけにした（#698 で 12 か月の
見通し、#712 でシミュレータの Q 値を廃止）。疑似物理・健康断定の文言は
#710〜#711・#716 と **#720〜#727 の総点検で一巡した**（履歴ページ、
月相の助言、暦カレンダー、ゾーン定義、天文モードの説明、時期スコアラー、
凶殺の説明表、占術インサイト）。占い機能（タロット・数秘・マヤ暦・
カバラ・易経）は一語ずつ直すのではなく、**表示側に免責の前提を 1 行
置く**方式にした（#725。意味語彙の定番対応表はそのまま）。
**新しい画面・文言でこの 2 つを崩さない**ことが以後の決め事。
効果や健康への影響は断定せず「〜とされる」で書く。
`grep -rn "エネルギー" src/` に出てよいのは、規則を書いたコメント・
タロットの意味語彙・Post-lunch dip・「測っているのではない」という

## 字面で探すと取りこぼす。型で探す（旧 4 節）

### 字面で探すと取りこぼす。**型で探す**

#540〜#544 で「絞り込みの見方（`directionFilterMode`）を読む所を全部
検証に通した」と報告したが、**3 か所取りこぼしていた**（#552 で訂正）。

    api/relocation/auspicious-days   searchParams.get が改行を挟んでいた
    api/relocation/history           同じファイルの別の関数にもう 1 つあった
    relocation/arbitrage/page.tsx    画面側（localStorage と保存済みプラン）

`grep` で当たらない書き方をされていると見つからない。**型を狭めて tsc に
出させると全部出る。**同じ事故は方位の集約でも 2 回起きている（3 節）。

**union を受け取る所を `string` のままにしない。**名前を付けて
（`DirectionFilterMode` / `ActionIntent`）、素の文字列は
`parseDirectionFilterMode` / `parseActionIntent` を通してから渡す。
そうすれば「まだ通していない所」は tsc が教えてくれる。

## キャストは「消す」より「なぜ残すか」を書くほうが要ることがある（旧 4 節）

### キャストは「消す」より「なぜ残すか」を書くほうが要ることがある

`DestinationMapPanel` の `e.target.value as ActionIntent` は**残した**
（#553）。`parseActionIntent` に替えると `ephemerisEngine` を**値として**
import することになり、判定エンジンが丸ごと client のバンドルに乗る
（#177〜#179 で重い依存を遅延させた経緯がある）。

**字面で一律に置き換えていたら、表示の速さを黙って落としていた。**
`import type` だけで済ませてあるファイルを触るときは、値の import を
増やしていないか必ず見ること。

（その後 `parseActionIntent` は暦エンジンを引かない葉
`utils/directionFilterMode` に移ったので、2026-09-29 にこのキャストは
外した。**直し方は「エンジンを import する」ではなく「軽い葉に出す」。**）

## 消してはいけない「未使用」（旧 4 節）

### 消してはいけない「未使用」

未使用に見えても消してはいけないものが見つかっている。
**未使用の警告は「要らない」ではなく「繋がっていない」のしるしのことがある。**

| どこ                        | 何                                         | なぜ残すか                                                                                                                                                                                                                                                                           |
| --------------------------- | ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `SolarTimeClock.tsx`        | `setMapProperties` / `setPressureDrop`     | 機能が初期値のまま止まっているしるし                                                                                                                                                                                                                                                 |
| `PersonalProfileConfig.tsx` | `setBaseSyncTimestamp`                     | 同上                                                                                                                                                                                                                                                                                 |
| `scripts/gas_newsletter.js` | `doGet` / `doPost` / `sendDailyTechDigest` | **Google Apps Script が名前で呼ぶ入口。**消すと動いている Apps Script が壊れる。警告は入口ごとに理由つきの `eslint-disable-next-line` で抑えた（2026-09-07。`/* exported */` は @typescript-eslint 版には効かず、試して 3 件残った）。本当に未使用の関数が増えればそれだけ警告に残る |

「作りかけのしるし」も、**親ごと要らないと決まればそこで終わる。**
`api/relocation-timing` の `mapping` はこの表に載っていたが、route 自体が
誰からも呼ばれない課金 API だったため、利用者の判断で route ごと消した
（#457）。しるしとして残すのは「いつか繋ぐかもしれない」あいだだけ。

逆に、**確かめたうえで消してよかった**例もある。`MetaphysicalConfigBar` の
`handleToggleClassical` は、511〜536 行に暦基準／木星黄経の**両方向のボタンが
揃っていて**どちらも `saveConfig` を直に呼んでいた。単独の切り替えだった頃の
名残で、機能は失われていなかった（#451）。

**「未使用のハンドラ」を見たら、呼び出し側を探してから決めること。**

## @ts-ignore は空回りしていることがある（旧 4 節）

### `@ts-ignore` は空回りしていることがある

`@ts-expect-error` に置き換えると、tsc が「そこにエラーが無い」と教えてくれる。

```
src/app/api/relocation-timing/route.ts(25,7):
error TS2578: Unused '@ts-expect-error' directive.
```

（このファイル自体は後に #457 で消えたが、見つけ方の実例として残す。）

実際に 1 件、**何も抑えていない `@ts-ignore`** が見つかった（#449）。
`@ts-ignore` は対象の行が正しくても黙るので、要らなくなっても気付けない。
置き換えは「規則だから」ではなく、これを見つけるためにやる。

`scripts/` は `tsconfig.json` の `exclude` に入っていて **`npx tsc --noEmit` の
対象外**。スクリプトの型を触ったら、そのファイルだけを含む一時 tsconfig を
作って別に通すこと（#149 が見本。`scripts/eheya_extractor.ts` の型の嘘、#157 の
`Horizontal` / `Prisma.DbNull` はどれもこれで見つかった）。

```jsonc
// tsconfig.scripts.tmp.json（コミットしない）
{
  "extends": "./tsconfig.json",
  "include": ["scripts/<file>.ts"],
  "exclude": [],
}
```

スクレイパーの `any` は、ほとんどが「外部 JSON に型が無い」ことから来ている。
**ページ全体を型にしない。**その取り込みが実際に読む枝だけを写し、素の JSON を
型として読む箇所を 1 か所に閉じ込める（#149 の `Building` / `RoomEntry`、
#151 の `NiftyBukken`）。

## 手を付けずに残してあるもの（理由つき）（旧 4 節）

### 手を付けずに残してあるもの（理由つき）

- **API / エンジンの応答を抱えている `any`** — `NBAData` の中身、`forecastData`、
  `metadata`、`nbaEvaluations` など。型を切るには応答側のモデル化が先
- **recharts の `Tooltip content={({...}: any)}`** — `TooltipContentProps` を当てると
  `payload[].value` が `ValueType` になり、`.toFixed()` に cast か `Number()` が要る。
  cast は禁止、`Number()` は挙動が変わる
- **`react-hooks/exhaustive-deps`** — 依存配列は再レンダリングのタイミングを変える
