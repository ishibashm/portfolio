import {
  type AnnualPoint,
  DECISION_FETCH_FAIL_REASON,
  type SourceInfo,
  computeMean,
  computeMedian,
  jstYearOf,
} from "./decisionSources";
import { cached, marketFetch } from "./marketSources";
import type { FetchResult } from "./marketTypes";
import { readZipEntries } from "./zipRead";

export const LAND_PRICE_INFO_URL =
  "https://nlftp.mlit.go.jp/ksj/gml/datalist/KsjTmplt-L02-2026.html";

export const SOURCE_INFO: SourceInfo = {
  name: "国土数値情報（都道府県地価調査データ・愛知県）",
  url: LAND_PRICE_INFO_URL,
  termsUrl: "https://nlftp.mlit.go.jp/ksj/other/agreement.html",
  termsLabel:
    "国土数値情報ダウンロードサイト利用規約（公共データ利用規約 第1.0版・オープンデータ CC BY 4.0）",
  note: "「国土数値情報（都道府県地価調査データ）」（国土交通省）をもとに加工して作成。調査基準日は毎年7月1日。用途区分コード「000」（住宅地）を対象とし、対前年変動率（L02_007）は選定状況コード「1」（継続）の基準地のみで集計。",
};

/**
 * 国土数値情報 L02（都道府県地価調査）公式製品仕様書・コードリスト準拠:
 * - L02_001: 用途区分コード ("000" = 住宅地)
 * - L02_005: 年度 (西暦年)
 * - L02_006: 調査価格 (円/㎡)
 * - L02_007: 対前年変動率 (%) — 継続基準地のみ前年の地価との対比から算出
 * - L02_008: 選定状況コード ("1" = 継続, "2" = 基準地番号変更, "4" = 新設・選定替え, "5" = 隔年調査休止)
 * - L02_020: 基準地行政区域コード (5桁。名古屋市は 231xx)
 */
const RESIDENTIAL_USE_CODE = "000";
const CONTINUING_STATUS_CODE = "1";
const SUSPENDED_STATUS_CODE = "5";
const NAGOYA_CITY_CODE_RE = /^231\d{2}$/;

export interface LandPriceAreaStats {
  readonly n: number;
  readonly medianPriceYenPerSqm: number;
  readonly yoyCount: number;
  readonly meanYoyPct: number | null;
  readonly medianYoyPct: number | null;
}

export interface LandPriceYearSummary {
  readonly year: number;
  readonly surveyDate: string /* YYYY-07-01 */;
  readonly aichi: LandPriceAreaStats;
  readonly nagoya: LandPriceAreaStats;
}

export interface LandPriceAreaSeries {
  readonly priceMedian: readonly AnnualPoint[];
  readonly yoyMean: readonly AnnualPoint[];
  readonly yoyMedian: readonly AnnualPoint[];
}

export interface LandPriceData {
  readonly source: SourceInfo;
  readonly fetchedAt: string;
  readonly from: string;
  readonly to: string;
  readonly fromYear: number;
  readonly toYear: number;
  readonly yearCount: number;
  readonly years: readonly LandPriceYearSummary[];
  readonly aichi: LandPriceAreaSeries;
  readonly nagoya: LandPriceAreaSeries;
}

export function landPriceZipUrl(year: number, prefCode = "23"): string {
  const yy = String(year % 100).padStart(2, "0");
  return `https://nlftp.mlit.go.jp/ksj/gml/data/L02/L02-${yy}/L02-${yy}_${prefCode}_GML.zip`;
}

function parseFiniteNumber(value: unknown): number | null {
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : null;
  }
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (trimmed === "") return null;
    const n = Number(trimmed);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function summarizeArea(
  prices: readonly number[],
  yoys: readonly number[],
): LandPriceAreaStats | null {
  const medianPrice = computeMedian(prices);
  if (medianPrice === null) return null;
  return {
    n: prices.length,
    medianPriceYenPerSqm: medianPrice,
    yoyCount: yoys.length,
    meanYoyPct: computeMean(yoys),
    medianYoyPct: computeMedian(yoys),
  };
}

export function parseLandPriceGeoJson(
  jsonText: string,
  fallbackYear?: number,
): LandPriceYearSummary {
  const parsed: unknown = JSON.parse(jsonText);
  if (
    !parsed ||
    typeof parsed !== "object" ||
    !Array.isArray((parsed as { features?: unknown }).features)
  ) {
    throw new Error("Invalid Land Price GeoJSON: missing features array");
  }

  const features = (parsed as { features: unknown[] }).features;
  const aichiPrices: number[] = [];
  const aichiYoys: number[] = [];
  const nagoyaPrices: number[] = [];
  const nagoyaYoys: number[] = [];
  let detectedYear: number | null = null;

  for (const item of features) {
    if (!item || typeof item !== "object") continue;
    const props = (item as { properties?: unknown }).properties;
    if (!props || typeof props !== "object") continue;
    const rec = props as Record<string, unknown>;

    const useCode = String(rec.L02_001 ?? "").trim();
    if (useCode !== RESIDENTIAL_USE_CODE) continue;

    const statusCode = String(rec.L02_008 ?? "").trim();
    if (statusCode === SUSPENDED_STATUS_CODE) continue;

    const price = parseFiniteNumber(rec.L02_006);
    if (price === null || price <= 0) continue;

    if (detectedYear === null) {
      const y = parseFiniteNumber(rec.L02_005);
      if (y !== null && Number.isInteger(y) && y >= 1970 && y <= 2100) {
        detectedYear = y;
      }
    }

    const yoy =
      statusCode === CONTINUING_STATUS_CODE
        ? parseFiniteNumber(rec.L02_007)
        : null;

    aichiPrices.push(price);
    if (yoy !== null) aichiYoys.push(yoy);

    const cityCode = String(rec.L02_020 ?? "").trim();
    if (NAGOYA_CITY_CODE_RE.test(cityCode)) {
      nagoyaPrices.push(price);
      if (yoy !== null) nagoyaYoys.push(yoy);
    }
  }

  const year = detectedYear ?? fallbackYear;
  if (year === undefined || !Number.isInteger(year)) {
    throw new Error("Invalid Land Price GeoJSON: year could not be determined");
  }

  const aichi = summarizeArea(aichiPrices, aichiYoys);
  const nagoya = summarizeArea(nagoyaPrices, nagoyaYoys);
  if (!aichi || !nagoya) {
    throw new Error(
      "Invalid Land Price GeoJSON: insufficient residential data",
    );
  }

  return {
    year,
    surveyDate: `${year}-07-01`,
    aichi,
    nagoya,
  };
}

export function parseLandPriceZip(
  data: ArrayBuffer | Uint8Array,
  fallbackYear?: number,
): LandPriceYearSummary {
  const entries = readZipEntries(data);
  let geoJsonBuf: Buffer | null = null;
  for (const [name, buf] of entries.entries()) {
    if (name.toLowerCase().endsWith(".geojson")) {
      geoJsonBuf = buf;
      break;
    }
  }
  if (!geoJsonBuf) {
    throw new Error("Invalid Land Price ZIP: .geojson entry not found");
  }
  return parseLandPriceGeoJson(geoJsonBuf.toString("utf8"), fallbackYear);
}

function buildAreaSeries(
  years: readonly LandPriceYearSummary[],
  pick: (y: LandPriceYearSummary) => LandPriceAreaStats,
): LandPriceAreaSeries {
  const priceMedian: AnnualPoint[] = [];
  const yoyMean: AnnualPoint[] = [];
  const yoyMedian: AnnualPoint[] = [];

  for (const y of years) {
    const stats = pick(y);
    priceMedian.push({
      year: y.year,
      value: stats.medianPriceYenPerSqm,
      n: stats.n,
    });
    if (stats.meanYoyPct !== null) {
      yoyMean.push({
        year: y.year,
        value: stats.meanYoyPct,
        n: stats.yoyCount,
      });
    }
    if (stats.medianYoyPct !== null) {
      yoyMedian.push({
        year: y.year,
        value: stats.medianYoyPct,
        n: stats.yoyCount,
      });
    }
  }

  return { priceMedian, yoyMean, yoyMedian };
}

export function fetchAichiLandPrice(
  now: Date = new Date(),
  maxYears = 5,
): Promise<FetchResult<LandPriceData>> {
  const currentYear = jstYearOf(now);
  const cacheKey = `ksj:l02:23:${currentYear}:${maxYears}`;

  return cached(cacheKey, async () => {
    const collected: LandPriceYearSummary[] = [];
    const maxAttempts = Math.max(maxYears, 1) + 2;

    for (
      let offset = 0;
      offset < maxAttempts && collected.length < maxYears;
      offset++
    ) {
      const year = currentYear - offset;
      try {
        const res = await marketFetch(landPriceZipUrl(year, "23"));
        if (!res.ok) continue;
        const buf = await res.arrayBuffer();
        const summary = parseLandPriceZip(buf, year);
        collected.push(summary);
      } catch {
        // 年単位で取得できない場合はスキップし、取れた年のみ返す
        continue;
      }
    }

    if (collected.length === 0) {
      return { ok: false, reason: DECISION_FETCH_FAIL_REASON };
    }

    collected.sort((a, b) => a.year - b.year);
    const fromYear = collected[0].year;
    const toYear = collected[collected.length - 1].year;

    return {
      ok: true,
      data: {
        source: SOURCE_INFO,
        fetchedAt: now.toISOString(),
        from: `${fromYear}-07-01`,
        to: `${toYear}-07-01`,
        fromYear,
        toYear,
        yearCount: collected.length,
        years: collected,
        aichi: buildAreaSeries(collected, (y) => y.aichi),
        nagoya: buildAreaSeries(collected, (y) => y.nagoya),
      },
    };
  });
}
