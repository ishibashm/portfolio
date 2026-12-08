import {
  buildCpiBaseSeries,
  fetchCpiRawCsvs,
  parseCsvLine,
  SOURCE_INFO,
  type CpiBaseSeries,
  type CpiBaseYear,
} from "./cpiItems";
import {
  DECISION_FETCH_FAIL_REASON,
  type MonthlyPoint,
  type SourceInfo,
} from "./decisionSources";
import { cached } from "./marketSources";
import type { FetchResult } from "./marketTypes";

export { SOURCE_INFO };

export const CPI_HEADLINE_TARGETS = [
  { id: "headline", name: "総合", code: "0001" },
  { id: "rent", name: "民営家賃", code: "0047" },
] as const;

export type CpiHeadlineTargetId = (typeof CPI_HEADLINE_TARGETS)[number]["id"];

export interface CpiBasePair {
  readonly base2020: CpiBaseSeries;
  readonly base2025: CpiBaseSeries;
}

export interface CpiPooledYoyPoint {
  readonly date: string /* YYYY-MM-01 */;
  readonly value: number;
  readonly baseYear: CpiBaseYear;
}

export interface CpiLatestYoy {
  readonly date: string /* YYYY-MM-01 */;
  readonly valuePct: number;
  readonly baseYear: CpiBaseYear;
}

export interface CpiHeadlineData {
  readonly source: SourceInfo;
  readonly fetchedAt: string;
  readonly from: string;
  readonly to: string;
  readonly headline: CpiBasePair;
  readonly rent: CpiBasePair;
  readonly yoyPooled: readonly CpiPooledYoyPoint[];
  readonly latestYoy: CpiLatestYoy | null;
  readonly rentYoyPooled: readonly CpiPooledYoyPoint[];
  readonly rentLatestYoy: CpiLatestYoy | null;
}

const YYYYMM_RE = /^(\d{4})(\d{2})$/;

/**
 * 総務省 CPI CSV（2020年基準 / 2025年基準）から
 * 総合（符号 0001）と民営家賃（符号 0047）の月次指数を抽出する。
 *
 * 「総合」は符号 0001 と 0201、「民営家賃」は符号 0047・3000・0230 が併存するため、
 * 見出し行（類・品目）と符号行（類・品目符号）の両方が一致する列のみを採用する。
 */
export function parseCpiHeadlineCsv(
  text: string,
  baseYear: CpiBaseYear,
): Record<CpiHeadlineTargetId, MonthlyPoint[]> {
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

  const colById: Record<CpiHeadlineTargetId, number> = {
    headline: -1,
    rent: -1,
  };

  if (codeCells) {
    for (const target of CPI_HEADLINE_TARGETS) {
      const col = headerCells.findIndex(
        (h, idx) => h === target.name && codeCells![idx] === target.code,
      );
      colById[target.id] = col;
    }
  }

  const maps: Record<CpiHeadlineTargetId, Map<string, number>> = {
    headline: new Map(),
    rent: new Map(),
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

    for (const target of CPI_HEADLINE_TARGETS) {
      const col = colById[target.id];
      if (col < 0 || col >= cells.length) continue;
      const raw = (cells[col] ?? "").trim();
      if (raw === "" || raw === "-" || raw === "***" || raw === "…") continue;
      const val = Number(raw);
      if (!Number.isFinite(val)) continue;
      maps[target.id].set(isoDate, val);
    }
  }

  const out = {} as Record<CpiHeadlineTargetId, MonthlyPoint[]>;
  for (const target of CPI_HEADLINE_TARGETS) {
    out[target.id] = Array.from(maps[target.id].entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, value]) => ({ date, value }));
  }
  return out;
}

/**
 * 2基準の各基準内で算出した前年同月比を日付ごとに結合する（基準の指数は連結しない）。
 * 同一の年月が両基準に存在する場合は 2025年基準を優先する。
 */
export function poolCpiYoy(
  base2020Yoy: readonly MonthlyPoint[],
  base2025Yoy: readonly MonthlyPoint[],
): CpiPooledYoyPoint[] {
  const byDate = new Map<string, CpiPooledYoyPoint>();
  for (const p of base2020Yoy) {
    if (!Number.isFinite(p.value)) continue;
    byDate.set(p.date, { date: p.date, value: p.value, baseYear: 2020 });
  }
  for (const p of base2025Yoy) {
    if (!Number.isFinite(p.value)) continue;
    byDate.set(p.date, { date: p.date, value: p.value, baseYear: 2025 });
  }
  return Array.from(byDate.values()).sort((a, b) =>
    a.date.localeCompare(b.date),
  );
}

export function buildCpiHeadlineData(
  parsed2020: Record<CpiHeadlineTargetId, MonthlyPoint[]> | null,
  parsed2025: Record<CpiHeadlineTargetId, MonthlyPoint[]> | null,
  fetchedAt: string,
): CpiHeadlineData {
  const headlineBase2020 = buildCpiBaseSeries(2020, parsed2020?.headline ?? []);
  const headlineBase2025 = buildCpiBaseSeries(2025, parsed2025?.headline ?? []);
  const rentBase2020 = buildCpiBaseSeries(2020, parsed2020?.rent ?? []);
  const rentBase2025 = buildCpiBaseSeries(2025, parsed2025?.rent ?? []);

  const allSeries = [
    headlineBase2020,
    headlineBase2025,
    rentBase2020,
    rentBase2025,
  ];
  let minDate: string | null = null;
  let maxDate: string | null = null;
  for (const s of allSeries) {
    if (s.from && (minDate === null || s.from < minDate)) minDate = s.from;
    if (s.to && (maxDate === null || s.to > maxDate)) maxDate = s.to;
  }

  if (!minDate || !maxDate) {
    throw new Error("No CPI headline or rent series parsed");
  }

  const yoyPooled = poolCpiYoy(headlineBase2020.yoy, headlineBase2025.yoy);
  const lastHeadline =
    yoyPooled.length > 0 ? yoyPooled[yoyPooled.length - 1] : null;
  const latestYoy: CpiLatestYoy | null = lastHeadline
    ? {
        date: lastHeadline.date,
        valuePct: lastHeadline.value,
        baseYear: lastHeadline.baseYear,
      }
    : null;

  const rentYoyPooled = poolCpiYoy(rentBase2020.yoy, rentBase2025.yoy);
  const lastRent =
    rentYoyPooled.length > 0 ? rentYoyPooled[rentYoyPooled.length - 1] : null;
  const rentLatestYoy: CpiLatestYoy | null = lastRent
    ? {
        date: lastRent.date,
        valuePct: lastRent.value,
        baseYear: lastRent.baseYear,
      }
    : null;

  return {
    source: SOURCE_INFO,
    fetchedAt,
    from: minDate,
    to: maxDate,
    headline: {
      base2020: headlineBase2020,
      base2025: headlineBase2025,
    },
    rent: {
      base2020: rentBase2020,
      base2025: rentBase2025,
    },
    yoyPooled,
    latestYoy,
    rentYoyPooled,
    rentLatestYoy,
  };
}

function parseCpiHeadlineSafe(
  text: string | null,
  baseYear: CpiBaseYear,
): Record<CpiHeadlineTargetId, MonthlyPoint[]> | null {
  if (!text) return null;
  try {
    const parsed = parseCpiHeadlineCsv(text, baseYear);
    const total = parsed.headline.length + parsed.rent.length;
    return total > 0 ? parsed : null;
  } catch {
    return null;
  }
}

export function fetchCpiHeadline(
  now: () => number = Date.now,
): Promise<FetchResult<CpiHeadlineData>> {
  return cached(
    "stat:cpi:headline",
    async () => {
      try {
        const raw = await fetchCpiRawCsvs(now);
        if (!raw.ok) {
          return raw;
        }
        const p20 = parseCpiHeadlineSafe(raw.data.csv2020, 2020);
        const p25 = parseCpiHeadlineSafe(raw.data.csv2025, 2025);
        if (!p20 && !p25) {
          return { ok: false, reason: DECISION_FETCH_FAIL_REASON };
        }
        const fetchedAt = new Date(now()).toISOString();
        const data = buildCpiHeadlineData(p20, p25, fetchedAt);
        return { ok: true, data };
      } catch {
        return { ok: false, reason: DECISION_FETCH_FAIL_REASON };
      }
    },
    now,
  );
}
