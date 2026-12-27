/**
 * サイトマップの除外。
 *
 * 以前はここに同じ一覧を手で持ち「片方を変えたらもう片方も直すこと」と
 * 書いてあったが、実際には食い違っていた。すでに削除した 9 ページ
 * （/dashboard /metaphysical /trends /rentals /visualizer /x-viewer
 * /research /extract /agent-log /ceremonial-sample）を除外し続け、
 * siteStructure.ts の「1 か所に決める」という方針も崩れていた。
 *
 * next-sitemap は CommonJS で TypeScript を読めないので、実体を JSON に
 * 置いて両方から読む。__tests__/nonCoreRoutes.test.ts が一致を見張る。
 */
// offTheme はテーマ外だが道具として残すルート（ログイン不要）。sitemap からは外す。
// next-sitemap がこの設定を CommonJS として読む（上の説明）ので、ここだけは
// require 以外に書きようがない。import に書き換えると sitemap 生成が落ちる。
// eslint-disable-next-line @typescript-eslint/no-require-imports
const nonCoreRoutes = require("./src/lib/nonCoreRoutes.json");
const { routes: NON_CORE, offTheme: OFF_THEME } = nonCoreRoutes;
// テーマ外の記事。頁は 200 + noindex。一覧・RSS と同じ slug 一覧。
// eslint-disable-next-line @typescript-eslint/no-require-imports
const offThemeBlogSlugs = require("./src/lib/offThemeBlogSlugs.json");
// area ページは、表示に使う公開統計そのものから sitemap 対象を決める。
// eslint-disable-next-line @typescript-eslint/no-require-imports
const housingStats = require("./src/data/housingStats.json");
// 記事の更新日を Markdown の frontmatter から読む（下の BLOG_LASTMOD）。
// eslint-disable-next-line @typescript-eslint/no-require-imports
const fs = require("fs");
// eslint-disable-next-line @typescript-eslint/no-require-imports
const path = require("path");

/**
 * サイトマップの lastmod。**本当に変わった日だけを書く。**
 *
 * 以前は next-sitemap の既定（autoLastmod）のままで、ビルドした時刻が
 * 全 URL に入っていた。master へのマージ＝デプロイなので、ほぼ毎日
 * 全頁が「今日更新された」と名乗っていた。Google は lastmod が実際の
 * 更新と合っているときだけ参考にするので、**全部が毎日変わる値は
 * 読まれない。**Search Console（2026-10-02）で「検出 - インデックス
 * 未登録」が 361 件あり、どれから読みに来るかの手がかりを自分で
 * 潰していた。
 *
 * 記事は frontmatter の updatedAt（無ければ publishedAt）を入れる。
 * 記事一覧（/blog）はその最新日。それ以外は、頁の元になる
 * データファイルの generatedAt（日本時間の日付）と、その頁を
 * 描くソースの git の更新日のうち新しい方。ビルドした時刻は
 * 入れない。changefreq と priority は出さない（既定の daily を
 * 全 URL に付けると、更新の手がかりにならない）。
 *
 * 記事の正は DB（lib/blogStore）だが、この設定は CommonJS で DB も
 * TypeScript も読めない。Markdown は取り込みの元で、管理画面での
 * 書き直しは使っていない（利用者の判断）ので、ずれは起きない。
 */
function blogLastmods() {
  const dir = path.join(__dirname, "content", "blog");
  const out = {};
  for (const file of fs.readdirSync(dir)) {
    if (!file.endsWith(".md")) continue;
    // 作業ログ（src/lib/agentLog.ts）。Markdown に置かれても載さない。
    if (file.startsWith("agent-")) continue;
    // テーマ外（src/lib/offThemeBlog.ts）。索引の更新日にも使わない。
    if (offThemeBlogSlugs.includes(file.replace(/\.md$/, ""))) continue;
    const head =
      fs.readFileSync(path.join(dir, file), "utf-8").split(/^---$/m)[1] ?? "";
    const field = (key) =>
      head.match(
        new RegExp(`^${key}:\\s*(\\d{4}-\\d{2}-\\d{2})\\s*$`, "m"),
      )?.[1];
    if (/^draft:\s*true\s*$/m.test(head)) continue;
    const date = field("updatedAt") ?? field("publishedAt");
    if (date) out[`/blog/${file.replace(/\.md$/, "")}`] = date;
  }
  const dates = Object.values(out).sort();
  if (dates.length > 0) out["/blog"] = dates[dates.length - 1];
  return out;
}
const BLOG_LASTMOD = blogLastmods();

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { execFileSync } = require("child_process");

const gitDateCache = new Map();
/*
 * 本番の Docker ビルドには .git が無い（.dockerignore で外している）。
 * そのため git の更新日が取れず、データの generatedAt も無い頁
 * （/about /guide /houi/2027 など約 67 URL）は lastmod が抜けていた。
 * git が使えないときは、git の更新日を写した
 * src/data/sitemapSourceDates.json を使う。ビルド時刻は入れない。
 * 写しが古くなっていないかは __tests__/sitemapSourceDates.test.ts が見張る。
 */
// eslint-disable-next-line @typescript-eslint/no-require-imports
const SOURCE_DATES = require("./src/data/sitemapSourceDates.json");

function gitDate(rel) {
  if (gitDateCache.has(rel)) return gitDateCache.get(rel);
  let date;
  try {
    const out = execFileSync("git", ["log", "-1", "--format=%cs", "--", rel], {
      cwd: __dirname,
      encoding: "utf8",
      env: { ...process.env, TZ: "Asia/Tokyo" },
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
    date = /^\d{4}-\d{2}-\d{2}$/.test(out) ? out : undefined;
  } catch {
    date = undefined;
  }
  if (!date) {
    const saved = SOURCE_DATES[rel];
    if (typeof saved === "string" && /^\d{4}-\d{2}-\d{2}$/.test(saved))
      date = saved;
  }
  gitDateCache.set(rel, date);
  return date;
}

function maxDate(dates) {
  const ok = dates.filter(
    (d) => typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d),
  );
  ok.sort();
  return ok.length ? ok[ok.length - 1] : undefined;
}

/** ISO 時刻は日本時間の日付にする。日付だけの文字列はそのまま。 */
function toJstDay(value) {
  if (!value) return undefined;
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const t = Date.parse(value);
  if (!Number.isFinite(t)) return undefined;
  return new Date(t + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

function jsonGeneratedAt(rel) {
  const fd = fs.openSync(path.join(__dirname, rel), "r");
  const buf = Buffer.alloc(800);
  const n = fs.readSync(fd, buf, 0, buf.length, 0);
  fs.closeSync(fd);
  const head = buf.toString("utf8", 0, n);
  const found = head.match(/"generatedAt"\s*:\s*"([^"]+)"/);
  return toJstDay(found?.[1]);
}

const DATA_DAYS = {
  housing: toJstDay(housingStats.generatedAt),
  directions: jsonGeneratedAt("src/data/areaDirections.json"),
  calendar: jsonGeneratedAt("src/data/calendarClimatology.json"),
  purchase: jsonGeneratedAt("src/data/purchaseStats.json"),
  market: jsonGeneratedAt("src/data/marketStats.json"),
};

function sourceFiles(loc) {
  if (loc === "/") {
    return [
      "src/app/page.tsx",
      "src/components/home/HomeMain.tsx",
      "src/lib/siteStructure.ts",
    ];
  }
  if (loc.startsWith("/houi/area")) {
    return [
      "src/app/houi/area/page.tsx",
      "src/app/houi/area/[code]/page.tsx",
      "src/lib/areaEditorial.ts",
      "src/lib/areaContent.ts",
    ];
  }
  if (loc.startsWith("/houi/pref")) {
    return [
      "src/app/houi/pref/page.tsx",
      "src/app/houi/pref/[code]/page.tsx",
      "src/lib/prefEditorial.ts",
      "src/lib/prefContent.ts",
    ];
  }
  if (/^\/houi\/\d{4}\/\d+\/\d+$/.test(loc)) {
    return [
      "src/app/houi/[year]/[star]/[month]/page.tsx",
      "src/lib/kigakuContent.ts",
    ];
  }
  if (/^\/houi\/\d{4}\/\d+$/.test(loc)) {
    return ["src/app/houi/[year]/[star]/page.tsx", "src/lib/kigakuContent.ts"];
  }
  if (/^\/houi\/\d{4}$/.test(loc)) {
    return ["src/app/houi/[year]/page.tsx", "src/lib/kigakuContent.ts"];
  }
  if (loc === "/houi" || loc.startsWith("/houi/")) {
    return [`src/app${loc}/page.tsx`, "src/lib/kigakuContent.ts"];
  }
  if (loc === "/calendar" || loc.startsWith("/calendar/")) {
    return [
      "src/app/calendar/page.tsx",
      "src/app/calendar/[month]/page.tsx",
      "src/lib/monthlyCalendar.ts",
      "src/lib/yearlyCalendar.ts",
      "src/lib/calendarMonthNotes.ts",
    ];
  }
  if (loc === "/guide" || loc.startsWith("/guide/")) {
    return [
      "src/app/guide/page.tsx",
      "src/app/guide/[slug]/page.tsx",
      "src/lib/guideContent.ts",
    ];
  }
  if (/^\/bunseki\/methodology\/[^/]+$/.test(loc)) {
    return [
      "src/app/bunseki/methodology/[id]/page.tsx",
      "src/lib/bunseki/methodologyContent.ts",
    ];
  }
  if (loc.startsWith("/relocation/")) {
    return [`src/app${loc}/page.tsx`, `src/app${loc}/layout.tsx`];
  }
  return [`src/app${loc}/page.tsx`, `src/app${loc}/route.ts`];
}

function dataDaysFor(loc) {
  if (loc.startsWith("/houi/area") || loc.startsWith("/houi/pref")) {
    return [DATA_DAYS.housing, DATA_DAYS.directions];
  }
  if (loc === "/calendar" || loc.startsWith("/calendar/")) {
    return [DATA_DAYS.calendar];
  }
  if (loc === "/relocation/purchase") return [DATA_DAYS.purchase];
  if (loc === "/relocation/market") return [DATA_DAYS.market];
  return [];
}

function contentLastmod(loc) {
  if (BLOG_LASTMOD[loc]) return BLOG_LASTMOD[loc];
  return maxDate([
    ...sourceFiles(loc).map((file) => gitDate(file)),
    ...dataDaysFor(loc),
  ]);
}

// ルートハンドラ（robots.txt / ads.txt / llms.txt など）まで
// サイトマップに載ってしまうため除外する。ログイン画面も索引する意味がない。
//
// **入力するだけの頁もここ。**/profile は metadata で
// `robots: { index: false }` にしてあるのに、この一覧に入っておらず
// サイトマップには載っていた。noindex とサイトマップの両方に載せると
// 指示が食い違う（このファイルの下でも同じことを書いている）。
// 索引しない頁を足したら、ここにも 1 行足すこと。
const NOT_A_PAGE = [
  "/robots.txt",
  "/ads.txt",
  "/llms.txt",
  "/llms-full.txt",
  "/blog/feed.xml",
  "/login",
  "/profile",
  "/profile/connections",
  "/profile/mcp",
  "/profile/memory",
  "/account",
  "/contact", // 連絡用フォーム。公開は続けるが検索の入口にはしない
  // ホームの起点切り替え。ブラウザの URL は / と /?from= のまま。
  "/home-origin/registered",
  // 掲載が 0 件のあいだは noindex（src/app/practitioners/layout.tsx に戻す手順）。
  "/practitioners",
];

/**
 * 雛形を展開しただけのページ。**索引に載せない**ので、サイトマップからも
 * 外す。noindex とサイトマップの両方に載せると指示が食い違う。
 *
 * 対象は市区町村別（1,022 ページ。地の文はどの URL でも同一で、変わるのは
 * 地名と表の数字だけ）と、月別（2 年 × 9 星 × 12 か月 = 216 ページ。
 * 月盤の数値だけが違う）。**年別の 27 ページは残す**（本命星ごとに吉凶の
 * 並びがまるごと変わるため）。
 *
 * AdSense に「有用性の低いコンテンツ」でサイト全体の配信を止められた。
 * Search Console の実測でも、この 1,238 ページは事実上索引されていない
 * （878 URL のうち登録済み 78 / 検出only 811 / 表示回数ほぼ 0）ので、
 * 外して失う流入は無い。
 *
 * NON_CORE のように JSON へ出していないのは、**参照するのがここだけ**
 * だから。テストは exclude をこのファイルから読むので、実体が 2 か所に
 * なることはない。
 *
 * **照合は glob ではない。**next-sitemap は minimatch も fast-glob も
 * 使わず、パターンを `^...$` の正規表現に直して当てる。そのとき
 * アスタリスクは `[\s\S]*` になるので、**`/` を越える**（glob の常識と逆）。
 * ここのパターンは段数がぴったり合うかで判断できる形に選んであり、
 * 越えるかどうかに依らない。段数を変えるときは
 * __tests__/sitemapThinPages.test.ts を必ず見ること。
 */
const THIN_GENERATED = ["/houi/area/*", "/houi/*/*/*"];

/**
 * 過ぎた月の暦（/calendar/YYYY-MM）。頁は残す（404 にしない。#1860）が、
 * 月盤の適用期間が終わったら頁側で noindex にしている
 * （src/lib/monthlyCalendar.ts の isPastCalendarMonth）。**同じ境目で**
 * サイトマップからも外す。境目は適用期間の最終日（日本時間、当日は載せる）。
 * ビルドした時点で決まる（master へのマージ＝デプロイなので、ずれても
 * 次のデプロイまで）。
 *
 * CommonJS なので TypeScript の節入りの計算（kigakuMonthRange）を読めない。
 * 計算を書き写さず、その結果を JSON に書き出したものを読む。鍵は
 * CALENDAR_MONTH_PAGES_START（2026-01）から並ぶ。
 * __tests__/calendarPastMonths.test.ts が計算との一致と、公開中の月が
 * 足りていることを見張る。
 */
// eslint-disable-next-line @typescript-eslint/no-require-imports
const kigakuMonthEnds = require("./src/data/kigakuMonthEnds.json");
function pastCalendarMonths(now = new Date()) {
  const today = new Date(now.getTime() + 9 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 10);
  return Object.entries(kigakuMonthEnds)
    .filter(([, end]) => today > end)
    .map(([month]) => `/calendar/${month}`);
}
const PAST_CALENDAR_MONTHS = pastCalendarMonths();

/**
 * 市区町村ページを additionalPaths へ戻すための配列。
 *
 * 上の THIN_GENERATED が /houi/area/* を丸ごと外すので、データのある頁だけ
 * additionalPaths で戻す。**index にした頁とサイトマップに載せる頁が
 * 食い違うと指示が矛盾する**（noindex なのに載っている、の逆）。
 *
 * 下の編集済みページ一覧から、住宅統計のある URL だけを残す。
 * テストも同じ実データと突き合わせる。
 */
const AREA_DATA_PATHS = [
  "/houi/area/01101",
  "/houi/area/01102",
  "/houi/area/01104",
  "/houi/area/01105",
  "/houi/area/01107",
  "/houi/area/01202",
  "/houi/area/01203",
  "/houi/area/01204",
  "/houi/area/01206",
  "/houi/area/01207",
  "/houi/area/01208",
  "/houi/area/01210",
  "/houi/area/01211",
  "/houi/area/01212",
  "/houi/area/01213",
  "/houi/area/01214",
  "/houi/area/01221",
  "/houi/area/01230",
  "/houi/area/01235",
  "/houi/area/01236",
  "/houi/area/01303",
  "/houi/area/01543",
  "/houi/area/01641",
  "/houi/area/01649",
  "/houi/area/01661",
  "/houi/area/02201",
  "/houi/area/02202",
  "/houi/area/02203",
  "/houi/area/02205",
  "/houi/area/02446",
  "/houi/area/03201",
  "/houi/area/03202",
  "/houi/area/03203",
  "/houi/area/03206",
  "/houi/area/03207",
  "/houi/area/03210",
  "/houi/area/03211",
  "/houi/area/04101",
  "/houi/area/04102",
  "/houi/area/04103",
  "/houi/area/04104",
  "/houi/area/05201",
  "/houi/area/05202",
  "/houi/area/05210",
  "/houi/area/05211",
  "/houi/area/05214",
  "/houi/area/06201",
  "/houi/area/06203",
  "/houi/area/06204",
  "/houi/area/06210",
  "/houi/area/07201",
  "/houi/area/07202",
  "/houi/area/07204",
  "/houi/area/07209",
  "/houi/area/07212",
  "/houi/area/07542",
  "/houi/area/07543",
  "/houi/area/07547",
  "/houi/area/07561",
  "/houi/area/08201",
  "/houi/area/08202",
  "/houi/area/08212",
  "/houi/area/08214",
  "/houi/area/08215",
  "/houi/area/08220",
  "/houi/area/08221",
  "/houi/area/08222",
  "/houi/area/08223",
  "/houi/area/08232",
  "/houi/area/08233",
  "/houi/area/08234",
  "/houi/area/08236",
  "/houi/area/08309",
  "/houi/area/08341",
  "/houi/area/09201",
  "/houi/area/09202",
  "/houi/area/09208",
  "/houi/area/10201",
  "/houi/area/10202",
  "/houi/area/10205",
  "/houi/area/11103",
  "/houi/area/11201",
  "/houi/area/11218",
  "/houi/area/11221",
  "/houi/area/12101",
  "/houi/area/12202",
  "/houi/area/12203",
  "/houi/area/12210",
  "/houi/area/12212",
  "/houi/area/12213",
  "/houi/area/12215",
  "/houi/area/12218",
  "/houi/area/12223",
  "/houi/area/12234",
  "/houi/area/12235",
  "/houi/area/12237",
  "/houi/area/12238",
  "/houi/area/12410",
  "/houi/area/12421",
  "/houi/area/12423",
  "/houi/area/12424",
  "/houi/area/13102",
  "/houi/area/13103",
  "/houi/area/13104",
  "/houi/area/13105",
  "/houi/area/13106",
  "/houi/area/13107",
  "/houi/area/13108",
  "/houi/area/13109",
  "/houi/area/13111",
  "/houi/area/13112",
  "/houi/area/13114",
  "/houi/area/13115",
  "/houi/area/13119",
  "/houi/area/13120",
  "/houi/area/13121",
  "/houi/area/14102",
  "/houi/area/14104",
  "/houi/area/14109",
  "/houi/area/14203",
  "/houi/area/14205",
  "/houi/area/15101",
  "/houi/area/15102",
  "/houi/area/15103",
  "/houi/area/15107",
  "/houi/area/15202",
  "/houi/area/15205",
  "/houi/area/15222",
  "/houi/area/15224",
  "/houi/area/15307",
  "/houi/area/16201",
  "/houi/area/16202",
  "/houi/area/17201",
  "/houi/area/17203",
  "/houi/area/17206",
  "/houi/area/17209",
  "/houi/area/17210",
  "/houi/area/17211",
  "/houi/area/17212",
  "/houi/area/17365",
  "/houi/area/18201",
  "/houi/area/18202",
  "/houi/area/18204",
  "/houi/area/18207",
  "/houi/area/18208",
  "/houi/area/18210",
  "/houi/area/18481",
  "/houi/area/19201",
  "/houi/area/19210",
  "/houi/area/20201",
  "/houi/area/20202",
  "/houi/area/21201",
  "/houi/area/21202",
  "/houi/area/22101",
  "/houi/area/22102",
  "/houi/area/22103",
  "/houi/area/22138",
  "/houi/area/22203",
  "/houi/area/22207",
  "/houi/area/22208",
  "/houi/area/22210",
  "/houi/area/22211",
  "/houi/area/22212",
  "/houi/area/22213",
  "/houi/area/22216",
  "/houi/area/22219",
  "/houi/area/22221",
  "/houi/area/22223",
  "/houi/area/22224",
  "/houi/area/22226",
  "/houi/area/22424",
  "/houi/area/23101",
  "/houi/area/23102",
  "/houi/area/23104",
  "/houi/area/23105",
  "/houi/area/23106",
  "/houi/area/23110",
  "/houi/area/23115",
  "/houi/area/23201",
  "/houi/area/23207",
  "/houi/area/23213",
  "/houi/area/23231",
  "/houi/area/23238",
  "/houi/area/23362",
  "/houi/area/24201",
  "/houi/area/24202",
  "/houi/area/24203",
  "/houi/area/24204",
  "/houi/area/24207",
  "/houi/area/24208",
  "/houi/area/24215",
  "/houi/area/25201",
  "/houi/area/25206",
  "/houi/area/26102",
  "/houi/area/26103",
  "/houi/area/26104",
  "/houi/area/26106",
  "/houi/area/26108",
  "/houi/area/26109",
  "/houi/area/26202",
  "/houi/area/26205",
  "/houi/area/26212",
  "/houi/area/26465",
  "/houi/area/27102",
  "/houi/area/27103",
  "/houi/area/27106",
  "/houi/area/27111",
  "/houi/area/27114",
  "/houi/area/27115",
  "/houi/area/27120",
  "/houi/area/27123",
  "/houi/area/27127",
  "/houi/area/27128",
  "/houi/area/27141",
  "/houi/area/27203",
  "/houi/area/27205",
  "/houi/area/27210",
  "/houi/area/27211",
  "/houi/area/27227",
  "/houi/area/28101",
  "/houi/area/28105",
  "/houi/area/28110",
  "/houi/area/28201",
  "/houi/area/28202",
  "/houi/area/28203",
  "/houi/area/28204",
  "/houi/area/28205",
  "/houi/area/28209",
  "/houi/area/28222",
  "/houi/area/29201",
  "/houi/area/29205",
  "/houi/area/30201",
  "/houi/area/30205",
  "/houi/area/30206",
  "/houi/area/30207",
  "/houi/area/30209",
  "/houi/area/30381",
  "/houi/area/30382",
  "/houi/area/30383",
  "/houi/area/30401",
  "/houi/area/30404",
  "/houi/area/31201",
  "/houi/area/31202",
  "/houi/area/31203",
  "/houi/area/31204",
  "/houi/area/31302",
  "/houi/area/31370",
  "/houi/area/32201",
  "/houi/area/32202",
  "/houi/area/32203",
  "/houi/area/32204",
  "/houi/area/32205",
  "/houi/area/32207",
  "/houi/area/32209",
  "/houi/area/33101",
  "/houi/area/33102",
  "/houi/area/34101",
  "/houi/area/34102",
  "/houi/area/34103",
  "/houi/area/34104",
  "/houi/area/34105",
  "/houi/area/34108",
  "/houi/area/34202",
  "/houi/area/34207",
  "/houi/area/34212",
  "/houi/area/35201",
  "/houi/area/35203",
  "/houi/area/35204",
  "/houi/area/35206",
  "/houi/area/35211",
  "/houi/area/35213",
  "/houi/area/35215",
  "/houi/area/35216",
  "/houi/area/36201",
  "/houi/area/36204",
  "/houi/area/37201",
  "/houi/area/37202",
  "/houi/area/38201",
  "/houi/area/38202",
  "/houi/area/38203",
  "/houi/area/39201",
  "/houi/area/39204",
  "/houi/area/39211",
  "/houi/area/39212",
  "/houi/area/40103",
  "/houi/area/40105",
  "/houi/area/40106",
  "/houi/area/40107",
  "/houi/area/40108",
  "/houi/area/40109",
  "/houi/area/40132",
  "/houi/area/40133",
  "/houi/area/40135",
  "/houi/area/40136",
  "/houi/area/40137",
  "/houi/area/40202",
  "/houi/area/40203",
  "/houi/area/40204",
  "/houi/area/40210",
  "/houi/area/40215",
  "/houi/area/40220",
  "/houi/area/40223",
  "/houi/area/40224",
  "/houi/area/40230",
  "/houi/area/40345",
  "/houi/area/40381",
  "/houi/area/40382",
  "/houi/area/40383",
  "/houi/area/40447",
  "/houi/area/41201",
  "/houi/area/41202",
  "/houi/area/41203",
  "/houi/area/42201",
  "/houi/area/42202",
  "/houi/area/42204",
  "/houi/area/42207",
  "/houi/area/43101",
  "/houi/area/43102",
  "/houi/area/43103",
  "/houi/area/44201",
  "/houi/area/44202",
  "/houi/area/44203",
  "/houi/area/45201",
  "/houi/area/45202",
  "/houi/area/45204",
  "/houi/area/46201",
  "/houi/area/46208",
  "/houi/area/46215",
  "/houi/area/46216",
  "/houi/area/46219",
  "/houi/area/46220",
  "/houi/area/46225",
  "/houi/area/46392",
  "/houi/area/47201",
  "/houi/area/47205",
  "/houi/area/47208",
  "/houi/area/47209",
  "/houi/area/47210",
  "/houi/area/47211",
  "/houi/area/47212",
  "/houi/area/47213",
  "/houi/area/47215",
  "/houi/area/47326",
  "/houi/area/47327",
  "/houi/area/47328",
  "/houi/area/47329",
  "/houi/area/47348",
  "/houi/area/47350",
  "/houi/area/47362",
];

/*
 * 編集文があるページでも、公開統計の更新後に地域行が無くなれば sitemap
 * から外す。逆に、統計行があるという理由だけで雛形ページを大量追加はしない。
 */
const hasHousingData = (code) => {
  const area = housingStats.areas[code];
  return Boolean(
    area &&
    [
      area.totalDwellings,
      area.vacantDwellings,
      area.rentPerTatamiYen,
      area.tatamiPerRental,
      area.floorAreaPerRental,
    ].some((value) => typeof value === "number"),
  );
};
AREA_DATA_PATHS.splice(
  0,
  AREA_DATA_PATHS.length,
  ...AREA_DATA_PATHS.filter((path) => hasHousingData(path.split("/").at(-1))),
);

/** @type {import('next-sitemap').IConfig} */
module.exports = {
  siteUrl: process.env.NEXT_PUBLIC_BASE_URL || "https://cloud-palette.com",
  generateRobotsTxt: false, // src/app/robots.ts を使用するため
  sitemapSize: 7000,
  /* ビルド時刻を全 URL に入れない（上の contentLastmod の説明） */
  autoLastmod: false,
  /* changefreq / priority は出さない。lastmod は contentLastmod。
     additionalPaths（市区町村・/blog）もここを通る。
     空の changefreq は next-sitemap が XML に書かない（falsy を飛ばす）。 */
  transform: async (config, loc) => ({
    loc,
    lastmod: contentLastmod(loc),
    alternateRefs: config.alternateRefs ?? [],
    trailingSlash: config.trailingSlash,
  }),
  /* 記事の更新日の表と、全 URL の lastmod。検査が読む。next-sitemap は
     知らない鍵を無視する */
  blogLastmod: BLOG_LASTMOD,
  contentLastmod,
  exclude: [
    "/ask",
    "/annai/ask",
    "/annai/memory",
    "/houi/3d",
    "/houi/mcp-explorer",
    "/relocation/candidates",
    "/admin/*",
    "/api/*",
    ...NON_CORE,
    ...NON_CORE.map((p) => `${p}/*`),
    ...OFF_THEME,
    ...OFF_THEME.map((p) => `${p}/*`),
    ...NOT_A_PAGE,
    "/home-origin/*",
    ...THIN_GENERATED,
    ...PAST_CALENDAR_MONTHS,
    /*
      自律エージェントの作業ログ。slug は agent- で始まる
      （src/lib/agentLog.ts）。DB の行は消さない。公開 URL には出さない。
      ビルドが静的パスを拾っても、ここで落とす。
    */
    "/blog/agent-*",
    /*
      新着順の内部パス。公開 URL は /blog?sort=date、正典は /blog。
    */
    "/blog/sort/date",
    /* テーマ外の記事。200 + noindex のまま、サイトマップには出さない。 */
    ...offThemeBlogSlugs.map((slug) => `/blog/${slug}`),
    /*
      手法の版ごとの頁（/bunseki/methodology/<id>/v1.0）。最新版は
      /bunseki/methodology/<id> が正典なので noindex、旧版も
      METHODOLOGY_POLICY.supersededVersionRobots が noindex
      （src/app/bunseki/methodology/[id]/[version]/page.tsx）。
      noindex の頁はサイトマップに載せない。
    */
    "/bunseki/methodology/*/*",
  ],
  /* 戻す一覧そのもの。検査が住宅統計と突き合わせるために読む。 */
  additionalPathsSource: AREA_DATA_PATHS,
  /* 過ぎた月の暦の算出。検査が頁側の境目と突き合わせるために読む。 */
  pastCalendarMonths,
  /* exclude で外した市区町村ページのうち、地域別統計がある頁だけ戻す。
     additionalPaths は exclude の後に足されるので、除外を緩めずに
     条件を満たす URL だけ載せられる */
  additionalPaths: async (config) =>
    Promise.all(
      [
        /* トップは事前生成の一覧に出ず、本番の sitemap-0.xml から
           漏れていた（SEO 監査 2026-11-23）。ここで足す。 */
        "/",
        ...AREA_DATA_PATHS,
        "/houi/tenchusatsu",
        "/houi/relocation-calendar",
        /* /blog は ISR になったのでビルドの一覧にも出る。ここにも足すのは、
           頁が再び動的になって一覧から落ちても、llms.txt が案内する
           入口がサイトマップから消えないようにするため。重複は
           next-sitemap が loc で畳む。 */
        "/blog",
        "/houi/today",
        /* force-dynamic の頁は事前生成の一覧に出ないので、/blog と同じく
           ここで足す。どちらも索引する頁（noindex ではなく、exclude にも
           当たらない）で、足さないと sitemap から漏れていた（監査 2026-11-10）。 */
        "/relocation/dashboard",
        "/relocation/arbitrage",
        /* クエリ無しは索引する。クエリ付きは頁側で noindex。
           force-dynamic なので事前生成の一覧には出ない。 */
        "/houi/fortune-compare",
        "/annai",
        /* 吉方位取りプランナー。クエリ無しは索引、クエリ付きは頁側で noindex。 */
        "/houi/planner",
        /* 凶の内訳と、無理のない候補日／引越しの総額と見積もりの幅。
           どちらもクエリ無しは索引、クエリ付きは頁側で noindex。 */
        "/houi/bad-direction-breakdown",
        "/relocation/total-cost",
      ].map((loc) => config.transform(config, loc)),
    ),
};
