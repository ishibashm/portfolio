import type { CotCode, CotRow, Obs } from "./marketTypes";

export const CP_ANX_W_WINDOW = 156;
export const CP_ANX_W_WEIGHT = 1 / 3;

export const CP_ANX_W_CONTRACTS: readonly { code: CotCode; label: string }[] = [
  { code: "1170E1", label: "VIX先物" },
  { code: "13874A", label: "E-mini S&P 500先物" },
  { code: "097741", label: "日本円先物" },
];

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const MS_PER_WEEK = 7 * MS_PER_DAY;

function parseIsoDateUtc(dateStr: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const ms = Date.UTC(y, mo - 1, d);
  const dt = new Date(ms);
  if (
    dt.getUTCFullYear() !== y ||
    dt.getUTCMonth() !== mo - 1 ||
    dt.getUTCDate() !== d
  ) {
    return null;
  }
  return ms;
}

function formatIsoDateUtc(ms: number): string {
  const dt = new Date(ms);
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const d = String(dt.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function netRatio(row: CotRow): number | null {
  if (row.oi <= 0) return null;
  return (row.long - row.short) / row.oi;
}

/** 建玉の行を純建玉比率（%）の観測列にする。建玉 0 の週は飛ばす。 */
export function cotRowsToPctPoints(rows: readonly CotRow[]): Obs[] {
  const out: Obs[] = [];
  for (const row of rows) {
    const r = netRatio(row);
    if (r === null) continue;
    out.push({ date: row.date, value: r * 100 });
  }
  return out;
}

export function contractScore(
  rows: readonly CotRow[],
  endDate: string,
): null | {
  date: string;
  long: number;
  short: number;
  oi: number;
  r: number;
  median: number;
  d: number;
  below: number;
  equal: number;
  p: number;
} {
  const endMs = parseIsoDateUtc(endDate);
  if (endMs === null) return null;

  const byDate = new Map<string, CotRow>();
  for (const row of rows) {
    byDate.set(row.date, row);
  }

  const ratios: number[] = [];
  let endRow: CotRow | undefined;

  for (let i = CP_ANX_W_WINDOW - 1; i >= 0; i--) {
    const targetMs = endMs - i * MS_PER_WEEK;
    const row =
      byDate.get(formatIsoDateUtc(targetMs)) ??
      (i > 0
        ? (byDate.get(formatIsoDateUtc(targetMs - MS_PER_DAY)) ??
          byDate.get(formatIsoDateUtc(targetMs + MS_PER_DAY)))
        : undefined);
    if (!row) return null;
    const r = netRatio(row);
    if (r === null) return null;
    ratios.push(r);
    if (i === 0) {
      endRow = row;
    }
  }

  if (!endRow) return null;

  const sorted = [...ratios].sort((a, b) => a - b);
  const mid = CP_ANX_W_WINDOW / 2;
  const median = (sorted[mid - 1] + sorted[mid]) / 2;

  const deviations = ratios.map((r) => Math.abs(r - median));
  const d = deviations[deviations.length - 1];

  let below = 0;
  let equal = 0;
  for (const du of deviations) {
    if (du < d) below++;
    else if (du === d) equal++;
  }

  const p = (100 * (below + 0.5 * equal)) / CP_ANX_W_WINDOW;

  return {
    date: endDate,
    long: endRow.long,
    short: endRow.short,
    oi: endRow.oi,
    r: ratios[ratios.length - 1],
    median,
    d,
    below,
    equal,
    p,
  };
}

export function cpAnxW(
  rowsByCode: Record<CotCode, CotRow[]>,
  endDate: string,
): null | {
  date: string;
  value: number;
  contracts: {
    code: CotCode;
    label: string;
    score: NonNullable<ReturnType<typeof contractScore>>;
    weight: number;
    contribution: number;
  }[];
} {
  const contracts: {
    code: CotCode;
    label: string;
    score: NonNullable<ReturnType<typeof contractScore>>;
    weight: number;
    contribution: number;
  }[] = [];

  for (const { code, label } of CP_ANX_W_CONTRACTS) {
    const score = contractScore(rowsByCode[code], endDate);
    if (!score) return null;
    contracts.push({
      code,
      label,
      score,
      weight: CP_ANX_W_WEIGHT,
      contribution: score.p * CP_ANX_W_WEIGHT,
    });
  }

  const value =
    contracts.reduce((acc, c) => acc + c.score.p, 0) / contracts.length;

  return {
    date: endDate,
    value,
    contracts,
  };
}

export function cpAnxWSeries(
  rowsByCode: Record<CotCode, CotRow[]>,
  count: number,
): { date: string; value: number }[] {
  if (count <= 0) return [];

  const dateSets = CP_ANX_W_CONTRACTS.map(
    ({ code }) => new Set(rowsByCode[code].map((r) => r.date)),
  );
  const commonDates = Array.from(dateSets[0])
    .filter((d) => dateSets[1].has(d) && dateSets[2].has(d))
    .sort((a, b) => a.localeCompare(b));

  const targetDates = commonDates.slice(-count);
  const result: { date: string; value: number }[] = [];
  for (const date of targetDates) {
    const point = cpAnxW(rowsByCode, date);
    if (point) {
      result.push({ date: point.date, value: point.value });
    }
  }
  return result;
}

export function formatOneDecimal(n: number): string {
  const sign = n < 0 ? -1 : 1;
  const rounded = (sign * Math.round(Math.abs(n) * 10 + 1e-9)) / 10;
  return rounded.toFixed(1);
}
