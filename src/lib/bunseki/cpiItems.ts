import {
  DECISION_FETCH_FAIL_REASON,
  type MonthlyPoint,
  type SourceInfo,
  computeMean,
  computeMedian,
  computeMomSeries,
  computePercentileRank,
  computeYoySeries,
} from "./decisionSources";
import { decodeShiftJis } from "./marketParsers";
import { cached, marketFetch } from "./marketSources";
import type { FetchResult, Obs } from "./marketTypes";

export const CPI_2020_BASE_URL =
  "https://www.stat.go.jp/data/cpi/2020/csv/zmi2020aa.csv";
export const CPI_2025_BASE_URL =
  "https://www.stat.go.jp/data/cpi/2025/csv/zmi2025aa.csv";

export const SOURCE_INFO: SourceInfo = {
  name: "消費者物価指数（全国・品目別・月次）",
  url: "https://www.stat.go.jp/data/cpi/",
  termsUrl: "https://www.stat.go.jp/info/riyou.html",
  termsLabel: "公共データ利用規約（第1.0版）（PDL1.0）・出典および加工表記",
  note: "出典：「消費者物価指数」（総務省統計局）を加工して作成。2020年基準（2020年=100）と2025年基準（2025年=100）の2系列は連結せず、各基準内で前年同月比・前月比を算出。暦月別の傾向は各基準内の前月比を暦月ごとにプールし、各月n≥3のときのみ有効表示。",
};

export const CPI_MIN_CALENDAR_MONTH_COUNT = 3;
export const INSUFFICIENT_SAMPLE_LABEL = "件数不足";

export const CPI_TARGET_ITEMS = [
  { id: "automobiles", name: "自動車", code: "0114" },
  { id: "household-durables", name: "家庭用耐久財", code: "0061" },
  { id: "furniture", name: "家具・家事用品", code: "0060" },
  { id: "recreational-durables", name: "教養娯楽用耐久財", code: "0123" },
] as const;

export type CpiItemId = (typeof CPI_TARGET_ITEMS)[number]["id"];
export type CpiBaseYear = 2020 | 2025;

export interface CpiBaseSeries {
  readonly baseYear: CpiBaseYear;
  readonly baseLabel: string;
  readonly points: readonly MonthlyPoint[];
  readonly n: number;
  readonly from: string | null;
  readonly to: string | null;
  readonly latest: MonthlyPoint | null;
  readonly yoy: readonly MonthlyPoint[];
  readonly mom: readonly MonthlyPoint[];
}

export interface CpiCalendarMonthTendency {
  readonly month: number /* 1..12 */;
  readonly n: number;
  readonly status: "ok" | "insufficient";
  readonly meanMomPct: number | null;
  readonly reason: string | null;
}

export interface CpiYoyDistribution {
  readonly latestDate: string | null;
  readonly latestBaseYear: CpiBaseYear | null;
  readonly latestYoyPct: number | null;
  readonly percentile: number | null;
  readonly sampleCount: number;
  readonly minYoyPct: number | null;
  readonly maxYoyPct: number | null;
  readonly medianYoyPct: number | null;
}

export interface CpiItemSummary {
  readonly id: CpiItemId;
  readonly name: string;
  readonly code: string;
  readonly base2020: CpiBaseSeries;
  readonly base2025: CpiBaseSeries;
  readonly yoyDistribution: CpiYoyDistribution;
  readonly calendarMonths: readonly CpiCalendarMonthTendency[];
  readonly lowestMomMonth: {
    readonly month: number;
    readonly meanMomPct: number;
    readonly n: number;
  } | null;
  readonly lowestMomMonthStatus: "ok" | "insufficient";
  readonly lowestMomMonthReason: string | null;
}

export interface CpiItemsData {
  readonly source: SourceInfo;
  readonly fetchedAt: string;
  readonly from: string;
  readonly to: string;
  readonly items: readonly CpiItemSummary[];
}

export interface CpiRawCsvPair {
  readonly csv2020: string | null;
  readonly csv2025: string | null;
}

const YYYYMM_RE = /^(\d{4})(\d{2})$/;

export function parseCsvLine(line: string): string[] {
  const cells: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"') {
        if (i + 1 < line.length && line[i + 1] === '"') {
          current += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        current += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      cells.push(current);
      current = "";
    } else {
      current += ch;
    }
  }
  cells.push(current);
  return cells;
}

export function parseCpiCsv(
  text: string,
  baseYear: CpiBaseYear,
): Record<CpiItemId, MonthlyPoint[]> {
  const lines = text.split(/\r?\n/);
  let headerRowIdx = -1;
  let headerCells: string[] = [];
  let codeCells: string[] | null = null;

  for (let i = 0; i < Math.min(lines.length, 15); i++) {
    const line = lines[i];
    if (!line.trim()) continue;
    const cells = parseCsvLine(line);
    const first = (cells[0] ?? "").trim();
    if (headerRowIdx < 0 && first === "類・品目") {
      headerRowIdx = i;
      headerCells = cells.map((c) => c.trim());
    } else if (first.includes("類・品目符号")) {
      codeCells = cells.map((c) => c.trim());
    }
  }

  if (headerRowIdx < 0) {
    throw new Error(`CPI CSV (${baseYear} base) header row not found`);
  }

  const colById = {} as Record<CpiItemId, number>;
  for (const item of CPI_TARGET_ITEMS) {
    let col = -1;
    // 符号行と品目名行の両方が一致する列を優先
    if (codeCells) {
      col = headerCells.findIndex(
        (h, idx) => h === item.name && codeCells![idx] === item.code,
      );
    }
    if (col < 0) {
      col = headerCells.findIndex((h) => h === item.name);
    }
    if (col < 0 && codeCells) {
      col = codeCells.findIndex((c) => c === item.code);
    }
    colById[item.id] = col;
  }

  const maps: Record<CpiItemId, Map<string, number>> = {
    automobiles: new Map(),
    "household-durables": new Map(),
    furniture: new Map(),
    "recreational-durables": new Map(),
  };

  for (let i = headerRowIdx + 1; i < lines.length; i++) {
    const line = lines[i];
    if (!line.trim()) continue;
    const cells = parseCsvLine(line);
    const ym = YYYYMM_RE.exec((cells[0] ?? "").trim());
    if (!ym) continue;
    const year = Number(ym[1]);
    const month = Number(ym[2]);
    if (month < 1 || month > 12 || year < 1970 || year > 2100) continue;
    const isoDate = `${ym[1]}-${ym[2]}-01`;

    for (const item of CPI_TARGET_ITEMS) {
      const col = colById[item.id];
      if (col < 0 || col >= cells.length) continue;
      const raw = (cells[col] ?? "").trim();
      if (raw === "" || raw === "-" || raw === "***" || raw === "…") continue;
      const val = Number(raw);
      if (!Number.isFinite(val)) continue;
      maps[item.id].set(isoDate, val);
    }
  }

  const out = {} as Record<CpiItemId, MonthlyPoint[]>;
  for (const item of CPI_TARGET_ITEMS) {
    out[item.id] = Array.from(maps[item.id].entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, value]) => ({ date, value }));
  }
  return out;
}

export function buildCpiBaseSeries(
  baseYear: CpiBaseYear,
  points: readonly MonthlyPoint[],
): CpiBaseSeries {
  const sorted = [...points].sort((a, b) => a.date.localeCompare(b.date));
  return {
    baseYear,
    baseLabel: `${baseYear}年基準（${baseYear}年=100）`,
    points: sorted,
    n: sorted.length,
    from: sorted.length > 0 ? sorted[0].date : null,
    to: sorted.length > 0 ? sorted[sorted.length - 1].date : null,
    latest: sorted.length > 0 ? sorted[sorted.length - 1] : null,
    yoy: computeYoySeries(sorted),
    mom: computeMomSeries(sorted),
  };
}

/**
 * 2基準の前月比（各基準内で算出済み・連結しない）を暦月ごとにプールする。
 * 同一の年月が両基準にある場合は新しい2025年基準の前月比を優先し、二重計上を避ける。
 */
export function computeCalendarMonthMomTendency(
  base2020Mom: readonly MonthlyPoint[],
  base2025Mom: readonly MonthlyPoint[],
  minCount: number = CPI_MIN_CALENDAR_MONTH_COUNT,
): {
  calendarMonths: CpiCalendarMonthTendency[];
  lowestMomMonth: { month: number; meanMomPct: number; n: number } | null;
  lowestMomMonthStatus: "ok" | "insufficient";
  lowestMomMonthReason: string | null;
} {
  const pooledByDate = new Map<string, number>();
  for (const p of base2020Mom) {
    pooledByDate.set(p.date, p.value);
  }
  for (const p of base2025Mom) {
    pooledByDate.set(p.date, p.value);
  }

  const buckets: number[][] = Array.from({ length: 12 }, () => []);
  for (const [date, val] of pooledByDate.entries()) {
    const month = Number(date.slice(5, 7));
    if (month >= 1 && month <= 12) {
      buckets[month - 1].push(val);
    }
  }

  const calendarMonths: CpiCalendarMonthTendency[] = [];
  let allSufficient = true;

  for (let m = 1; m <= 12; m++) {
    const vals = buckets[m - 1];
    if (vals.length >= minCount) {
      calendarMonths.push({
        month: m,
        n: vals.length,
        status: "ok",
        meanMomPct: computeMean(vals),
        reason: null,
      });
    } else {
      allSufficient = false;
      calendarMonths.push({
        month: m,
        n: vals.length,
        status: "insufficient",
        meanMomPct: null,
        reason: INSUFFICIENT_SAMPLE_LABEL,
      });
    }
  }

  if (!allSufficient) {
    return {
      calendarMonths,
      lowestMomMonth: null,
      lowestMomMonthStatus: "insufficient",
      lowestMomMonthReason: INSUFFICIENT_SAMPLE_LABEL,
    };
  }

  let lowest = calendarMonths[0];
  for (let i = 1; i < calendarMonths.length; i++) {
    if (
      calendarMonths[i].meanMomPct !== null &&
      lowest.meanMomPct !== null &&
      calendarMonths[i].meanMomPct! < lowest.meanMomPct!
    ) {
      lowest = calendarMonths[i];
    }
  }

  return {
    calendarMonths,
    lowestMomMonth:
      lowest.meanMomPct !== null
        ? { month: lowest.month, meanMomPct: lowest.meanMomPct, n: lowest.n }
        : null,
    lowestMomMonthStatus: "ok",
    lowestMomMonthReason: null,
  };
}

export function computeCpiYoyDistribution(
  base2020Yoy: readonly MonthlyPoint[],
  base2025Yoy: readonly MonthlyPoint[],
): CpiYoyDistribution {
  const pooledByDate = new Map<
    string,
    { value: number; baseYear: CpiBaseYear }
  >();
  for (const p of base2020Yoy) {
    pooledByDate.set(p.date, { value: p.value, baseYear: 2020 });
  }
  for (const p of base2025Yoy) {
    pooledByDate.set(p.date, { value: p.value, baseYear: 2025 });
  }

  const sorted = Array.from(pooledByDate.entries()).sort(([a], [b]) =>
    a.localeCompare(b),
  );
  if (sorted.length === 0) {
    return {
      latestDate: null,
      latestBaseYear: null,
      latestYoyPct: null,
      percentile: null,
      sampleCount: 0,
      minYoyPct: null,
      maxYoyPct: null,
      medianYoyPct: null,
    };
  }

  const values = sorted.map(([, entry]) => entry.value);
  const [latestDate, latestEntry] = sorted[sorted.length - 1];
  let minYoyPct = values[0];
  let maxYoyPct = values[0];
  for (let i = 1; i < values.length; i++) {
    if (values[i] < minYoyPct) minYoyPct = values[i];
    if (values[i] > maxYoyPct) maxYoyPct = values[i];
  }

  return {
    latestDate,
    latestBaseYear: latestEntry.baseYear,
    latestYoyPct: latestEntry.value,
    percentile: computePercentileRank(values, latestEntry.value),
    sampleCount: values.length,
    minYoyPct,
    maxYoyPct,
    medianYoyPct: computeMedian(values),
  };
}

export function buildCpiItemsData(
  parsed2020: Record<CpiItemId, MonthlyPoint[]> | null,
  parsed2025: Record<CpiItemId, MonthlyPoint[]> | null,
  fetchedAt: string,
): CpiItemsData {
  const items: CpiItemSummary[] = [];
  let minDate: string | null = null;
  let maxDate: string | null = null;

  for (const item of CPI_TARGET_ITEMS) {
    const base2020 = buildCpiBaseSeries(2020, parsed2020?.[item.id] ?? []);
    const base2025 = buildCpiBaseSeries(2025, parsed2025?.[item.id] ?? []);
    if (base2020.n === 0 && base2025.n === 0) continue;

    for (const d of [base2020.from, base2025.from]) {
      if (d && (minDate === null || d < minDate)) minDate = d;
    }
    for (const d of [base2020.to, base2025.to]) {
      if (d && (maxDate === null || d > maxDate)) maxDate = d;
    }

    const yoyDistribution = computeCpiYoyDistribution(
      base2020.yoy,
      base2025.yoy,
    );
    const tendency = computeCalendarMonthMomTendency(
      base2020.mom,
      base2025.mom,
    );

    items.push({
      id: item.id,
      name: item.name,
      code: item.code,
      base2020,
      base2025,
      yoyDistribution,
      calendarMonths: tendency.calendarMonths,
      lowestMomMonth: tendency.lowestMomMonth,
      lowestMomMonthStatus: tendency.lowestMomMonthStatus,
      lowestMomMonthReason: tendency.lowestMomMonthReason,
    });
  }

  if (items.length === 0 || !minDate || !maxDate) {
    throw new Error("No CPI items parsed");
  }

  return {
    source: SOURCE_INFO,
    fetchedAt,
    from: minDate,
    to: maxDate,
    items,
  };
}

async function fetchCpiCsvText(url: string): Promise<string | null> {
  try {
    const res = await marketFetch(url);
    if (!res.ok) return null;
    const buf = await res.arrayBuffer();
    return decodeShiftJis(buf);
  } catch {
    return null;
  }
}

export function fetchCpiRawCsvs(
  now: () => number = Date.now,
): Promise<FetchResult<CpiRawCsvPair>> {
  return cached(
    "stat:cpi:raw-csv",
    async () => {
      try {
        const [r20, r25] = await Promise.allSettled([
          fetchCpiCsvText(CPI_2020_BASE_URL),
          fetchCpiCsvText(CPI_2025_BASE_URL),
        ]);
        const csv2020 = r20.status === "fulfilled" ? r20.value : null;
        const csv2025 = r25.status === "fulfilled" ? r25.value : null;
        if (!csv2020 && !csv2025) {
          return { ok: false, reason: DECISION_FETCH_FAIL_REASON };
        }
        return { ok: true, data: { csv2020, csv2025 } };
      } catch {
        return { ok: false, reason: DECISION_FETCH_FAIL_REASON };
      }
    },
    now,
  );
}

function parseCpiCsvSafe(
  text: string | null,
  baseYear: CpiBaseYear,
): Record<CpiItemId, MonthlyPoint[]> | null {
  if (!text) return null;
  try {
    const parsed = parseCpiCsv(text, baseYear);
    const total = Object.values(parsed).reduce(
      (acc, arr) => acc + arr.length,
      0,
    );
    return total > 0 ? parsed : null;
  } catch {
    return null;
  }
}

/**
 * 自動車 CPI の系列を 1 本選ぶ。2020 年基準と 2025 年基準は連結せず、
 * 点数の多い単一基準の系列を使う（/bunseki とホームの要約が同じものを読む）。
 */
export function pickCpiCarPoints(
  cpiRes: FetchResult<CpiItemsData> | null | undefined,
): Obs[] {
  if (!cpiRes || !cpiRes.ok) return [];
  const auto = cpiRes.data.items.find((it) => it.id === "automobiles");
  if (!auto) return [];
  return auto.base2020.n >= auto.base2025.n
    ? [...auto.base2020.points]
    : [...auto.base2025.points];
}

export function fetchCpiItems(
  now: () => number = Date.now,
): Promise<FetchResult<CpiItemsData>> {
  return cached(
    "stat:cpi:items",
    async () => {
      try {
        const raw = await fetchCpiRawCsvs(now);
        if (!raw.ok) {
          return raw;
        }
        const p20 = parseCpiCsvSafe(raw.data.csv2020, 2020);
        const p25 = parseCpiCsvSafe(raw.data.csv2025, 2025);
        if (!p20 && !p25) {
          return { ok: false, reason: DECISION_FETCH_FAIL_REASON };
        }
        const fetchedAt = new Date(now()).toISOString();
        const data = buildCpiItemsData(p20, p25, fetchedAt);
        return { ok: true, data };
      } catch {
        return { ok: false, reason: DECISION_FETCH_FAIL_REASON };
      }
    },
    now,
  );
}
