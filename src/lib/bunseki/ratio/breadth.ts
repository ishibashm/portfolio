/**
 * 上がった数・下がった数を数える関数。純粋な関数だけ。
 *
 * 数える相手は 2 通りあり、**名前を分けている**（2026-12-09 の本人の決定）。
 *
 * - **上がった指標の割合**（公開）… 並べたサイトの指標のうち、前の期より
 *   上がった本数の割合。`breadthFromSeries` で数え、`advanceShare` で割合に
 *   する。騰落レシオの考え方を応用したもので、**東証の銘柄から数える本物の
 *   騰落レシオではない。**画面でも「騰落レシオ」とは呼ばない
 * - **騰落レシオ**（本人だけ）… 東証プライムの銘柄の値上がり数 ÷ 値下がり数。
 *   銘柄ごとの数え上げは本人だけに出す側が持ち、比は下の `advanceDeclineRatio`
 *
 * 型や関数の英語名（`BreadthCount` など）は、どちらにも使う数え上げの器
 * なので変えていない。
 *
 * 数えるだけで、良い・悪いの向きは付けない（金利の上昇も家賃の上昇も
 * 「上がった 1 本」）。値の高低を売買や行動の合図として読まないこと。
 *
 * Wilder 平滑の RSI は chart/indicators.ts の `rsi` が唯一の実装。ここの
 * `upShareRatio` は平滑しない単純和の版（Cutler 型）で、上の比と同じ
 * 「N 期の窓で数える」形にそろえてある。
 */

import type { DatePoint } from "../correlation";

/** ある期の、上がった数・下がった数・変わらなかった数 */
export interface BreadthCount {
  /** 期の鍵。日なら YYYY-MM-DD、月なら YYYY-MM */
  readonly date: string;
  readonly advances: number;
  readonly declines: number;
  readonly unchanged: number;
}

/** 窓で計算した比率。窓が埋まらない・分母が 0 のときは null */
export interface RatioPoint {
  readonly date: string;
  readonly value: number | null;
}

export type BreadthPeriod = "day" | "month";

export interface BreadthOptions {
  /** 期の単位（既定 "month"）。日次の系列も月に畳んでから数える */
  readonly period?: BreadthPeriod;
  /**
   * 変化の絶対値がこれ以下なら「変わらず」に数える（既定 0）。
   * 単位は各系列の値そのもの。系列ごとに単位が違うので、比べたいときは
   * 先に z スコアなどで正規化した系列を渡す。
   */
  readonly epsilon?: number;
}

function isValidWindow(n: number): boolean {
  return Number.isInteger(n) && n >= 1;
}

function periodKey(date: string, period: BreadthPeriod): string {
  return period === "month" ? date.slice(0, 7) : date.slice(0, 10);
}

/** 期ごとの最後の値（期末値）に畳む。鍵の昇順で返す */
function lastValuePerPeriod(
  points: readonly DatePoint[],
  period: BreadthPeriod,
): { key: string; value: number }[] {
  const sorted = points
    .filter((p) => Number.isFinite(p.value))
    .slice()
    .sort((a, b) => a.date.localeCompare(b.date));
  const byKey = new Map<string, number>();
  for (const p of sorted) byKey.set(periodKey(p.date, period), p.value);
  return Array.from(byKey, ([key, value]) => ({ key, value })).sort((a, b) =>
    a.key.localeCompare(b.key),
  );
}

/**
 * 複数の系列から、期ごとに上がった本数・下がった本数を数える
 * （公開の「上がった指標の割合」の元）。
 *
 * 各系列を期末値に畳み、**その系列で 1 つ前に値がある期**との差で
 * 上がった・下がった・変わらずを 1 票ずつ数える。期が飛んでいる系列
 * （四半期・年次）は、飛んだ先の期にまとめて 1 票入る。
 * どの系列も票を入れなかった期は返さない。
 */
export function breadthFromSeries(
  series: readonly (readonly DatePoint[])[],
  options: BreadthOptions = {},
): BreadthCount[] {
  const period = options.period ?? "month";
  const epsilon = Math.max(0, options.epsilon ?? 0);
  const tally = new Map<
    string,
    { advances: number; declines: number; unchanged: number }
  >();

  for (const points of series) {
    const collapsed = lastValuePerPeriod(points, period);
    for (let i = 1; i < collapsed.length; i++) {
      const diff = collapsed[i].value - collapsed[i - 1].value;
      const key = collapsed[i].key;
      const t = tally.get(key) ?? { advances: 0, declines: 0, unchanged: 0 };
      if (diff > epsilon) t.advances += 1;
      else if (diff < -epsilon) t.declines += 1;
      else t.unchanged += 1;
      tally.set(key, t);
    }
  }

  return Array.from(tally, ([date, t]) => ({ date, ...t })).sort((a, b) =>
    a.date.localeCompare(b.date),
  );
}

/**
 * N 期の上昇数 ÷ 下降数（%）＝ 直近 n 期の上昇数の合計 ÷ 下降数の合計 × 100。
 * 東証の銘柄の数を渡せば騰落レシオになる（本人だけに出す側が使う）。
 *
 * 先頭 n-1 期は窓が埋まらないので null。下降数の合計が 0 の窓も、
 * 比が定まらないので null にする（無限大や 0 で埋めない）。
 * 100 が「上がった数と下がった数が同じ」。
 */
export function advanceDeclineRatio(
  counts: readonly BreadthCount[],
  n: number,
): RatioPoint[] {
  const sorted = [...counts].sort((a, b) => a.date.localeCompare(b.date));
  if (!isValidWindow(n))
    return sorted.map((c) => ({ date: c.date, value: null }));

  const out: RatioPoint[] = [];
  let adv = 0;
  let dec = 0;
  for (let i = 0; i < sorted.length; i++) {
    adv += sorted[i].advances;
    dec += sorted[i].declines;
    if (i >= n) {
      adv -= sorted[i - n].advances;
      dec -= sorted[i - n].declines;
    }
    const filled = i >= n - 1;
    out.push({
      date: sorted[i].date,
      value: filled && dec > 0 ? (adv / dec) * 100 : null,
    });
  }
  return out;
}

/**
 * 上昇数 − 下降数の累積 ＝ (上昇数 − 下降数) を先頭から足し続けた値。
 *
 * 水準そのものに意味は無く（どこから足し始めたかで変わる）、
 * 向きと、他の系列とずれる時期を見るためのもの。
 */
export function advanceDeclineLine(
  counts: readonly BreadthCount[],
): DatePoint[] {
  const sorted = [...counts].sort((a, b) => a.date.localeCompare(b.date));
  const out: DatePoint[] = [];
  let acc = 0;
  for (const c of sorted) {
    acc += c.advances - c.declines;
    out.push({ date: c.date, value: acc });
  }
  return out;
}

/**
 * 期ごとの、参加した指標のうち上がった割合（%）＝ 公開の「上がった指標の割合」。
 * 票が 0 の期は null
 */
export function advanceShare(counts: readonly BreadthCount[]): RatioPoint[] {
  return [...counts]
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((c) => {
      const total = c.advances + c.declines + c.unchanged;
      return {
        date: c.date,
        value: total > 0 ? (c.advances / total) * 100 : null,
      };
    });
}

export type UpShareKind = "magnitude" | "count";

/**
 * RSI 型の比率（%）。1 本の系列について、直近 n 回の変化のうち
 * 上げの占める割合を出す。
 *
 * - "magnitude"（既定）… 上げ幅の合計 ÷ (上げ幅 + 下げ幅の合計) × 100。
 *   平滑しない RSI（Cutler 型）
 * - "count" … 上がった回数 ÷ (上がった + 下がった回数) × 100
 *
 * 0〜100 に収まる。最初の n 点（変化が n 個そろうまで）と、窓の中で
 * 一度も動かなかったときは null。70・30 などの境目に言葉を付けるのは
 * 呼ぶ側の仕事で、ここでは数だけ返す。
 */
export function upShareRatio(
  points: readonly DatePoint[],
  n: number,
  kind: UpShareKind = "magnitude",
): RatioPoint[] {
  const sorted = points
    .filter((p) => Number.isFinite(p.value))
    .slice()
    .sort((a, b) => a.date.localeCompare(b.date));
  const out: RatioPoint[] = sorted.map((p) => ({ date: p.date, value: null }));
  if (!isValidWindow(n) || sorted.length <= n) return out;

  const ups: number[] = [0];
  const downs: number[] = [0];
  for (let i = 1; i < sorted.length; i++) {
    const d = sorted[i].value - sorted[i - 1].value;
    if (kind === "count") {
      ups.push(d > 0 ? 1 : 0);
      downs.push(d < 0 ? 1 : 0);
    } else {
      ups.push(d > 0 ? d : 0);
      downs.push(d < 0 ? -d : 0);
    }
  }

  // 窓ごとに足し直す（引き算で持ち回すと、動きの無い窓に丸め誤差が残って
  // null になるべき所が値を持つ）。窓は数十なので費用は問題にならない。
  for (let i = n; i < sorted.length; i++) {
    let up = 0;
    let down = 0;
    for (let j = i - n + 1; j <= i; j++) {
      up += ups[j];
      down += downs[j];
    }
    const total = up + down;
    out[i] = {
      date: sorted[i].date,
      value: total > 0 ? Math.max(0, Math.min(100, (up / total) * 100)) : null,
    };
  }
  return out;
}
