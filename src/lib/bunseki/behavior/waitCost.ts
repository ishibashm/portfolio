export type WaitCostState = "ok" | "deflation" | "unavailable";

export interface WaitCostInput {
  readonly amountYen?: number;
  readonly yoyPct: number | null | undefined;
}

export interface WaitCostResult {
  readonly state: WaitCostState;
  readonly amountYen: number;
  readonly yoyPct: number | null;
  readonly monthlyPct: number | null;
  readonly deltaYen: number | null;
  readonly word: string;
}

const DEFAULT_AMOUNT_YEN = 300_000;
const UNAVAILABLE_TEXT = "取得できませんでした";

function formatAmountYen(amountYen: number): string {
  if (amountYen >= 10_000 && amountYen % 10_000 === 0) {
    return `${(amountYen / 10_000).toLocaleString("en-US")}万円`;
  }
  return `${Math.round(amountYen).toLocaleString("en-US")}円`;
}

/**
 * 過去1年の物価上昇率（年率 π = yoyPct / 100）から、
 * 月率 = (1 + π)^(1/12) − 1 を用いて1か月あたりの支出差（百円単位に丸め）を算出する。
 */
export function waitCost(input: WaitCostInput): WaitCostResult {
  const amountYen = input.amountYen ?? DEFAULT_AMOUNT_YEN;
  const yoyPct = input.yoyPct;

  if (
    !Number.isFinite(amountYen) ||
    amountYen <= 0 ||
    yoyPct === null ||
    yoyPct === undefined ||
    !Number.isFinite(yoyPct)
  ) {
    return {
      state: "unavailable",
      amountYen:
        Number.isFinite(amountYen) && amountYen > 0
          ? amountYen
          : DEFAULT_AMOUNT_YEN,
      yoyPct: null,
      monthlyPct: null,
      deltaYen: null,
      word: UNAVAILABLE_TEXT,
    };
  }

  const pi = yoyPct / 100;
  if (pi <= 0) {
    const monthlyPct = 1 + pi > 0 ? (Math.pow(1 + pi, 1 / 12) - 1) * 100 : null;
    return {
      state: "deflation",
      amountYen,
      yoyPct,
      monthlyPct: monthlyPct === 0 ? 0 : monthlyPct,
      deltaYen: 0,
      word:
        pi < 0
          ? "過去1年は物価が下がっていたので、待つコストは出ません"
          : "過去1年は物価が横ばいだったので、待つコストは出ません",
    };
  }

  const monthlyRate = Math.pow(1 + pi, 1 / 12) - 1;
  const monthlyPct = monthlyRate * 100;
  const rawDelta = amountYen * monthlyRate;
  const deltaYen = Math.round(rawDelta / 100) * 100;
  const amountLabel = formatAmountYen(amountYen);

  const deltaLabel =
    deltaYen === 0 ? "100円未満" : `約+${deltaYen.toLocaleString("en-US")}円`;

  return {
    state: "ok",
    amountYen,
    yoyPct,
    monthlyPct,
    deltaYen,
    word: `過去1年の物価の動きを当てはめると、${amountLabel}の品物は1か月で${deltaLabel}の目安（待つほど高くなる、とは限りません）`,
  };
}
