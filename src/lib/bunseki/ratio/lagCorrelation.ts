/**
 * ずらし相関（ラグ相関）。2 本の系列を期ごとにそろえ、片方を k 期ずらして
 * ピアソン相関を取る。純粋な関数だけ。
 *
 * 相関係数・p 値・多重比較の補正は既存の実装を使う（写さない）。
 * - `pearson` / `pValueForR` … correlation.ts
 * - `benjaminiHochberg` … fdr.ts
 *
 * 読み方の注意（画面に出すときも同じことを書く）:
 * - ずらして相関が強く出ても、片方がもう片方を動かしている証拠ではない。
 *   両方を動かす第 3 の要因や、たまたまの一致でも同じ数字になる
 * - ずらし幅をいくつも試すほど、偶然に強い値が混ざる。だから全ずらし幅を
 *   まとめて BH 法で補正した q 値も返す
 * - 水準どうし（"level"）は、両方が時間とともに伸びるだけで高く出る。
 *   既定は変化どうし（"diff"）
 */

import { pearson, pValueForR, type DatePoint } from "../correlation";
import { benjaminiHochberg, DEFAULT_FDR_Q } from "../fdr";

export type LagPeriod = "day" | "month";
export type LagTransform = "level" | "diff" | "pct";

export interface LagCorrelationOptions {
  /** そろえる期（既定 "month"）。日次の系列は期末値に畳む */
  readonly period?: LagPeriod;
  /** 試すずらし幅の最大（既定 12）。−maxLag〜+maxLag を試す */
  readonly maxLag?: number;
  /** 何どうしの相関を取るか（既定 "diff"） */
  readonly transform?: LagTransform;
  /** 組の数がこれ未満のずらし幅は r を出さない（既定 12） */
  readonly minN?: number;
  /** BH 法の偽発見率（既定 0.05） */
  readonly q?: number;
}

export interface LagCell {
  /**
   * ずらし幅。a の t 期と b の t+lag 期を組にする。
   * 正なら「a の動きの lag 期あとに b が並ぶ」組み合わせ。
   */
  readonly lag: number;
  readonly r: number | null;
  readonly n: number;
  readonly p: number | null;
  /** 全ずらし幅をまとめて BH 補正した q 値。r が無いずらし幅は null */
  readonly q: number | null;
  /** q 値が偽発見率以下か */
  readonly significant: boolean;
}

export interface LagCorrelationResult {
  readonly period: LagPeriod;
  readonly transform: LagTransform;
  readonly cells: readonly LagCell[];
  /** |r| が最も大きいずらし幅。r が 1 つも出なければ null */
  readonly strongest: LagCell | null;
}

function periodKey(date: string, period: LagPeriod): string {
  return period === "month" ? date.slice(0, 7) : date.slice(0, 10);
}

/** 期の鍵を k 期ずらす。月は YYYY-MM、日は YYYY-MM-DD（暦日で数える） */
export function shiftPeriodKey(
  key: string,
  k: number,
  period: LagPeriod,
): string {
  const y = Number(key.slice(0, 4));
  const m = Number(key.slice(5, 7));
  if (period === "month") {
    const idx = y * 12 + (m - 1) + k;
    const ny = Math.floor(idx / 12);
    const nm = idx - ny * 12 + 1;
    return `${String(ny).padStart(4, "0")}-${String(nm).padStart(2, "0")}`;
  }
  const d = Number(key.slice(8, 10));
  const t = new Date(Date.UTC(y, m - 1, d + k));
  return t.toISOString().slice(0, 10);
}

/**
 * 期末値に畳み、transform に従って期ごとの値にする。
 * 変化は「その系列で 1 つ前に値がある期」との差（間が飛んでいれば
 * 飛んだぶんの変化になる）。pct で前の値が 0 の期は捨てる。
 */
export function toPeriodValues(
  points: readonly DatePoint[],
  period: LagPeriod,
  transform: LagTransform,
): Map<string, number> {
  const sorted = points
    .filter((p) => Number.isFinite(p.value))
    .slice()
    .sort((a, b) => a.date.localeCompare(b.date));
  const last = new Map<string, number>();
  for (const p of sorted) last.set(periodKey(p.date, period), p.value);
  const entries = Array.from(last, ([key, value]) => ({ key, value })).sort(
    (x, y) => x.key.localeCompare(y.key),
  );

  const out = new Map<string, number>();
  if (transform === "level") {
    for (const e of entries) out.set(e.key, e.value);
    return out;
  }
  for (let i = 1; i < entries.length; i++) {
    const prev = entries[i - 1].value;
    const cur = entries[i];
    if (transform === "diff") out.set(cur.key, cur.value - prev);
    else if (prev !== 0) out.set(cur.key, ((cur.value - prev) / prev) * 100);
  }
  return out;
}

/**
 * ずらし相関を −maxLag〜+maxLag で取る。
 * 返す cells は lag の昇順。
 */
export function lagCorrelation(
  a: readonly DatePoint[],
  b: readonly DatePoint[],
  options: LagCorrelationOptions = {},
): LagCorrelationResult {
  const period = options.period ?? "month";
  const transform = options.transform ?? "diff";
  const maxLag = Math.max(0, Math.floor(options.maxLag ?? 12));
  const minN = Math.max(3, Math.floor(options.minN ?? 12));
  const fdrQ = options.q ?? DEFAULT_FDR_Q;

  const av = toPeriodValues(a, period, transform);
  const bv = toPeriodValues(b, period, transform);

  const raw: { lag: number; r: number | null; n: number; p: number | null }[] =
    [];
  for (let lag = -maxLag; lag <= maxLag; lag++) {
    const xs: number[] = [];
    const ys: number[] = [];
    for (const [key, x] of av) {
      const y = bv.get(shiftPeriodKey(key, lag, period));
      if (y === undefined) continue;
      xs.push(x);
      ys.push(y);
    }
    const n = xs.length;
    const r = n >= minN ? pearson(xs, ys) : null;
    const p = r === null ? null : pValueForR(r, n);
    raw.push({ lag, r, n, p });
  }

  const tested = raw
    .map((c, i) => ({ i, p: c.p }))
    .filter((x): x is { i: number; p: number } => x.p !== null);
  const bh = benjaminiHochberg(
    tested.map((x) => x.p),
    fdrQ,
  );
  const qByIndex = new Map<number, number>();
  tested.forEach((x, j) => qByIndex.set(x.i, bh.adjustedQ[j]));

  const cells: LagCell[] = raw.map((c, i) => {
    const q = qByIndex.get(i) ?? null;
    return { ...c, q, significant: q !== null && q <= fdrQ };
  });

  let strongest: LagCell | null = null;
  let strongestAbs = -1;
  for (const c of cells) {
    if (c.r === null) continue;
    const abs = Math.abs(c.r);
    if (
      abs > strongestAbs ||
      // 同じ強さならずらし幅の小さい方（0 に近い方）を採る
      (abs === strongestAbs &&
        strongest !== null &&
        Math.abs(c.lag) < Math.abs(strongest.lag))
    ) {
      strongest = c;
      strongestAbs = abs;
    }
  }

  return { period, transform, cells, strongest };
}
