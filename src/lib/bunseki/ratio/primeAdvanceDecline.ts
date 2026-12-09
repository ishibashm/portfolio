/**
 * 東証プライムの騰落レシオ（25 日）。純粋な関数だけ。
 *
 * **本人（サイトの持ち主）だけに出す。**データ源の J-Quants（個人利用）の
 * 規約が、分析結果を第三者へ継続的に公開することを禁じているため
 * （2026-12-09 の本人の決定）。公開の「上がった指標の割合」とは別もの。
 *
 * 式:
 *   騰落レシオ(25日) = 直近 25 営業日の値上がり銘柄数の合計
 *                    ÷ 同じ 25 営業日の値下がり銘柄数の合計 × 100
 * - 値上がり・値下がりは、銘柄ごとに当日の終値と前営業日の終値を比べる
 * - 変わらずは分子にも分母にも入れない
 * - どちらかの日の価格が Null（取引なし）の銘柄は、その日は数えない
 * - 比そのものは ratio/breadth の `advanceDeclineRatio`（唯一の実装）。
 *   25 日に満たない・値下がりの合計が 0 のときは null
 *
 * **調整後終値（AdjC）を使う。**未調整の終値（C）だと、株式分割の日に
 * 株価が分割比だけ下がって見え（1:2 なら半値）、実際には値下がりして
 * いない銘柄を値下がりに数える。AdjC は分割・併合をさかのぼって調整した
 * 値なので、前日との比較が分割をまたいでも正しい。普通配当の権利落ちは
 * AdjC でも調整されない（J-Quants の調整係数は分割・併合のため）ので、
 * 権利落ち日の値下がりはそのまま数える。これは取引所の前日比と同じ扱い。
 * AdjC が無い（Null）行は、取引なしとして数えない（C で補わない。
 * 補うと分割の日だけ別の物差しが混ざる）。
 *
 * 銘柄の区分（プライムかどうか）は、計算する日の上場銘柄一覧 1 回分で決める。
 * 25 日の途中で区分が変わった銘柄は、その 1 回分の区分で扱う（日ごとに
 * 一覧を引くと API の回数が 25 倍になるため。差は数銘柄の出入り）。
 */

import { advanceDeclineRatio, type BreadthCount } from "./breadth";

export const ADR_WINDOW_DAYS = 25;

/** 東証プライムの市場区分コード（J-Quants V2 上場銘柄情報の Mkt） */
export const PRIME_MARKET_CODE = "0111";

/** 日足のうち、この計算が読む項目だけ（J-Quants V2 /equities/bars/daily） */
export interface DailyBarRow {
  readonly Date: string;
  readonly Code: string;
  /** 終値（未調整）。取引なしは null */
  readonly C: number | null;
  /** 調整後終値。取引なしは null */
  readonly AdjC: number | null;
}

/** 上場銘柄情報のうち、この計算が読む項目だけ（/equities/master） */
export interface MasterRow {
  readonly Code: string;
  /** 市場区分コード。プライムは "0111" */
  readonly Mkt: string;
}

/** 1 営業日ぶんの日足 */
export interface TradingDayBars {
  readonly date: string;
  readonly bars: readonly DailyBarRow[];
}

export interface PrimeAdvanceDeclineResult {
  /** いまの値（最新の営業日）。25 日に満たない・分母が 0 なら null */
  readonly latest: { readonly date: string; readonly value: number | null };
  /** 営業日ごとの値上がり・値下がり・変わらずの数（古い順） */
  readonly counts: readonly BreadthCount[];
  /** 営業日ごとの 25 日騰落レシオ（古い順） */
  readonly series: readonly {
    readonly date: string;
    readonly value: number | null;
  }[];
  /** 数えた対象（プライム）の銘柄数 */
  readonly primeCodes: number;
}

/** 上場銘柄一覧からプライムの銘柄コードだけを取り出す */
export function primeCodesOf(master: readonly MasterRow[]): Set<string> {
  const out = new Set<string>();
  for (const row of master) {
    if (row.Mkt === PRIME_MARKET_CODE) out.add(row.Code);
  }
  return out;
}

function closeByCode(
  bars: readonly DailyBarRow[],
  codes: ReadonlySet<string>,
): Map<string, number> {
  const out = new Map<string, number>();
  for (const b of bars) {
    if (!codes.has(b.Code)) continue;
    const v = b.AdjC;
    if (v === null || !Number.isFinite(v)) continue;
    out.set(b.Code, v);
  }
  return out;
}

/**
 * 営業日ごとの値上がり・値下がり・変わらずを数える。
 * 最初の営業日は比べる前日が無いので数えない（返す件数は日数 − 1）。
 */
export function countAdvancesDeclines(
  days: readonly TradingDayBars[],
  codes: ReadonlySet<string>,
): BreadthCount[] {
  const sorted = [...days].sort((a, b) => a.date.localeCompare(b.date));
  const out: BreadthCount[] = [];
  let prev: Map<string, number> | null = null;
  for (const day of sorted) {
    const cur = closeByCode(day.bars, codes);
    if (prev) {
      let advances = 0;
      let declines = 0;
      let unchanged = 0;
      for (const [code, close] of cur) {
        const before = prev.get(code);
        if (before === undefined) continue; // 前営業日が取引なし
        if (close > before) advances += 1;
        else if (close < before) declines += 1;
        else unchanged += 1;
      }
      out.push({ date: day.date, advances, declines, unchanged });
    }
    prev = cur;
  }
  return out;
}

/**
 * 日足（26 営業日以上あると最新日に値が出る）とプライムの銘柄から、
 * 25 日騰落レシオを出す。
 */
export function primeAdvanceDecline(
  days: readonly TradingDayBars[],
  master: readonly MasterRow[],
  window: number = ADR_WINDOW_DAYS,
): PrimeAdvanceDeclineResult | null {
  const codes = primeCodesOf(master);
  const counts = countAdvancesDeclines(days, codes);
  if (counts.length === 0) return null;
  const series = advanceDeclineRatio(counts, window);
  const last = series[series.length - 1];
  return {
    latest: { date: last.date, value: last.value },
    counts,
    series,
    primeCodes: codes.size,
  };
}
