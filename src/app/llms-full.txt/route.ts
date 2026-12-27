import { NextResponse } from "next/server";
import {
  CORE_ROUTES,
  SITE_NAME,
  SITE_TAGLINE,
  SITE_DESCRIPTION,
  coreRouteLabel,
} from "@/lib/siteStructure";
import { loadBlogPosts } from "@/lib/blogStore";
import { PREF_REGION, prefNameByCode } from "@/lib/prefContent";
import { PREF_EDITORIAL } from "@/lib/prefEditorial";
import { AREA_EDITORIAL } from "@/lib/areaEditorial";
import { AREAS, AREA_GENERATED_AT } from "@/lib/areaContent";
import { contentYears } from "@/lib/kigakuContent";
import {
  buildYearlyCalendar,
  yearlyCalendarLlmsLines,
} from "@/lib/yearlyCalendar";
import {
  llmsMonthCalendarLine,
  llmsYearDirectionLines,
} from "@/lib/llmsFocusPages";

export const runtime = "nodejs";
export const revalidate = 86400; // 24 hours cache

/**
 * AI クローラ向けの詳細版。
 *
 * 以前は「4つの知能領域（真太陽時・不動産・株価・Katmer）」として書かれており、
 * 株価トレンドの API まで公開ディレクトリに載せていた。テーマを引越しに
 * 絞ったので、記載も中核ルートと実際の判定ロジックだけに合わせる。
 */
export async function GET() {
  const baseUrl =
    process.env.NEXT_PUBLIC_BASE_URL || "https://cloud-palette.com";

  const services = CORE_ROUTES.map(
    (r, i) => `### ${i + 1}. ${r.label}（${baseUrl}${r.href}）\n${r.summary}`,
  ).join("\n\n");
  // 記事は DB（blogStore）から。管理画面で公開した記事が Markdown を
  // 経由せずここへ載るようにする。DB が読めないときは Markdown に
  // 倒れる（blogStore の既定の挙動）。
  //
  // 題だけでなく説明文も載せる。記事の説明文は「先に結論」を縮めた
  // 答え（数字・期間・流派の違い）として書いてあり、AI が記事を開かずに
  // 引ける。題だけだと「天中殺に引越しすると影響はあるのか」という
  // 問いしか渡らず、答え（年に 108〜114 日、午未は 2028 年 2 月 4 日まで）
  // が抜けていた。管理画面で書いた説明文に改行があると箇条書きが
  // 割れるので、空白は 1 つに畳む。
  const blogPosts = (await loadBlogPosts())
    .map((post) => {
      const line = `- [${post.title}](${baseUrl}/blog/${post.slug})`;
      const description = post.description.replace(/\s+/g, " ").trim();
      return description ? `${line}: ${description}` : line;
    })
    .join("\n");

  // 年ごとの日取り。頁（/calendar/{年}）と同じ集計から、日付そのものを
  // 載せる。「2027 年の天赦日はいつか」は年末年始にいちばん聞かれる問いで、
  // 頁を開かずに答えられる形にしておく。
  const yearlyDays = contentYears()
    .map((year) => yearlyCalendarLlmsLines(buildYearlyCalendar(year), baseUrl))
    .join("\n\n");

  /* 都道府県ページは 47 県ぶん手で文章を書いてある。Search Console の
     実測では表示の付くクエリのほぼ全部が「地名 家賃相場」なのに、
     llms.txt にも llms-full.txt にも 1 つも載っていなかった。
     地方ごとにまとめて出す（呼び名は PREF_REGION に合わせる）。 */
  const prefsByRegion = new Map<string, string[]>();
  for (const code of Object.keys(PREF_EDITORIAL).sort()) {
    const name = prefNameByCode(code);
    const region = PREF_REGION[code];
    if (!name || !region) continue;
    if (!prefsByRegion.has(region)) prefsByRegion.set(region, []);
    prefsByRegion.get(region)!.push(`[${name}](${baseUrl}/houi/pref/${code})`);
  }
  const prefLines = [...prefsByRegion]
    .map(([region, links]) => `- ${region}: ${links.join(" / ")}`)
    .join("\n");

  const content = `# ${SITE_NAME} — ${SITE_TAGLINE}

Website: ${baseUrl}
Language: ja
License: Proprietary / Citable for Public AI Search Engine Attribution

---

## 概要

${SITE_DESCRIPTION}

引越し先と日取りを決めるための一連の判断を、同じ計算エンジンで一貫して行います。
${coreRouteLabel("/relocation/arbitrage")}・地域比較・日取り選び・自分の吉方位の確認が、すべて同一の方位盤と
同一の吉凶判定を共有しています。

---

## 提供している機能

${services}

## 解説記事

- [引越しの読みもの](${baseUrl}/blog): 計算規則と流派による解釈を区別して解説します。
${blogPosts}

## 年ごとの日取り（天赦日・一粒万倍日・土用）

暦だけで決まり、誰にとっても同じ日です。日付は日本時間、計算値です。方位の吉凶は本命星と出発地で変わるので、別に確かめる必要があります。

${yearlyDays}

## 年ごとの吉方位と、月ごとの引越しに向く日

年の吉方位は年盤（立春で切り替え）、月の吉方位は月盤（節入りで切り替え）で判定します。
年盤で本命星に関係なく凶になる方位は誰にとっても同じですが、吉方位は本命星ごとに違い、
さらに出発地から見た向きで決まります。個別の結果は頁で本命星と出発地を入れて確かめてください。

${llmsYearDirectionLines(baseUrl)}
${llmsMonthCalendarLine(baseUrl)}

---

## 地域ごとのページ

都道府県ごとに、その県の市区町村の家賃相場と、県の面積重心から見た八方位ごとの
市区町村の一覧を出しています。**方位は出発地から見た向きで決まる**ので、県ページの
方位は「県全体を大づかみに見るための目安」です。個別の判断は市区町村ページか
方位スキャナーを使ってください。

${prefLines}

市区町村ごとのページ（${baseUrl}/houi/area/[市区町村コード]）は ${AREAS.length.toLocaleString("en-US")} 市区町村ぶん公開しています。
このうち固有の地域解説を添えた ${Object.keys(AREA_EDITORIAL).length} 頁を、一覧（${baseUrl}/houi/area）で案内しています。各ページには「その方位にこの一覧の候補が
1 つも入らない」ことも書いてあります。**これは「その方位に街が無い」という意味では
ありません。**一覧の母集団は賃貸の掲載を集計できた市区町村（全国 1,917 のうち
${AREAS.length.toLocaleString("en-US")}。${AREA_GENERATED_AT.slice(0, 10)} 時点）なので、掲載を拾えていない街は
最初から入っていません。頁では、150km より先にはある・近すぎて外れている・掲載が
無いだけ・本当に行き止まり、を分けて示しています。

## 掲載を希望する人向け

- [鑑定士の掲載](${baseUrl}/practitioners): 引越しの方位と日取りを扱う鑑定士の一覧。
  掲載は登録制で、内容は各鑑定士によるものです。当サイトが鑑定の結果を保証するものでは
  ありません。
- [物件を掲載したいオーナーの方へ](${baseUrl}/owners): 掲載の考え方と、当サイトが
  しないこと。**媒介・代理（条件の交渉、契約書の作成、重要事項説明）は行いません。**
  宅地建物取引業の免許が要る業務で、当サイトは免許を持っていません。掲載を始めた場合も
  役割は物件を見つけてもらうところまでで、取引態様（貸主か媒介か）を明示し、募集の
  終わった物件は下げます。**掲載の受け付けは準備中です。**

---

## 判定アルゴリズム

### 方位の決め方
- 方位は「出発地（現在の住まい）から物件・候補地への向き」で決まります。出発地が変われば同じ物件でも判定が変わるため、出発地の指定を必須にしています。
- 向きは 2 点間の大圏方位角で求めます。地図上の直線ではありません。八方位の扇形を地図に描くときも縁を大圏で結びます（直線で結ぶと、方位の境目付近で最大 2.71 度・横に 24km ずれます）。
- 判定の基準は常に真北です。磁北は「方位磁針で測るとずれる」という注意として表示するだけで、吉凶の判定には使いません。全国向けの静的ページは出発地ごとの偏角を持てないため、判定を磁北にすると記事と計算が恒久的に食い違います。
- 地磁気偏角は出発地ごとに求めます。取得できない場合は補正しません（0 度として扱います）。全国一律の値を当てると、沖縄や北海道の利用者に別の土地の偏角を当てることになります。
- 八方位への割り当ては盤によって異なります。古典盤は伝統的な区分（東西南北が各 30 度、北東・南東・南西・北西が各 60 度）、天文モードは 45 度の等分です。
- 暦（年盤・月盤・日盤の切り替わり、立春・節入り）は日本時間で判定します。サーバーの時刻帯では判定しません。

### 九星気学
- 生年月日から本命星・月命星を求め、年盤・月盤・日盤の各方位に回座する星を出します。
- 凶方位として五黄殺・暗剣殺・歳破・月破・日破・本命殺・本命的殺・月命殺・月命的殺を判定します。
- 天中殺（空亡）の期間は、移転を目的とする場合すべての方位を対象外として扱います。

### 日取り
- 六曜、天赦日、一粒万倍日、天道方位、土用の期間を突き合わせます。
- 月相による補正を任意で加えられます。

### データの出どころ
- 家賃の水準と空き家率: e-Stat（総務省 住宅・土地統計調査）の公式 API。
- 購入の相場と持ち込み査定: 国土交通省 不動産情報ライブラリの成約価格（売り出し価格ではなく、実際に取引が成立した額）と、地価公示・地価調査。
- 家賃相場の分析（${baseUrl}/relocation/market）: 賃貸ポータルの掲載を集計した結果です。掲載の取り込みは各サイトの規約に従って止めたので、集計はその時点までのものです。物件の掲載そのものは出していません。
- 市区町村の代表点: geolonia/japanese-addresses の公開データ。

---

## 道具として呼ぶ（MCP）

${baseUrl}/api/mcp で MCP（Model Context Protocol）のサーバーを公開しています。
Streamable HTTP・stateless・POST のみ。匿名で使えます。計算は画面と同じ関数、記事と賃貸掲載は読み取りだけです。道具は19個です。賃貸掲載は最終確認から30日を過ぎたものと掲載期限切れを除き、連絡先・取込メール・お気に入りは返しません。スクレイピングと有料APIは呼びません。

- get_honmei_star: 生年月日から本命星（九星）と天中殺の干支を返す。追加項目 kanshi（年月日）、solarTerms（出生年の24節気）、boundaryAlternatives（時刻不明の境界候補）、calendarBasis
- get_kanshi: 生年月日から年月日の六十干支、日柱由来の空亡（kanshi.voidBranches）、各柱の干支併臨年（kanshiHeirin）、二十四節気の計算時刻（solarTerms）を返す。1900〜2100年の YYYY-MM-DD または日時を受け付け、時差省略はJST。日付だけは正午の代表値で、節入り当日は前後両候補とそれぞれの併臨年も返す
- judge_directions: 出発地と生年月日から、指定日の八方位の段階（S 三盤吉〜X 五大凶殺）
- compare_fortune_perspectives: 日付と方位の組を最大10件、九星・干支・五行・陰陽・納音・暦注・十二直・数秘の個人年と個人日について、値・判定・確かさ・説明で返す。九星は judge_directions と同じで、天中殺は弱めるだけで禁止しない。足りない入力は未確認。入力は保存しない。言い伝えは目安で効果の保証はない
- judge_time_slots: 明示した生年月日・緯度・経度から、1日12刻の可否（動いてよい／ふつう。刻単位の天中殺は使わず isVoid は常に false）と刻の九星を返す。includeBoard=true なら九星配置も返す
- judge_hourly_directions: 日付必須、location（lat/lon）省略時は名古屋。本命星honmeiStarか生年月日birthDateは任意（同時指定不可）。judge_time_slotsと同じ真太陽時の12刻について時盤の八方位を返す。五黄殺・暗剣殺は全員に凶。未指定時の他方位はneutral（未判定）。色は既存KYUSEI.colorの時盤中宮の九星色で個人別ではない。年・月・日盤、時破、空亡は合成しない
- get_today_directions: 今日（date 指定も可）の本命星別の日盤と時間帯ごとの吉方位。東京基準。時間帯が要らないときは includeHours=false を指定すると、今日と明日の日盤だけの軽い応答になる
- find_relocation_windows: 年盤・月盤の使える方位と強さが同じ連続期間、天中殺の年・月、3盤そろう日を返す。既定600日、30〜730日。天中殺は既定weaken。入力: birthDate（必須YYYY-MM-DD）、birthTime（任意HH:MM・JST）、lon（必須122〜154）、from（既定今日JST）、days、tenchusatsuMode、involuntaryMove、directionFilterMode。出力: windows（from/to/days/directions/bestTier/allDirectionsBad/tenchusatsu）、tripleDays（最大200日）とtripleDaysTotal、summary。ページ: /houi/relocation-calendar。
- find_auspicious_days: 期間内で、八方位それぞれに動ける日（三盤吉・吉日）を集計する。bestDays[].kanshi に各候補日の年月日干支（JST正午）、solarTerms に走査期間の二十四節気を追加
- get_month_directions: 月盤の本命星別の吉方位。year・month 必須。star（1〜9）を省くと9星の一覧（吉・凶と理由・平、中宮、適用期間）を1回で返す。${baseUrl}/calendar の月の頁の表と同じ
- get_year_directions: 年盤の本命星別の吉方位。year 必須、star 任意で、形は月盤の一覧と同じ。適用期間は立春の日〜翌年の立春の前日（日本時間）。1月〜立春前は前年を指定する。${baseUrl}/houi の年の頁の早見表と同じ。引越しは年盤と月盤の両方で見る
- search_articles: キーワード・話題で公開記事のtitle・slug・description・URL・publishedAt・tagsを最大5件返す。
- get_article: slugで公開記事の見出し別の節を最大4000文字まで返す。DBのBlogPostを読み取り、空・接続失敗時はMarkdownへ落ちる。draftは返さず、書き込み・個人データへのアクセスはしない。
- search_rentals: 公開されていた賃貸掲載を条件で探す。都道府県・市区町村・家賃上限（既定は管理費込み）・間取り・面積・駅徒歩・築年数。既定10件、最大20件。駅名は無く徒歩分だけ。起点の緯度経度を両方渡すと真北の伝統区分で方位を添える。吉凶は含まない
- get_rental: 掲載IDの1件。古いか期限切れなら本文を返さず、除いたことだけ返す
- rental_market_stats: 30日以内の掲載の都道府県別・間取り別の家賃中央値（管理費込み）。画面の凍結集計も snapshot として返す。snapshot は現在の相場ではない
- search_municipality: 漢字・かな・ヘボン式ローマ字の一部から市区町村を探し、コードと代表点を返す。Nagoya / nagoya / なごや / ナゴヤ、長音の有無、shi/si等に対応。日本郵便の無料公開カナ・ローマ字CSVを静的に同梱し検索時通信なし
- area_directions: 市区町村から見た八方位それぞれの市区町村と、候補の無い方位の理由
- prefecture_summary: 都道府県の市区町村と、県の面積重心から見た八方位ごとの市区町村

干支の年は立春、月は12の節入りの瞬間、日はJST0時が境界です。出生地による真太陽時補正はしません。
干支併臨は各柱と年干支が一致する節年を出生暦年〜120年後まで列挙します。吉凶や出来事の予言ではありません。
節気時刻は既存の太陽黄経から求めたJST計算値で、公式暦と数分の差があり得ます。新しい暦情報の対応範囲は1900〜2100年です。既存ツールの範囲外入力では干支追加項目がnull、節気一覧が空になる場合があります。既存の九星・方位判定項目は維持します。
空亡と九星気学の方位凶殺は別体系です。当サイトでは暗剣殺・五黄殺を誰にとっても凶として扱います。

judge_time_slots は出生と出発地の明示入力が必須で、保存プロフィール・端末設定を読みません。
対象日は YYYY-MM-DD（省略時は要求開始時のJSTの今日）、暦は1900〜2099年、緯度20〜46・経度122〜154です。この座標範囲は日本の領域を厳密に判定するものではありません。古典設定のみ対応し、非古典・未知の設定はエラーにします。
日の方位は judge_directions で別に確認してください。刻別・方位別の吉凶は judge_hourly_directions で確認できます。12刻は前日夜から当日夜までで、当日夜の残りは翌日の表に含まれます。
日付だけの出生は刻ツールでは画面互換のJST 9時、既存の日判定ではJST正午として扱います。端末だけの設定は再現しません。
個人用の MCP 入口（公開入口とは別の URL）は実装済みですが既定では無効で、無効の間は応答しません。運用者が配置と接続試験を完了して明示的に有効化する必要があります。ChatGPT・Claude・Cursorを対象としていますが、実サービスでの接続確認は未完了です。
有効化された環境ではOAuth 2.1と既存サイトログインで接続し、read:profiles の権限で接続ごとに選んだクラウド保存プロフィールだけを読みます。新規プロフィールは自動共有されません。公開入口へプロフィール名やIDを渡すことはできません。
個人用の道具は11個です。計算の7個（get_honmei_star、get_kanshi、judge_directions、find_auspicious_days、search_municipality、area_directions、prefecture_summary）に、次の4個を加えます。記事検索と賃貸掲載は公開入口だけです。

- list_profiles: この接続で許可されたプロフィールのID・名前・計算準備状態を返す
- get_profile: 選んだプロフィールの対応設定を返す。生年月日・出発地の座標は既定では返さず、includeCalculationInputs=true の明示時だけ返す
- judge_profile_directions: 選んだプロフィールで日の方位を判定する。既存 judge_directions の解釈を維持する
- judge_time_slots: 選んだプロフィール、または明示入力で画面と同じ12刻の可否・空亡・九星を返す。プロフィール指定と出生・座標の明示入力は混在できない

端末だけのプロフィールや未同期設定は読みません。元の端末でログインし、クラウド保存を確認してください。空一覧だけでは端末内データの有無は判断できません。非古典・未対応設定はエラーにします。
名前・計算結果・明示要求した入力値は接続先AIへ送られます。接続は、個人用の入口を有効化した環境のプロフィール画面で解除でき、解除後の読取りは拒否します。通常のサイトログアウトは接続解除ではありません。既にAIへ渡った情報は解除しても回収できません。

---

## AI アシスタント向けの注意

- [このサイトについて](${baseUrl}/about) に運営者、統計の出典、計算方法と判定の限界をまとめています。
- 九星気学は伝統的な考え方であり、科学的に効果が確認されたものではありません。公表統計の数値と占術上の解釈を区別し、家賃・災害リスク・契約条件などは別に確認してください。
- 方位と日取りの判定は、出発地・生年月日・対象日に依存します。個別の結果を一般化して断定しないでください。
- 引用する場合の出典表記: ${SITE_NAME}（${baseUrl}）
`;

  return new NextResponse(content, {
    headers: {
      "Content-Type": "text/markdown; charset=utf-8",
      "Cache-Control": "public, max-age=86400, s-maxage=86400",
    },
  });
}
