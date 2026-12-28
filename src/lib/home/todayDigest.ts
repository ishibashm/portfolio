/**
 * ホームの「今日の判断材料」— /bunseki の指標を、今日の行動選びに要る分だけ
 * 要約する。
 *
 * - 取得は /bunseki と**同じ関数・同じキャッシュの鍵**を使う（marketSources の
 *   `cached`。成功は最大 24 時間、失敗は 2 分）。ホームのために新しい
 *   外部 API は増やしていない
 * - 組み立てた結果（判断ライン・温度計）も県×日ごとに覚えておく。ホームは
 *   いちばん読まれる頁なので、同じ計算を 1 回の表示ごとに回さない
 * - 暦（占い）と、経済・生活の指標は**合算しない**。別の列として返す
 * - 地価（県ごとに zip を読む）と、相関・イベント比較・STL・チャートの
 *   読み方は載せない。今日の行動を選ぶ材料ではなく、計算も重いため
 *   （/bunseki に残す）
 */
import { unstable_cache } from "next/cache";
import { cotRowsToPctPoints, cpAnxWSeries } from "@/lib/bunseki/cpAnxW";
import {
  fetchCabinetWatcher,
  watcherForRegion,
  type CabinetWatcherData,
} from "@/lib/bunseki/cabinetWatcher";
import {
  fetchCpiItems,
  pickCpiCarPoints,
  type CpiItemsData,
} from "@/lib/bunseki/cpiItems";
import {
  buildDecisionLines,
  sanitizeDecisionShort,
  type DecisionLine,
} from "@/lib/bunseki/decisionLines";
import {
  fetchCot,
  fetchJp10yHistory,
  fetchUs10yHistory,
  fetchUsdJpyHistory,
} from "@/lib/bunseki/marketSources";
import type {
  CotCode,
  CotRow,
  FetchResult,
  Obs,
} from "@/lib/bunseki/marketTypes";
import {
  fetchMlitHousing,
  housingForPref,
  type MlitHousingData,
} from "@/lib/bunseki/mlitHousing";
import {
  DEFAULT_PREF_CODE,
  HOUSING_SCOPE_OF_PREF,
  isValidPrefCode,
  prefCodeFromLatLon,
  resolveRegion,
  watcherRegionOfPref,
} from "@/lib/bunseki/region";
import { buildThermometer, type ThermoWord } from "@/lib/bunseki/thermo";
import { buildTodayCalendarSummary } from "@/lib/bunseki/todayCalendar";
import {
  fetchDailyWeather,
  type WeatherDay,
} from "@/lib/bunseki/weatherHistory";
import type { Origin } from "@/lib/todayWeather/origin";
import { msUntilNextJapanDay, todayInJapan } from "@/utils/japanDate";

/** 取得の元。/bunseki と同じ関数が返す形のまま受け取る。 */
export interface HomeDigestSources {
  readonly usdjpy: FetchResult<readonly Obs[]>;
  readonly us10y: FetchResult<readonly Obs[]>;
  readonly jp10y: FetchResult<readonly Obs[]>;
  readonly cot: FetchResult<Record<CotCode, CotRow[]>>;
  readonly mlitHousing: FetchResult<MlitHousingData>;
  readonly cabinetWatcher: FetchResult<CabinetWatcherData>;
  readonly cpiItems: FetchResult<CpiItemsData>;
  /** ホームの気温折れ線。古いテスト入力では省略できる。 */
  readonly weather?: FetchResult<{
    readonly days: readonly WeatherDay[];
    readonly missingMonths: readonly string[];
  }>;
}

export interface HomeDigestLink {
  readonly href: string;
  readonly label: string;
}

export interface HomeDigestLine {
  readonly id: string;
  readonly label: string;
  readonly text: string;
  /** /bunseki の該当する詳細 */
  readonly detailHref: string;
  /** その先で行動に移す道具（あれば） */
  readonly next?: HomeDigestLink;
}

export interface HomeDigestMarket {
  readonly id: "usdjpy" | "jp10y" | "us10y";
  readonly label: string;
  readonly valueText: string;
  readonly changeText: string | null;
  readonly direction: "up" | "down" | "flat" | null;
  readonly date: string;
}

export type HomeDigestRange = "1m" | "3m" | "1y";

export interface HomeDigestIndicator {
  readonly id:
    | "temperature"
    | "usdjpy"
    | "jp10y"
    | "us10y"
    | "cot-jpy"
    | "watcher"
    | "cpi"
    | "housing";
  readonly label: string;
  readonly subLabel?: string;
  readonly valueText: string;
  readonly observedAt: string | null;
  readonly frequency: "daily" | "weekly" | "monthly";
  readonly points: readonly { readonly date: string; readonly value: number }[];
  readonly reason: string;
  readonly detailHref: string;
  readonly missing: boolean;
}

export interface HomeDigestKoyomi {
  readonly rokuyo: string;
  readonly luckyLabels: readonly string[];
  readonly upcoming: readonly string[];
}

export interface HomeDigest {
  readonly todayJst: string;
  readonly prefCode: number;
  readonly prefName: string;
  /** 暦（伝統的な見方）の列 */
  readonly koyomi: HomeDigestKoyomi | null;
  readonly koyomiLines: readonly HomeDigestLine[];
  /** 経済・生活（公的統計・市場の実測）の列 */
  readonly thermometer: {
    readonly word: ThermoWord;
    readonly percentile: number;
    readonly month: string;
  } | null;
  readonly markets: readonly HomeDigestMarket[];
  /** PC 4行×2列／スマホ1列で使う、1年分までの軽量系列。 */
  readonly indicators: readonly HomeDigestIndicator[];
  readonly lifeLines: readonly HomeDigestLine[];
  /** 取得できなかった項目（推測で埋めない） */
  readonly failed: readonly string[];
  readonly bunsekiHref: string;
}

/** ホームでは地価を取りに行かない（県ごとに zip を読む）。 */
const LAND_PRICE_SKIPPED = {
  ok: false as const,
  reason: "ホームでは取得しません",
};

/** 判断ラインのうち、行動に移す道具が決まっているもの。 */
const NEXT_STEP: Readonly<Record<string, HomeDigestLink>> = {
  move: { href: "/calendar", label: "日取りを選ぶ" },
  loan: { href: "/bunseki#life-calculators", label: "暮らしの試算を見る" },
};

/** 地価・不動産はホームに載せない（年 1 回の統計で、今日の行動の材料ではない）。 */
function isEstate(id: string): boolean {
  return id === "estate" || id.startsWith("estate-");
}

const MARKET_META: readonly {
  id: HomeDigestMarket["id"];
  label: string;
  unit: string;
  digits: number;
}[] = [
  { id: "usdjpy", label: "ドル円", unit: "円", digits: 2 },
  { id: "jp10y", label: "日本10年債", unit: "%", digits: 3 },
  { id: "us10y", label: "米国10年債", unit: "%", digits: 2 },
];

function lastTwo(points: readonly Obs[]): [Obs | null, Obs | null] {
  const n = points.length;
  return [points[n - 1] ?? null, points[n - 2] ?? null];
}

export function summarizeMarket(
  meta: (typeof MARKET_META)[number],
  res: FetchResult<readonly Obs[]>,
): HomeDigestMarket | null {
  if (!res.ok) return null;
  const [last, prev] = lastTwo(res.data);
  if (!last) return null;
  const valueText = `${last.value.toFixed(meta.digits)}${meta.unit}`;
  if (!prev) {
    return {
      ...meta,
      valueText,
      changeText: null,
      direction: null,
      date: last.date,
    };
  }
  const diff = Number((last.value - prev.value).toFixed(meta.digits));
  const direction = diff > 0 ? "up" : diff < 0 ? "down" : "flat";
  const sign = diff > 0 ? "+" : diff < 0 ? "−" : "±";
  return {
    id: meta.id,
    label: meta.label,
    valueText,
    changeText: `前回比${sign}${Math.abs(diff).toFixed(meta.digits)}`,
    direction,
    date: last.date,
  };
}

function formatMonthDay(iso: string): string {
  return `${Number(iso.slice(5, 7))}/${Number(iso.slice(8, 10))}`;
}

function oneYearAgo(today: string): string {
  const date = new Date(`${today}T00:00:00+09:00`);
  date.setDate(date.getDate() - 370);
  return date.toISOString().slice(0, 10);
}

function compactPoints(
  points: readonly Obs[],
  today: string,
): readonly { readonly date: string; readonly value: number }[] {
  return points
    .filter(
      (point) =>
        point.date >= oneYearAgo(today) &&
        point.date <= today &&
        Number.isFinite(point.value),
    )
    .map(({ date, value }) => ({ date, value }));
}

function indicator(input: {
  id: HomeDigestIndicator["id"];
  label: string;
  subLabel?: string;
  points: readonly Obs[];
  today: string;
  frequency: HomeDigestIndicator["frequency"];
  format: (value: number) => string;
  reason?: string;
  href: string;
}): HomeDigestIndicator {
  const points = compactPoints(input.points, input.today);
  const latest = points.at(-1) ?? null;
  return {
    id: input.id,
    label: input.label,
    ...(input.subLabel ? { subLabel: input.subLabel } : {}),
    valueText: latest ? input.format(latest.value) : "取得なし",
    observedAt: latest?.date ?? null,
    frequency: input.frequency,
    points,
    reason: input.reason || "取得できなかったため、推測で補っていません。",
    detailHref: input.href,
    missing: latest === null,
  };
}

export function bunsekiHrefFor(prefCode: number, anchor = ""): string {
  const query = prefCode === DEFAULT_PREF_CODE ? "" : `?pref=${prefCode}`;
  return `/bunseki${query}${anchor}`;
}

function toLine(line: DecisionLine, prefCode: number): HomeDigestLine {
  return {
    id: line.id,
    label: line.cardLabel,
    text: sanitizeDecisionShort(line),
    detailHref: bunsekiHrefFor(prefCode, line.detailAnchor),
    ...(NEXT_STEP[line.id] ? { next: NEXT_STEP[line.id] } : {}),
  };
}

/** 方位の起点（ホームの選択）から、指標を引く県を決める。 */
export function prefCodeForOrigin(origin: Origin | null | undefined): number {
  if (!origin) return DEFAULT_PREF_CODE;
  if (isValidPrefCode(origin.code)) return origin.code;
  try {
    return prefCodeFromLatLon(origin.lat, origin.lon) ?? DEFAULT_PREF_CODE;
  } catch {
    return DEFAULT_PREF_CODE;
  }
}

/** 今日の六曜・選日と、次の暦日（取得に頼らない。暦だけで組む）。 */
export function buildKoyomiSummary(now: Date): HomeDigestKoyomi | null {
  try {
    const cal = buildTodayCalendarSummary(now);
    const upcoming: string[] = [];
    if (cal.nextTensha)
      upcoming.push(
        `天赦日 ${formatMonthDay(cal.nextTensha.date)}（あと${cal.nextTensha.daysUntil}日）`,
      );
    if (cal.nextIchiryu)
      upcoming.push(
        `一粒万倍日 ${formatMonthDay(cal.nextIchiryu.date)}（あと${cal.nextIchiryu.daysUntil}日）`,
      );
    if (cal.nextSolarTerm)
      upcoming.push(
        `${cal.nextSolarTerm.name} ${formatMonthDay(cal.nextSolarTerm.date)}（あと${cal.nextSolarTerm.daysUntil}日）`,
      );
    return {
      rokuyo: cal.rokuyo,
      luckyLabels: cal.luckyLabels,
      upcoming,
    };
  } catch {
    return null;
  }
}

export interface HomeKoyomi {
  readonly todayJst: string;
  readonly koyomi: HomeDigestKoyomi | null;
  readonly koyomiLines: readonly HomeDigestLine[];
}

const NO_SOURCES: HomeDigestSources = {
  usdjpy: { ok: false, reason: "暦だけで組む" },
  us10y: { ok: false, reason: "暦だけで組む" },
  jp10y: { ok: false, reason: "暦だけで組む" },
  cot: { ok: false, reason: "暦だけで組む" },
  mlitHousing: { ok: false, reason: "暦だけで組む" },
  cabinetWatcher: { ok: false, reason: "暦だけで組む" },
  cpiItems: { ok: false, reason: "暦だけで組む" },
};

const koyomiMemo = new Map<string, HomeKoyomi>();

/**
 * 暦の列だけを、外部の取得を待たずに組む（ホームの最初の画面に要る）。
 * 判断ラインの「移動」は暦だけで決まるので、取得なしの入力で同じ文が出る。
 * 日×県で覚える（県は /bunseki へのリンクにだけ効く）。
 */
export function getHomeKoyomi(now: Date, prefCode: number): HomeKoyomi {
  const todayJst = todayInJapan(now);
  const key = `${todayJst}|${prefCode}`;
  const hit = koyomiMemo.get(key);
  if (hit) return hit;
  const digest = buildHomeDigest({ now, prefCode, sources: NO_SOURCES });
  const value: HomeKoyomi = {
    todayJst,
    koyomi: digest.koyomi,
    koyomiLines: digest.koyomiLines,
  };
  if (koyomiMemo.size >= 64) {
    const oldest = koyomiMemo.keys().next();
    if (!oldest.done) koyomiMemo.delete(oldest.value);
  }
  koyomiMemo.set(key, value);
  return value;
}

/** 取得済みの元から要約を組む（取得はしない。テストはここを見る）。 */
export function buildHomeDigest(input: {
  readonly now: Date;
  readonly prefCode: number;
  readonly sources: HomeDigestSources;
}): HomeDigest {
  const { now, sources } = input;
  const todayJst = todayInJapan(now);
  const region = resolveRegion({ registeredPrefCode: input.prefCode });
  const prefCode = region.prefCode;
  const watcherRegion = watcherRegionOfPref(prefCode);

  const cotData = sources.cot.ok ? sources.cot.data : null;
  const cpanxw = cotData ? cpAnxWSeries(cotData, 270) : [];
  const cotJpy = cotData ? cotRowsToPctPoints(cotData["097741"]) : [];
  const cpiCar = pickCpiCarPoints(sources.cpiItems);
  const housingPair = sources.mlitHousing.ok
    ? housingForPref(sources.mlitHousing.data, prefCode)
    : null;
  const housingLabel =
    housingPair?.label ?? HOUSING_SCOPE_OF_PREF[prefCode]?.label ?? "全国";
  const watcherPair = sources.cabinetWatcher.ok
    ? watcherForRegion(sources.cabinetWatcher.data, watcherRegion.key)
    : null;

  const fail = { ok: false as const, reason: "取得できませんでした" };
  const decision = buildDecisionLines({
    todayJst,
    region: {
      prefCode,
      prefName: region.prefName,
      city: region.city,
      watcherRegionKey: watcherRegion.key,
      watcherRegionLabel: watcherRegion.label,
    },
    usdjpy: sources.usdjpy,
    us10y: sources.us10y,
    jp10y: sources.jp10y,
    cpanxw: cpanxw.length > 0 ? { ok: true, data: cpanxw } : fail,
    cotJpy: cotJpy.length > 0 ? { ok: true, data: cotJpy } : fail,
    mlitHousing: sources.mlitHousing,
    landPrice: LAND_PRICE_SKIPPED,
    cabinetWatcher: sources.cabinetWatcher,
    cpiItems: sources.cpiItems,
  });

  const shown = decision.lines.filter((l) => !isEstate(l.id));
  const koyomiLines = shown
    .filter((l) => l.astrology)
    .map((l) => toLine(l, prefCode));
  const lifeLines = shown
    .filter((l) => !l.astrology)
    .map((l) => toLine(l, prefCode));

  const thermo = buildThermometer({
    todayJst,
    usdjpy: sources.usdjpy.ok ? sources.usdjpy.data : undefined,
    us10y: sources.us10y.ok ? sources.us10y.data : undefined,
    jp10y: sources.jp10y.ok ? sources.jp10y.data : undefined,
    cotJpy: cotJpy.length > 0 ? cotJpy : undefined,
    watcher: watcherPair ? watcherPair.current.points : undefined,
    watcherRegionLabel: watcherRegion.label,
    cpiCar: cpiCar.length > 0 ? cpiCar : undefined,
    housing: housingPair ? housingPair.condo.points : undefined,
    housingRegionLabel: housingLabel,
  });

  const markets = MARKET_META.flatMap((meta) => {
    const m = summarizeMarket(meta, sources[meta.id]);
    return m ? [m] : [];
  });

  const lineById = new Map(decision.lines.map((line) => [line.id, line]));
  const reason = (id: string) => {
    const line = lineById.get(id);
    return line ? sanitizeDecisionShort(line) : undefined;
  };
  const weatherPoints: Obs[] = (
    sources.weather?.ok ? sources.weather.data.days : []
  ).flatMap((day) =>
    day.tempMean === null ? [] : [{ date: day.date, value: day.tempMean }],
  );
  const weatherLatest = weatherPoints.at(-1);
  const weatherPrevious = weatherPoints.at(-2);
  const weatherReason =
    weatherLatest && weatherPrevious
      ? `前日より${Math.abs(weatherLatest.value - weatherPrevious.value).toFixed(1)}℃${weatherLatest.value >= weatherPrevious.value ? "高い" : "低い"}`
      : undefined;
  const indicators: HomeDigestIndicator[] = [
    indicator({
      id: "temperature",
      label: "気温",
      subLabel: region.city,
      points: weatherPoints,
      today: todayJst,
      frequency: "daily",
      format: (value) => `${value.toFixed(1)}℃`,
      reason: weatherReason,
      href: bunsekiHrefFor(prefCode, "#timeline"),
    }),
    indicator({
      id: "usdjpy",
      label: "ドル円",
      points: sources.usdjpy.ok ? sources.usdjpy.data : [],
      today: todayJst,
      frequency: "weekly",
      format: (value) => `${value.toFixed(2)}円`,
      reason: reason("asset"),
      href: bunsekiHrefFor(prefCode, "#asset"),
    }),
    indicator({
      id: "jp10y",
      label: "日本10年債",
      points: sources.jp10y.ok ? sources.jp10y.data : [],
      today: todayJst,
      frequency: "daily",
      format: (value) => `${value.toFixed(3)}%`,
      reason: reason("loan"),
      href: bunsekiHrefFor(prefCode, "#loan"),
    }),
    indicator({
      id: "us10y",
      label: "米国10年債",
      points: sources.us10y.ok ? sources.us10y.data : [],
      today: todayJst,
      frequency: "weekly",
      format: (value) => `${value.toFixed(2)}%`,
      reason: reason("asset"),
      href: bunsekiHrefFor(prefCode, "#asset"),
    }),
    indicator({
      id: "cot-jpy",
      label: "投機筋の円",
      subLabel: "CFTC",
      points: cotJpy,
      today: todayJst,
      frequency: "weekly",
      format: (value) => `${value.toFixed(1)}%`,
      reason: reason("asset"),
      href: bunsekiHrefFor(prefCode, "#asset"),
    }),
    indicator({
      id: "watcher",
      label: "景況感",
      subLabel: watcherRegion.label,
      points: watcherPair?.current.points ?? [],
      today: todayJst,
      frequency: "monthly",
      format: (value) => `DI ${value.toFixed(1)}`,
      reason: reason("business"),
      href: bunsekiHrefFor(prefCode, "#business"),
    }),
    indicator({
      id: "cpi",
      label: "物価",
      subLabel: "自動車CPI",
      points: cpiCar,
      today: todayJst,
      frequency: "monthly",
      format: (value) => value.toFixed(1),
      reason: reason("purchase"),
      href: bunsekiHrefFor(prefCode, "#purchase"),
    }),
    indicator({
      id: "housing",
      label: "マンション",
      subLabel: housingLabel,
      points: housingPair?.condo.points ?? [],
      today: todayJst,
      frequency: "monthly",
      format: (value) => value.toFixed(1),
      reason: reason("estate"),
      href: bunsekiHrefFor(prefCode, "#estate"),
    }),
  ];

  const koyomi = buildKoyomiSummary(now);

  const failed = [
    ...decision.failed.filter((f) => !isEstate(f.id)).map((f) => f.label),
    ...MARKET_META.filter((meta) => !sources[meta.id].ok).map(
      (meta) => meta.label,
    ),
  ];

  return {
    todayJst,
    prefCode,
    prefName: region.prefName,
    koyomi,
    koyomiLines,
    thermometer: thermo
      ? {
          word: thermo.latest.word,
          percentile: thermo.latest.percentile,
          month: thermo.latest.month,
        }
      : null,
    markets,
    indicators,
    lifeLines,
    failed: Array.from(new Set(failed)),
    bunsekiHref: bunsekiHrefFor(prefCode),
  };
}

const FETCH_FAIL = { ok: false as const, reason: "取得できませんでした" };

/**
 * /bunseki と同じ取得関数で元を集める。どれも marketSources の `cached` を
 * 通るので、/bunseki が先に開かれていればここは外へ出ない。
 */
export async function loadHomeDigestSources(
  now: Date,
  prefCode: number = DEFAULT_PREF_CODE,
): Promise<HomeDigestSources> {
  // FRB は同時アクセスで空応答になることがあるため直列（/bunseki と同じ）
  const fedChain = (async () => {
    const usdjpy = await fetchUsdJpyHistory(now).catch(() => FETCH_FAIL);
    const us10y = await fetchUs10yHistory(now).catch(() => FETCH_FAIL);
    return { usdjpy, us10y };
  })();
  const from = oneYearAgo(todayInJapan(now));
  const [fed, jp10y, cot, mlitHousing, cabinetWatcher, cpiItems, weather] =
    await Promise.all([
      fedChain,
      fetchJp10yHistory().catch(() => FETCH_FAIL),
      fetchCot().catch(() => FETCH_FAIL),
      fetchMlitHousing().catch(() => FETCH_FAIL),
      fetchCabinetWatcher().catch(() => FETCH_FAIL),
      fetchCpiItems().catch(() => FETCH_FAIL),
      fetchDailyWeather(prefCode, from, todayInJapan(now), now).catch(
        () => FETCH_FAIL,
      ),
    ]);
  return {
    ...fed,
    jp10y,
    cot,
    mlitHousing,
    cabinetWatcher,
    cpiItems,
    weather,
  };
}

/** すべて取れたら 30 分、どれか欠けたら 2 分で組み直す。 */
const DIGEST_TTL_MS = 30 * 60 * 1000;
const DIGEST_PARTIAL_TTL_MS = 2 * 60 * 1000;
const DIGEST_CACHE_LIMIT = 64;

const digestMemo = new Map<string, { at: number; value: HomeDigest }>();
const digestInFlight = new Map<string, Promise<HomeDigest>>();

export function __resetHomeDigestCacheForTests(): void {
  koyomiMemo.clear();
  digestMemo.clear();
  digestInFlight.clear();
}

export function getHomeDigest(
  prefCode: number,
  options: {
    readonly now?: () => Date;
    readonly load?: (now: Date, prefCode: number) => Promise<HomeDigestSources>;
  } = {},
): Promise<HomeDigest> {
  const nowFn = options.now ?? (() => new Date());
  const load = options.load ?? loadHomeDigestSources;
  const now = nowFn();
  const key = `${todayInJapan(now)}|${prefCode}`;
  const hit = digestMemo.get(key);
  if (hit) {
    const ttl = hit.value.failed.length ? DIGEST_PARTIAL_TTL_MS : DIGEST_TTL_MS;
    if (now.getTime() - hit.at < ttl) return Promise.resolve(hit.value);
  }
  const pending = digestInFlight.get(key);
  if (pending) return pending;

  const promise = load(now, prefCode)
    .then((sources) => {
      const value = buildHomeDigest({ now, prefCode, sources });
      if (digestMemo.size >= DIGEST_CACHE_LIMIT) {
        const oldest = digestMemo.keys().next();
        if (!oldest.done) digestMemo.delete(oldest.value);
      }
      digestMemo.set(key, { at: now.getTime(), value });
      return value;
    })
    .finally(() => digestInFlight.delete(key));
  digestInFlight.set(key, promise);
  return promise;
}

/** ホームの ISR（`src/app/page.tsx` の revalidate）と同じ 5 分。 */
const DIGEST_PAGE_REVALIDATE_SECONDS = 300;

/**
 * 頁から読む入口。指標の取得は `no-store` の fetch なので、頁の描画から直に
 * 呼ぶとホーム全体が毎回の動的描画に落ちる（天気を ISR に載せた意味が消える）。
 * 集計した結果を Next のキャッシュ越しに受け取り、頁を静的なままにする。
 * 日付を鍵に入れて、日をまたいだ控えを今日のものとして出さない。
 *
 * 期限は 0 時（日本時間）までに切る。頁の控えの期限は、中で使った控えの
 * いちばん短いものになる。5 分のままだと、23:59 に作った「今日」が
 * 0:04 まで新しいものとして配られる。
 */
export function digestRevalidateSeconds(now: Date): number {
  return Math.min(
    DIGEST_PAGE_REVALIDATE_SECONDS,
    Math.ceil(msUntilNextJapanDay(now) / 1000),
  );
}

function digestForPage(prefCode: number): Promise<HomeDigest> {
  const now = new Date();
  return unstable_cache(
    () => getHomeDigest(prefCode),
    ["home-digest", String(prefCode), todayInJapan(now)],
    { revalidate: digestRevalidateSeconds(now) },
  )();
}

/**
 * 待つのは `budgetMs` まで。間に合わなければ null を返し（画面は /bunseki への
 * 案内に落ちる）、取得は裏で続けてキャッシュを温める。
 */
export async function getHomeDigestWithin(
  prefCode: number,
  budgetMs: number,
  options?: Parameters<typeof getHomeDigest>[1],
): Promise<HomeDigest | null> {
  const digest = options
    ? getHomeDigest(prefCode, options)
    : digestForPage(prefCode);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), budgetMs);
  });
  try {
    return await Promise.race([digest.catch(() => null), timeout]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}
