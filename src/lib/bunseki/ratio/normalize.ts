/**
 * 単位の違う系列を同じ物差しに乗せる（z スコア・長期パーセンタイル・
 * 下げからの戻り率）。純粋な関数だけ。
 *
 * 為替（円）・金利（%）・家賃（円/㎡）・景況感（DI）は単位も振れ幅も
 * 違うので、そのままでは並べて比べられない。ここの関数はどれも
 * 「その系列自身の過去と比べてどこにいるか」に直す。
 *
 * - z スコアの本体は advanced/changepoint.ts の `standardize`（母分散）。
 *   ここでは日付つきの系列に載せ替えるだけで、計算を写さない
 * - パーセンタイルの本体は decisionStats.ts の `percentileOf`
 *   （同値は中央順位、標本 10 件未満は null）
 *
 * 「長期で見て高い位置」は、その水準が続く・戻るという意味ではない。
 * 位置を示すだけで、先行きの合図として読まないこと。
 */

import { standardize } from "../advanced/changepoint";
import type { DatePoint } from "../correlation";
import { percentileOf } from "../decisionStats";

/** 値が定まらない点を null で持つ日付つきの値 */
export interface NullablePoint {
  readonly date: string;
  readonly value: number | null;
}

function cleanSorted(points: readonly DatePoint[]): DatePoint[] {
  return points
    .filter((p) => Number.isFinite(p.value))
    .slice()
    .sort((a, b) => a.date.localeCompare(b.date));
}

/**
 * 系列全体の平均と標準偏差で z スコアにする。
 * 全部同じ値（標準偏差 0）なら、どの点も平均ちょうどなので 0 を返す
 * （`standardize` の取り決めに従う）。
 */
export function zScoreSeries(points: readonly DatePoint[]): DatePoint[] {
  const sorted = cleanSorted(points);
  const z = standardize(sorted.map((p) => p.value)).values;
  return sorted.map((p, i) => ({ date: p.date, value: z[i] }));
}

/**
 * 直近 window 点だけで測った z スコア（その点を含む）。
 * 窓が埋まらない先頭と、窓の中が全部同じ値のときは null。
 * 長い系列の水準の移り変わりに引きずられないよう、比べる相手を
 * 「最近の自分」に限るときに使う。
 */
export function rollingZScore(
  points: readonly DatePoint[],
  window: number,
): NullablePoint[] {
  const sorted = cleanSorted(points);
  const out: NullablePoint[] = sorted.map((p) => ({
    date: p.date,
    value: null,
  }));
  if (!Number.isInteger(window) || window < 2) return out;
  for (let i = window - 1; i < sorted.length; i++) {
    const slice = sorted.slice(i - window + 1, i + 1).map((p) => p.value);
    const s = standardize(slice);
    if (s.sd === 0) continue;
    out[i] = { date: sorted[i].date, value: s.values[s.values.length - 1] };
  }
  return out;
}

export interface LongRunPosition {
  /** 位置を測った点（既定は最後の点） */
  readonly date: string;
  readonly value: number;
  /** 比べた全期間の中での位置（0〜100。50 が真ん中） */
  readonly percentile: number;
  /** 比べた点の数 */
  readonly n: number;
  /** 比べた期間の最初と最後 */
  readonly from: string;
  readonly to: string;
  readonly min: number;
  readonly max: number;
  readonly median: number;
}

/**
 * 長期パーセンタイル。ある点の値が、系列の全期間（asOf までの全点）の
 * 中でどの位置にあるかを出す。
 *
 * PER・CAPE・配当利回りを 1880 年以来で比べる、のと同じ形を任意の
 * 系列に当てる。asOf より後の点は使わない（後から知った値で過去を
 * 測らない）。標本が 10 点未満なら null。
 */
export function longRunPercentile(
  points: readonly DatePoint[],
  asOf?: string,
): LongRunPosition | null {
  const sorted = cleanSorted(points).filter(
    (p) => asOf === undefined || p.date <= asOf,
  );
  if (sorted.length === 0) return null;
  const last = sorted[sorted.length - 1];
  const values = sorted.map((p) => p.value);
  const res = percentileOf(last.value, values);
  if (!res) return null;
  const asc = [...values].sort((a, b) => a - b);
  const mid = Math.floor(asc.length / 2);
  const median =
    asc.length % 2 === 1 ? asc[mid] : (asc[mid - 1] + asc[mid]) / 2;
  return {
    date: last.date,
    value: last.value,
    percentile: res.percentile,
    n: res.n,
    from: sorted[0].date,
    to: last.date,
    min: asc[0],
    max: asc[asc.length - 1],
    median,
  };
}

/**
 * 各点について「その時点までの全点」の中での位置（拡大窓のパーセンタイル）。
 * 先頭 9 点は標本が足りず null。各点はその時点で分かっていた値だけで
 * 測るので、後の値が過去の位置を書き換えない。
 */
export function expandingPercentile(
  points: readonly DatePoint[],
): NullablePoint[] {
  const sorted = cleanSorted(points);
  const seen: number[] = [];
  return sorted.map((p) => {
    seen.push(p.value);
    const res = percentileOf(p.value, seen);
    return { date: p.date, value: res ? res.percentile : null };
  });
}

export type DropKind = "pct" | "diff";

export interface DrawdownEpisode {
  /** 下げが始まった山 */
  readonly peakDate: string;
  readonly peakValue: number;
  /** 山から次に山を超えるまで（または系列の終わりまで）の最安値 */
  readonly troughDate: string;
  readonly troughValue: number;
  /** 山から谷までの下げ。pct は %（負の数）、diff は値の差（負の数） */
  readonly drop: number;
  /** 山の値に戻った最初の日。系列の終わりまで戻っていなければ null */
  readonly recoveredDate: string | null;
  /** 最後の点の値 */
  readonly lastDate: string;
  readonly lastValue: number;
  /**
   * 戻り率 = (最後の値 − 谷) ÷ (山 − 谷)。0 が谷のまま、1 が山まで戻った。
   * 戻った（recoveredDate がある）区間は 1。
   */
  readonly recoveryRate: number;
}

export interface DrawdownOptions {
  /**
   * これより浅い下げは区間にしない。pct なら %（既定 10）、
   * diff なら値の差（既定 0 = すべて）。正の数で書く
   */
  readonly minDrop?: number;
  /** 下げの測り方（既定 "pct"）。0 や負の値をとる系列（DI・金利差）は "diff" */
  readonly kind?: DropKind;
}

function dropOf(peak: number, trough: number, kind: DropKind): number | null {
  if (kind === "diff") return trough - peak;
  if (peak <= 0) return null;
  return ((trough - peak) / peak) * 100;
}

/**
 * 急落からの戻り率。系列を「山 → 谷 → 山を回復（または終わり）」の
 * 区間に切り、各区間の下げの深さと、どこまで戻ったかを返す。
 *
 * 山は「それまでの最高値」。最高値を更新した時点で前の区間は閉じる。
 * 戻り率は過去の区間どうしを並べて比べるための数で、この先どこまで
 * 戻るかを示すものではない。
 */
export function drawdownEpisodes(
  points: readonly DatePoint[],
  options: DrawdownOptions = {},
): DrawdownEpisode[] {
  const kind = options.kind ?? "pct";
  const minDrop = Math.abs(options.minDrop ?? (kind === "pct" ? 10 : 0));
  const sorted = cleanSorted(points);
  if (sorted.length < 2) return [];

  const episodes: DrawdownEpisode[] = [];
  let peak = sorted[0];
  let trough = sorted[0];

  const close = (recovered: DatePoint | null, last: DatePoint) => {
    if (trough.value >= peak.value) return;
    const drop = dropOf(peak.value, trough.value, kind);
    if (drop === null || Math.abs(drop) < minDrop) return;
    const span = peak.value - trough.value;
    const rate = recovered
      ? 1
      : Math.max(0, Math.min(1, (last.value - trough.value) / span));
    episodes.push({
      peakDate: peak.date,
      peakValue: peak.value,
      troughDate: trough.date,
      troughValue: trough.value,
      drop,
      recoveredDate: recovered ? recovered.date : null,
      lastDate: last.date,
      lastValue: last.value,
      recoveryRate: rate,
    });
  };

  for (let i = 1; i < sorted.length; i++) {
    const p = sorted[i];
    if (p.value >= peak.value) {
      // 山に戻った（または超えた）ので、開いていた区間を閉じる
      close(p, p);
      peak = p;
      trough = p;
    } else if (p.value < trough.value) {
      trough = p;
    }
  }
  close(null, sorted[sorted.length - 1]);
  return episodes;
}
