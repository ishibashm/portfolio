import {
  DECISION_FETCH_FAIL_REASON,
  type MonthlyPoint,
  type SourceInfo,
  computeMedian,
  computePercentileRank,
  computeYoySeries,
} from "./decisionSources";
import { cached, marketFetch } from "./marketSources";
import type { FetchResult } from "./marketTypes";
import { HOUSING_SCOPE_OF_PREF, type HousingScopeKind } from "./region";
import {
  type XlsxSheet,
  excelSerialToIsoMonth,
  readXlsxWorkbook,
} from "./xlsxMini";

export const MLIT_HOUSING_PAGE_URL =
  "https://www.mlit.go.jp/totikensangyo/totikensangyo_tk5_000085.html";

export const SOURCE_INFO: SourceInfo = {
  name: "不動産価格指数（住宅）",
  url: MLIT_HOUSING_PAGE_URL,
  termsUrl: "https://www.mlit.go.jp/link.html",
  termsLabel: "公共データ利用規約（第1.0版）（PDL1.0）・出典および加工表記",
  note: "出典：「不動産価格指数」（国土交通省）を加工して作成。季節調整済みの月次指数。",
};

export type MlitHousingRegion = "national" | "aichi" | "nagoya";
export type MlitHousingKind = "total" | "condo";

export interface MlitYoyPercentile {
  readonly latestDate: string | null;
  readonly latestYoyPct: number | null;
  readonly percentile: number | null;
  readonly sampleCount: number;
  readonly minYoyPct: number | null;
  readonly maxYoyPct: number | null;
  readonly medianYoyPct: number | null;
}

export interface MlitHousingSeries {
  readonly region: MlitHousingRegion | string;
  readonly regionLabel: string;
  readonly kind: MlitHousingKind;
  readonly kindLabel: string;
  readonly points: readonly MonthlyPoint[];
  readonly n: number;
  readonly from: string;
  readonly to: string;
  readonly latest: MonthlyPoint;
  readonly latestYoyPct: number | null;
  readonly yoy: MlitYoyPercentile;
}

export interface MlitHousingPair {
  readonly total: MlitHousingSeries;
  readonly condo: MlitHousingSeries;
}

export interface MlitHousingData {
  readonly source: SourceInfo;
  readonly baseLabel: string;
  readonly xlsxUrl: string;
  readonly fetchedAt: string;
  readonly from: string;
  readonly to: string;
  readonly series: {
    readonly national: MlitHousingPair;
    readonly aichi: MlitHousingPair;
    readonly nagoya: MlitHousingPair;
  };
  readonly byScope: Readonly<Record<string, MlitHousingPair>>;
}

export function housingForPref(
  data: MlitHousingData,
  prefCode: number,
): MlitHousingPair & {
  readonly scope: HousingScopeKind;
  readonly label: string;
} {
  const spec = HOUSING_SCOPE_OF_PREF[prefCode];
  if (spec) {
    const found = data.byScope[spec.label];
    if (found) {
      return {
        total: found.total,
        condo: found.condo,
        scope: spec.scope,
        label: spec.label,
      };
    }
  }
  return {
    total: data.series.national.total,
    condo: data.series.national.condo,
    scope: "national",
    label: "全国",
  };
}

const REGION_META: readonly {
  region: MlitHousingRegion;
  regionLabel: string;
  sheetKeyword: string;
}[] = [
  { region: "national", regionLabel: "全国", sheetKeyword: "全国" },
  { region: "aichi", regionLabel: "愛知県", sheetKeyword: "愛知県" },
  { region: "nagoya", regionLabel: "名古屋圏", sheetKeyword: "名古屋圏" },
];

function stripHtmlTags(s: string): string {
  return s
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function normalizeLabel(s: string): string {
  return s.replace(/[\s\u3000]+/g, "").trim();
}

/**
 * 国土交通省「不動産価格指数」ページの HTML から「不動産価格指数（住宅）」の最新 xlsx リンクを探す。
 * URL はハードコードせず、見つからなければ null を返す。
 */
export function findMlitHousingXlsxUrl(
  html: string,
  baseUrl: string = MLIT_HOUSING_PAGE_URL,
): string | null {
  const rowRe = /<tr\b[^>]*>([\s\S]*?)<\/tr>/gi;
  const hrefRe = /<a\b[^>]*href=["']([^"']+\.xlsx)["'][^>]*>/i;

  let m: RegExpExecArray | null;
  while ((m = rowRe.exec(html)) !== null) {
    const rowHtml = m[1];
    const text = normalizeLabel(stripHtmlTags(rowHtml));
    if (text.includes("正誤表")) continue;
    const isHousingRow =
      text.includes("不動産価格指数（住宅）") ||
      text.includes("不動産価格指数(住宅)");
    if (!isHousingRow) continue;

    const hrefMatch = hrefRe.exec(rowHtml);
    if (!hrefMatch) continue;
    try {
      return new URL(hrefMatch[1].trim(), baseUrl).href;
    } catch {
      continue;
    }
  }
  return null;
}

export function yoyPercentile(
  points: readonly MonthlyPoint[],
): MlitYoyPercentile {
  const yoy = computeYoySeries(points);
  if (yoy.length === 0) {
    return {
      latestDate: null,
      latestYoyPct: null,
      percentile: null,
      sampleCount: 0,
      minYoyPct: null,
      maxYoyPct: null,
      medianYoyPct: null,
    };
  }
  const values = yoy.map((p) => p.value);
  const latest = yoy[yoy.length - 1];
  let minYoyPct = values[0];
  let maxYoyPct = values[0];
  for (let i = 1; i < values.length; i++) {
    if (values[i] < minYoyPct) minYoyPct = values[i];
    if (values[i] > maxYoyPct) maxYoyPct = values[i];
  }

  return {
    latestDate: latest.date,
    latestYoyPct: latest.value,
    percentile: computePercentileRank(values, latest.value),
    sampleCount: values.length,
    minYoyPct,
    maxYoyPct,
    medianYoyPct: computeMedian(values),
  };
}

function detectBaseLabel(sheet: XlsxSheet): string | null {
  const limit = Math.min(sheet.rows.length, 15);
  for (let r = 0; r < limit; r++) {
    for (const cell of sheet.rows[r].cells) {
      if (typeof cell !== "string") continue;
      const enMatch = /average\s+of\s+(\d{4})\s*=\s*100/i.exec(cell);
      if (enMatch) {
        return `${enMatch[1]}年平均=100`;
      }
      const jaMatch = /(\d{4}年[^）)\s]*=\s*100)/.exec(cell);
      if (jaMatch) {
        return jaMatch[1].replace(/\s+/g, "");
      }
    }
  }
  return null;
}

function parseRegionSheet(
  sheet: XlsxSheet,
  date1904: boolean,
): {
  baseLabel: string | null;
  total: MonthlyPoint[];
  condo: MonthlyPoint[];
} {
  let totalCol = -1;
  let condoCol = -1;
  let headerRowIdx = -1;

  const scanLimit = Math.min(sheet.rows.length, 15);
  for (let i = 0; i < scanLimit; i++) {
    const row = sheet.rows[i];
    for (let c = 0; c < row.cells.length; c++) {
      const cell = row.cells[c];
      if (typeof cell !== "string") continue;
      const norm = normalizeLabel(cell);
      if (totalCol < 0 && norm === "住宅総合") {
        totalCol = c;
        headerRowIdx = Math.max(headerRowIdx, i);
      } else if (condoCol < 0 && norm.includes("マンション")) {
        condoCol = c;
        headerRowIdx = Math.max(headerRowIdx, i);
      }
    }
  }

  if (totalCol < 0 || condoCol < 0) {
    throw new Error(`MLIT housing columns not found in sheet: ${sheet.name}`);
  }

  const totalByDate = new Map<string, number>();
  const condoByDate = new Map<string, number>();

  for (let i = headerRowIdx + 1; i < sheet.rows.length; i++) {
    const cells = sheet.rows[i].cells;
    const rawDate = cells[0];
    if (typeof rawDate !== "number") continue;
    const isoMonth = excelSerialToIsoMonth(rawDate, date1904);
    if (!isoMonth) continue;

    const totalVal = cells[totalCol];
    if (typeof totalVal === "number" && Number.isFinite(totalVal)) {
      totalByDate.set(isoMonth, totalVal);
    }
    const condoVal = cells[condoCol];
    if (typeof condoVal === "number" && Number.isFinite(condoVal)) {
      condoByDate.set(isoMonth, condoVal);
    }
  }

  const toSorted = (m: Map<string, number>): MonthlyPoint[] =>
    Array.from(m.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, value]) => ({ date, value }));

  return {
    baseLabel: detectBaseLabel(sheet),
    total: toSorted(totalByDate),
    condo: toSorted(condoByDate),
  };
}

function buildSeries(
  region: MlitHousingRegion | string,
  regionLabel: string,
  kind: MlitHousingKind,
  kindLabel: string,
  points: MonthlyPoint[],
): MlitHousingSeries {
  if (points.length === 0) {
    throw new Error(`Empty MLIT housing series: ${region}/${kind}`);
  }
  const yoy = yoyPercentile(points);
  return {
    region,
    regionLabel,
    kind,
    kindLabel,
    points,
    n: points.length,
    from: points[0].date,
    to: points[points.length - 1].date,
    latest: points[points.length - 1],
    latestYoyPct: yoy.latestYoyPct,
    yoy,
  };
}

function extractScopeLabelFromSheetName(sheetName: string): string | null {
  const trimmed = sheetName.trim();
  if (/^[（(][正誤][)）]/.test(trimmed)) return null;
  if (!trimmed.includes("季節調整")) return null;
  const label = trimmed
    .replace(/季節調整.*$/, "")
    .replace(/[A-Za-z\s-]+$/, "")
    .trim();
  return label.length > 0 ? label : null;
}

export function parseMlitHousingXlsx(
  data: ArrayBuffer | Uint8Array,
  xlsxUrl: string,
  fetchedAt: string,
): MlitHousingData {
  const wb = readXlsxWorkbook(data);
  let detectedBase: string | null = null;

  const byScope: Record<string, MlitHousingPair> = {};

  for (const sheetName of wb.sheetNames) {
    const scopeLabel = extractScopeLabelFromSheetName(sheetName);
    if (!scopeLabel) continue;
    const sheet = wb.sheets.get(sheetName);
    if (!sheet) continue;
    try {
      const parsed = parseRegionSheet(sheet, wb.date1904);
      if (!detectedBase && parsed.baseLabel) {
        detectedBase = parsed.baseLabel;
      }
      const matchedMeta = REGION_META.find((m) => m.regionLabel === scopeLabel);
      const regionKey = matchedMeta ? matchedMeta.region : scopeLabel;
      byScope[scopeLabel] = {
        total: buildSeries(
          regionKey,
          scopeLabel,
          "total",
          "住宅総合",
          parsed.total,
        ),
        condo: buildSeries(
          regionKey,
          scopeLabel,
          "condo",
          "マンション（区分所有）",
          parsed.condo,
        ),
      };
    } catch {
      // 必須3系列以外は読めないシートをスキップ
      continue;
    }
  }

  for (const meta of REGION_META) {
    if (!byScope[meta.regionLabel]) {
      throw new Error(
        `MLIT housing seasonally adjusted sheet not found: ${meta.sheetKeyword}`,
      );
    }
  }

  const national = byScope["全国"];
  const aichi = byScope["愛知県"];
  const nagoya = byScope["名古屋圏"];

  const allSeries = Object.values(byScope).flatMap((p) => [p.total, p.condo]);
  const from = allSeries.reduce(
    (acc, s) => (s.from < acc ? s.from : acc),
    allSeries[0].from,
  );
  const to = allSeries.reduce(
    (acc, s) => (s.to > acc ? s.to : acc),
    allSeries[0].to,
  );

  return {
    source: SOURCE_INFO,
    baseLabel: detectedBase ?? "2010年平均=100",
    xlsxUrl,
    fetchedAt,
    from,
    to,
    series: { national, aichi, nagoya },
    byScope,
  };
}

export function fetchMlitHousing(
  now: () => number = Date.now,
): Promise<FetchResult<MlitHousingData>> {
  return cached(
    "mlit:housing:residential",
    async () => {
      try {
        const pageRes = await marketFetch(MLIT_HOUSING_PAGE_URL);
        if (!pageRes.ok) {
          return { ok: false, reason: DECISION_FETCH_FAIL_REASON };
        }
        const html = await pageRes.text();
        const xlsxUrl = findMlitHousingXlsxUrl(html, MLIT_HOUSING_PAGE_URL);
        if (!xlsxUrl) {
          return { ok: false, reason: DECISION_FETCH_FAIL_REASON };
        }

        const xlsxRes = await marketFetch(xlsxUrl);
        if (!xlsxRes.ok) {
          return { ok: false, reason: DECISION_FETCH_FAIL_REASON };
        }
        const buf = await xlsxRes.arrayBuffer();
        const fetchedAt = new Date(now()).toISOString();
        const parsed = parseMlitHousingXlsx(buf, xlsxUrl, fetchedAt);
        return { ok: true, data: parsed };
      } catch {
        return { ok: false, reason: DECISION_FETCH_FAIL_REASON };
      }
    },
    now,
  );
}
