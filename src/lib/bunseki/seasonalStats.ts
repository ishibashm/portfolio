import type { Obs } from "./marketTypes";

export interface MonthStat {
  month: number /* 1..12 */;
  n: number;
  meanPct: number;
  medianPct: number;
  positive: number /* count of years with change > 0 */;
}

export interface MonthlySeasonality {
  fromYear: number;
  toYear: number;
  months: MonthStat[] /* 12 items */;
  latestDate: string;
}

export interface TurnOfMonthBucket {
  n: number;
  meanPct: number;
  upShare: number;
}

export interface TurnOfMonthStats {
  fromYear: number;
  toYear: number;
  turn: TurnOfMonthBucket;
  other: TurnOfMonthBucket;
  definition: string;
}

const TURN_OF_MONTH_DEFINITION =
  "各月の最終営業日と翌月の最初の3営業日（FRBの公表日ベース）を月末月初、それ以外を通常日として、前営業日比の平均を比べた";

function ymKey(year: number, month: number): string {
  return `${year}-${String(month).padStart(2, "0")}`;
}

function mean(xs: readonly number[]): number {
  let sum = 0;
  for (const x of xs) sum += x;
  return sum / xs.length;
}

function median(xs: readonly number[]): number {
  const sorted = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) {
    return sorted[mid];
  }
  return (sorted[mid - 1] + sorted[mid]) / 2;
}

export function monthlySeasonality(
  obs: readonly Obs[],
  years = 20,
): MonthlySeasonality | null {
  if (obs.length === 0 || years < 1) return null;

  const latestDate = obs[obs.length - 1].date;
  const toYear = Number(latestDate.slice(0, 4)) - 1;
  const fromYear = toYear - years + 1;

  const lastByYm = new Map<string, number>();
  for (const o of obs) {
    lastByYm.set(o.date.slice(0, 7), o.value);
  }

  const months: MonthStat[] = [];
  for (let m = 1; m <= 12; m++) {
    const changes: number[] = [];
    for (let y = fromYear; y <= toYear; y++) {
      const prevYear = m === 1 ? y - 1 : y;
      const prevMonth = m === 1 ? 12 : m - 1;
      const base = lastByYm.get(ymKey(prevYear, prevMonth));
      const end = lastByYm.get(ymKey(y, m));
      if (base === undefined || end === undefined || base === 0) continue;
      changes.push((end / base - 1) * 100);
    }

    if (changes.length < 10) return null;

    let positive = 0;
    for (const c of changes) {
      if (c > 0) positive += 1;
    }

    months.push({
      month: m,
      n: changes.length,
      meanPct: mean(changes),
      medianPct: median(changes),
      positive,
    });
  }

  return {
    fromYear,
    toYear,
    months,
    latestDate,
  };
}

function summarizeBucket(returns: readonly number[]): TurnOfMonthBucket {
  let up = 0;
  for (const r of returns) {
    if (r > 0) up += 1;
  }
  return {
    n: returns.length,
    meanPct: mean(returns),
    upShare: up / returns.length,
  };
}

export function turnOfMonthStats(
  obs: readonly Obs[],
  years = 20,
): TurnOfMonthStats | null {
  if (obs.length < 2 || years < 1) return null;

  const latestDate = obs[obs.length - 1].date;
  const toYear = Number(latestDate.slice(0, 4)) - 1;
  const fromYear = toYear - years + 1;

  const turnReturns: number[] = [];
  const otherReturns: number[] = [];

  let currentYm = "";
  let posInMonth = 0;

  for (let i = 0; i < obs.length; i++) {
    const ym = obs[i].date.slice(0, 7);
    if (ym !== currentYm) {
      currentYm = ym;
      posInMonth = 1;
    } else {
      posInMonth += 1;
    }

    if (i === 0) continue;

    const year = Number(obs[i].date.slice(0, 4));
    if (year < fromYear || year > toYear) continue;

    const prev = obs[i - 1].value;
    if (prev === 0) continue;

    const r = (obs[i].value / prev - 1) * 100;
    const isLastOfMonth =
      i === obs.length - 1 || obs[i + 1].date.slice(0, 7) !== ym;
    const isTurn = isLastOfMonth || posInMonth <= 3;

    if (isTurn) {
      turnReturns.push(r);
    } else {
      otherReturns.push(r);
    }
  }

  if (turnReturns.length === 0 || otherReturns.length === 0) return null;

  return {
    fromYear,
    toYear,
    turn: summarizeBucket(turnReturns),
    other: summarizeBucket(otherReturns),
    definition: TURN_OF_MONTH_DEFINITION,
  };
}
