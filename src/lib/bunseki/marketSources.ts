import { netRatio } from "./cpAnxW";
import {
  decodeShiftJis,
  mergeObs,
  parseCftcJson,
  parseFedDdpCsv,
  parseMofJgbCsv,
} from "./marketParsers";
import { type BandSpec, lastN } from "./marketStats";
import type {
  CotCode,
  CotRow,
  FetchResult,
  Obs,
  SeriesId,
} from "./marketTypes";

/** 取得結果はサーバー内のメモリに最大24時間キャッシュ（失敗は2分） */
export const MARKET_REVALIDATE_SECONDS = 86400;
const FAILURE_CACHE_SECONDS = 120;
const RETRY_DELAYS_MS = [600, 1800] as const;

const memo = new Map<string, { at: number; value: FetchResult<unknown> }>();
const inFlight = new Map<string, Promise<FetchResult<unknown>>>();

export function __resetMarketCacheForTests(): void {
  memo.clear();
  inFlight.clear();
}

export function cached<T>(
  key: string,
  load: () => Promise<FetchResult<T>>,
  now = Date.now,
): Promise<FetchResult<T>> {
  const hit = memo.get(key);
  if (hit) {
    const ttlMs = hit.value.ok
      ? MARKET_REVALIDATE_SECONDS * 1000
      : FAILURE_CACHE_SECONDS * 1000;
    if (now() - hit.at < ttlMs) {
      return Promise.resolve(hit.value as FetchResult<T>);
    }
  }

  const pending = inFlight.get(key);
  if (pending) {
    return pending as Promise<FetchResult<T>>;
  }

  const promise = load()
    .then((value) => {
      memo.set(key, { at: now(), value });
      return value;
    })
    .finally(() => {
      inFlight.delete(key);
    });

  inFlight.set(key, promise as Promise<FetchResult<unknown>>);
  return promise;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

const FETCH_FAIL_REASON = "取得できませんでした";
const FETCH_USER_AGENT = "cloud-palette.com data tiles (contact via site)";
const FETCH_TIMEOUT_MS = 8000;

const FED_H10_HASH = "60f32914ab61dfab590e0e470153e3ae";
const FED_H10_UNIQUE_ID = "H10/H10/RXI_N.B.JA";
const FED_H15_HASH = "bf17364827e38702b42a58cf8eaa3f78";
const FED_H15_UNIQUE_ID = "H15/H15/RIFLGFCY10_N.B";

const MOF_ALL_URL =
  "https://www.mof.go.jp/jgbs/reference/interest_rate/data/jgbcm_all.csv";
const MOF_CURRENT_URL =
  "https://www.mof.go.jp/jgbs/reference/interest_rate/jgbcm.csv";
const CFTC_ENDPOINT =
  "https://publicreporting.cftc.gov/resource/gpe5-46if.json";

const FRB_LICENSE_NOTE =
  "FRB 公式サイトの情報はパブリックドメイン。出典の明記を求められている（FRB Disclaimer）";
const CFTC_LICENSE_NOTE =
  "CFTC の政府情報はパブリックドメイン。出典の明記が求められている（CFTC Web Policy）";
const CFTC_ATTRIBUTION =
  "出典：米商品先物取引委員会（CFTC）建玉明細 TFF を加工して作成";
const CFTC_SOURCE_NAME =
  "米商品先物取引委員会（CFTC）建玉明細 TFF（Futures Only）";
const CFTC_SOURCE_URL =
  "https://www.cftc.gov/MarketReports/CommitmentsofTraders/index.htm";
const CFTC_LAG_NOTE =
  "火曜時点の建玉で、公表は金曜（日本時間では土曜早朝）です。";

function fedDdpUrl(rel: "H10" | "H15", hash: string): string {
  return `https://www.federalreserve.gov/datadownload/Output.aspx?rel=${rel}&series=${hash}&lastobs=80&from=&to=&filetype=csv&label=include&layout=seriescolumn`;
}

export interface SourceInfo {
  readonly id: SeriesId;
  readonly label: string;
  readonly shortLabel: string;
  readonly unit: string;
  readonly frequency: "daily" | "weekly";
  readonly digits: number;
  readonly band: BandSpec;
  readonly windowSize: number;
  readonly changeLabel: string;
  readonly sourceName: string;
  readonly sourceUrl: string;
  readonly dataUrl: string;
  readonly licenseNote: string;
  readonly attribution: string;
  readonly whyHere: string;
  readonly lagNote: string | null;
}

export const SERIES: readonly SourceInfo[] = [
  {
    id: "usdjpy",
    label: "ドル円（1ドル＝円）",
    shortLabel: "ドル円",
    unit: "円",
    frequency: "daily",
    digits: 2,
    band: { kind: "pct", steps: [1, 2] },
    windowSize: 60,
    changeLabel: "前営業日比",
    sourceName:
      "米連邦準備制度理事会（FRB）H.10 外国為替レート（ニューヨーク正午の買い相場）",
    sourceUrl: "https://www.federalreserve.gov/releases/h10/",
    dataUrl: fedDdpUrl("H10", FED_H10_HASH),
    licenseNote: FRB_LICENSE_NOTE,
    attribution: "出典：米連邦準備制度理事会（FRB）H.10",
    whyHere:
      "円安・円高は輸入品や海外とのやりとりを通じて、引越し費用や家計の見通しに響きやすい為替です。",
    lagNote:
      "H.10 は週1回（月曜）に更新されるため、基準日が数日前になることがあります。",
  },
  {
    id: "jp10y",
    label: "日本 10年国債利回り",
    shortLabel: "日本10年債",
    unit: "%",
    frequency: "daily",
    digits: 3,
    band: { kind: "abs", steps: [0.1, 0.2] },
    windowSize: 60,
    changeLabel: "前営業日比",
    sourceName: "財務省 国債金利情報",
    sourceUrl: "https://www.mof.go.jp/jgbs/reference/interest_rate/index.htm",
    dataUrl: MOF_CURRENT_URL,
    licenseNote:
      "財務省サイトのコンテンツは公共データ利用規約（PDL1.0）。数値データは著作権の対象外で、出典の明記と加工した旨の記載が求められる",
    attribution: "出典：財務省「国債金利情報」を加工して作成",
    whyHere:
      "長期金利は住宅ローン金利の目安になります。住まいを買う・借りる判断の背景として並べています。",
    lagNote: null,
  },
  {
    id: "us10y",
    label: "米国 10年国債利回り",
    shortLabel: "米国10年債",
    unit: "%",
    frequency: "daily",
    digits: 2,
    band: { kind: "abs", steps: [0.25, 0.5] },
    windowSize: 60,
    changeLabel: "前営業日比",
    sourceName:
      "米連邦準備制度理事会（FRB）H.15 選択金利（財務省証券の10年・constant maturity）",
    sourceUrl: "https://www.federalreserve.gov/releases/h15/",
    dataUrl: fedDdpUrl("H15", FED_H15_HASH),
    licenseNote: FRB_LICENSE_NOTE,
    attribution: "出典：米連邦準備制度理事会（FRB）H.15",
    whyHere:
      "世界の金利の基準になる利回りで、為替や日本の長期金利と一緒に動きやすいため並べています。",
    lagNote: null,
  },
  {
    id: "cot-vix",
    label: "VIX先物（Cboe）レバレッジ系ファンドの純建玉比率",
    shortLabel: "VIX先物 COT",
    unit: "%",
    frequency: "weekly",
    digits: 1,
    band: { kind: "abs", steps: [5, 10] },
    windowSize: 52,
    changeLabel: "前週比",
    sourceName: CFTC_SOURCE_NAME,
    sourceUrl: CFTC_SOURCE_URL,
    dataUrl: CFTC_ENDPOINT,
    licenseNote: CFTC_LICENSE_NOTE,
    attribution: CFTC_ATTRIBUTION,
    whyHere:
      "VIX 指数そのものではなく、VIX 先物を持つ投機筋の買い越し・売り越しの偏りです。CP-ANX-W の元データです。",
    lagNote: CFTC_LAG_NOTE,
  },
  {
    id: "cot-es",
    label: "E-mini S&P 500先物（CME）レバレッジ系ファンドの純建玉比率",
    shortLabel: "E-mini S&P 500 COT",
    unit: "%",
    frequency: "weekly",
    digits: 1,
    band: { kind: "abs", steps: [5, 10] },
    windowSize: 52,
    changeLabel: "前週比",
    sourceName: CFTC_SOURCE_NAME,
    sourceUrl: CFTC_SOURCE_URL,
    dataUrl: CFTC_ENDPOINT,
    licenseNote: CFTC_LICENSE_NOTE,
    attribution: CFTC_ATTRIBUTION,
    whyHere:
      "米国株先物を持つ投機筋の買い越し・売り越しの偏りです。CP-ANX-W の元データです。",
    lagNote: CFTC_LAG_NOTE,
  },
  {
    id: "cot-jpy",
    label: "日本円先物（CME）レバレッジ系ファンドの純建玉比率",
    shortLabel: "日本円先物 COT",
    unit: "%",
    frequency: "weekly",
    digits: 1,
    band: { kind: "abs", steps: [5, 10] },
    windowSize: 52,
    changeLabel: "前週比",
    sourceName: CFTC_SOURCE_NAME,
    sourceUrl: CFTC_SOURCE_URL,
    dataUrl: CFTC_ENDPOINT,
    licenseNote: CFTC_LICENSE_NOTE,
    attribution: CFTC_ATTRIBUTION,
    whyHere:
      "円先物を持つ投機筋の買い越し・売り越しの偏りです。CP-ANX-W の元データです。",
    lagNote: CFTC_LAG_NOTE,
  },
];

export { LICENSE_VERDICTS as OMITTED_SERIES } from "./licenseVerdicts";

export type TileData = {
  info: SourceInfo;
  result: FetchResult<{ obs: Obs[] }>;
};

export interface MarketSnapshot {
  tiles: TileData[];
  cot: FetchResult<Record<CotCode, CotRow[]>>;
}

export function marketFetch(url: string): Promise<Response> {
  return fetch(url, {
    cache: "no-store",
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    headers: { "user-agent": FETCH_USER_AGENT },
  });
}

function fail<T>(): FetchResult<T> {
  return { ok: false, reason: FETCH_FAIL_REASON };
}

async function fetchFedDdpOnce(
  url: string,
  uniqueId: string,
  minObs: number,
): Promise<{ result: FetchResult<Obs[]>; retryable: boolean }> {
  try {
    const res = await marketFetch(url);
    if (!res.ok) return { result: fail(), retryable: false };
    const text = await res.text();
    const obs = parseFedDdpCsv(text, uniqueId);
    if (obs.length === 0) return { result: fail(), retryable: true };
    if (obs.length < minObs) return { result: fail(), retryable: false };
    return { result: { ok: true, data: obs }, retryable: false };
  } catch {
    return { result: fail(), retryable: true };
  }
}

async function fetchFedDdpWithRetry(
  url: string,
  uniqueId: string,
  minObs = 1,
): Promise<FetchResult<Obs[]>> {
  let attempt = await fetchFedDdpOnce(url, uniqueId, minObs);
  for (const delayMs of RETRY_DELAYS_MS) {
    if (attempt.result.ok || !attempt.retryable) return attempt.result;
    await sleep(delayMs);
    attempt = await fetchFedDdpOnce(url, uniqueId, minObs);
  }
  return attempt.result;
}

export function fetchFedSeries(
  rel: "H10" | "H15",
  hash: string,
  uniqueId: string,
): Promise<FetchResult<Obs[]>> {
  return cached(`fed:${rel}`, () =>
    fetchFedDdpWithRetry(fedDdpUrl(rel, hash), uniqueId, 1),
  );
}

function jstYearOf(date: Date): number {
  return new Date(date.getTime() + 9 * 60 * 60 * 1000).getUTCFullYear();
}

export async function fetchUsdJpyHistory(
  now: Date = new Date(),
): Promise<FetchResult<Obs[]>> {
  const toYear = jstYearOf(now);
  const fromYear = toYear - 21;
  const url = `https://www.federalreserve.gov/datadownload/Output.aspx?rel=H10&series=${FED_H10_HASH}&lastobs=&from=11/01/${fromYear}&to=12/31/${toYear}&filetype=csv&label=include&layout=seriescolumn`;
  return cached("fed:H10:history", () =>
    fetchFedDdpWithRetry(url, FED_H10_UNIQUE_ID, 2000),
  );
}

export async function fetchUs10yHistory(
  now: Date = new Date(),
): Promise<FetchResult<Obs[]>> {
  const toYear = jstYearOf(now);
  const fromYear = toYear - 6;
  const url = `https://www.federalreserve.gov/datadownload/Output.aspx?rel=H15&series=${FED_H15_HASH}&lastobs=&from=01/01/${fromYear}&to=12/31/${toYear}&filetype=csv&label=include&layout=seriescolumn`;
  return cached("fed:H15:history", () =>
    fetchFedDdpWithRetry(url, FED_H15_UNIQUE_ID, 1000),
  );
}

export function parseFredGraphCsv(csv: string): Obs[] {
  const lines = csv.split(/\r?\n/);
  const obs: Obs[] = [];
  for (let i = 1; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;
    const comma = line.indexOf(",");
    if (comma < 0) continue;
    const date = line.slice(0, comma).trim();
    const raw = line.slice(comma + 1).trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
    if (!raw || raw === ".") continue;
    const value = Number(raw);
    if (!Number.isFinite(value)) continue;
    obs.push({ date, value });
  }
  obs.sort((a, b) => a.date.localeCompare(b.date));
  return obs;
}

async function fetchFredCsvOnce(
  url: string,
  minObs: number,
): Promise<{ result: FetchResult<Obs[]>; retryable: boolean }> {
  try {
    const res = await marketFetch(url);
    if (!res.ok) return { result: fail(), retryable: false };
    const text = await res.text();
    const obs = parseFredGraphCsv(text);
    if (obs.length === 0) return { result: fail(), retryable: true };
    if (obs.length < minObs) return { result: fail(), retryable: false };
    return { result: { ok: true, data: obs }, retryable: false };
  } catch {
    return { result: fail(), retryable: true };
  }
}

async function fetchFredCsvWithRetry(
  url: string,
  minObs: number,
): Promise<FetchResult<Obs[]>> {
  let attempt = await fetchFredCsvOnce(url, minObs);
  for (const delayMs of RETRY_DELAYS_MS) {
    if (attempt.result.ok || !attempt.retryable) return attempt.result;
    await sleep(delayMs);
    attempt = await fetchFredCsvOnce(url, minObs);
  }
  return attempt.result;
}

export async function fetchWtiHistory(
  now: Date = new Date(),
): Promise<FetchResult<Obs[]>> {
  const fromYear = jstYearOf(now) - 6;
  const url = `https://fred.stlouisfed.org/graph/fredgraph.csv?id=DCOILWTICO&cosd=${fromYear}-01-01`;
  return cached("fred:DCOILWTICO", () => fetchFredCsvWithRetry(url, 1000));
}

async function fetchMofFile(url: string): Promise<Obs[] | null> {
  try {
    const res = await marketFetch(url);
    if (!res.ok) return null;
    const buf = await res.arrayBuffer();
    const text = decodeShiftJis(buf);
    return parseMofJgbCsv(text, "10年");
  } catch {
    return null;
  }
}

export function fetchJp10yHistory(): Promise<FetchResult<Obs[]>> {
  return cached("mof:jp10y:all", async () => {
    try {
      const [allRes, curRes] = await Promise.allSettled([
        fetchMofFile(MOF_ALL_URL),
        fetchMofFile(MOF_CURRENT_URL),
      ]);
      const allObs =
        allRes.status === "fulfilled" && allRes.value ? allRes.value : [];
      const curObs =
        curRes.status === "fulfilled" && curRes.value ? curRes.value : [];
      const merged = mergeObs(allObs, curObs);
      if (merged.length < 2) return fail();
      return { ok: true, data: merged };
    } catch {
      return fail();
    }
  });
}

export async function fetchJp10y(): Promise<FetchResult<Obs[]>> {
  const all = await fetchJp10yHistory();
  if (!all.ok) return all;
  return { ok: true, data: lastN(all.data, 120) };
}

function formatCutoffIso(weeksAgo: number): string {
  const ms = Date.now() - weeksAgo * 7 * 24 * 60 * 60 * 1000;
  const dt = new Date(ms);
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const d = String(dt.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}T00:00:00.000`;
}

export function fetchCot(): Promise<FetchResult<Record<CotCode, CotRow[]>>> {
  return cached("cftc:tff", async () => {
    try {
      const cutoff = formatCutoffIso(480);
      const params = new URLSearchParams({
        $select:
          "report_date_as_yyyy_mm_dd,cftc_contract_market_code,open_interest_all,lev_money_positions_long,lev_money_positions_short",
        $where: `cftc_contract_market_code in('1170E1','13874A','097741') AND report_date_as_yyyy_mm_dd >= '${cutoff}'`,
        $order: "report_date_as_yyyy_mm_dd DESC",
        $limit: "2000",
      });
      const res = await marketFetch(`${CFTC_ENDPOINT}?${params.toString()}`);
      if (!res.ok) return fail();
      const json: unknown = await res.json();
      const parsed = parseCftcJson(json);
      if (
        parsed["1170E1"].length === 0 ||
        parsed["13874A"].length === 0 ||
        parsed["097741"].length === 0
      ) {
        return fail();
      }
      return { ok: true, data: parsed };
    } catch {
      return fail();
    }
  });
}

function settledToResult<T>(
  settled: PromiseSettledResult<FetchResult<T>>,
): FetchResult<T> {
  if (settled.status === "fulfilled") return settled.value;
  return fail();
}

function cotRowsToPctObs(rows: readonly CotRow[]): Obs[] {
  const obs: Obs[] = [];
  for (const row of rows) {
    const r = netRatio(row);
    if (r === null) continue;
    obs.push({ date: row.date, value: r * 100 });
  }
  return obs;
}

const COT_TILE_CODE: Record<"cot-vix" | "cot-es" | "cot-jpy", CotCode> = {
  "cot-vix": "1170E1",
  "cot-es": "13874A",
  "cot-jpy": "097741",
};

export async function getMarketSnapshot(): Promise<MarketSnapshot> {
  const fedChain = (async () => {
    const h10 = await fetchFedSeries("H10", FED_H10_HASH, FED_H10_UNIQUE_ID);
    const h15 = await fetchFedSeries("H15", FED_H15_HASH, FED_H15_UNIQUE_ID);
    return [h10, h15] as const;
  })();

  const [fedRes, jp10yRes, cotRes] = await Promise.allSettled([
    fedChain,
    fetchJp10y(),
    fetchCot(),
  ]);

  const usdjpy: FetchResult<Obs[]> =
    fedRes.status === "fulfilled" ? fedRes.value[0] : fail();
  const us10y: FetchResult<Obs[]> =
    fedRes.status === "fulfilled" ? fedRes.value[1] : fail();
  const jp10y = settledToResult(jp10yRes);
  const cot = settledToResult(cotRes);

  const tiles: TileData[] = SERIES.map((info) => {
    const count = info.windowSize + 1;

    if (info.id === "usdjpy") {
      return {
        info,
        result: usdjpy.ok
          ? { ok: true, data: { obs: lastN(usdjpy.data, count) } }
          : usdjpy,
      };
    }
    if (info.id === "jp10y") {
      return {
        info,
        result: jp10y.ok
          ? { ok: true, data: { obs: lastN(jp10y.data, count) } }
          : jp10y,
      };
    }
    if (info.id === "us10y") {
      return {
        info,
        result: us10y.ok
          ? { ok: true, data: { obs: lastN(us10y.data, count) } }
          : us10y,
      };
    }

    const code = COT_TILE_CODE[info.id];
    if (!cot.ok) {
      return { info, result: cot };
    }
    const obs = lastN(cotRowsToPctObs(cot.data[code]), count);
    if (obs.length === 0) {
      return { info, result: fail() };
    }
    return { info, result: { ok: true, data: { obs } } };
  });

  return { tiles, cot };
}
