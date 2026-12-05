export type HalfLifeState = "ok" | "deflation" | "unavailable";

export interface MoneyHalfLifeResult {
  readonly state: HalfLifeState;
  readonly years: number | null;
  readonly yoyPct: number | null;
  readonly word: string;
}

const UNAVAILABLE_TEXT = "取得できませんでした";
const MAX_DISPLAY_YEARS = 100;

/**
 * 総合 CPI の前年同月比（%）から、1万円の買う力が半分になるまでの年数（半減期）を算出する。
 * 年率 π = yoyPct / 100 > 0 のとき years = ln(2) / ln(1 + π) を 0.1 年単位で丸める。
 */
export function moneyHalfLife(
  yoyPct: number | null | undefined,
): MoneyHalfLifeResult {
  if (yoyPct === null || yoyPct === undefined || !Number.isFinite(yoyPct)) {
    return {
      state: "unavailable",
      years: null,
      yoyPct: null,
      word: UNAVAILABLE_TEXT,
    };
  }

  const pi = yoyPct / 100;
  if (pi <= 0) {
    return {
      state: "deflation",
      years: null,
      yoyPct,
      word:
        pi < 0
          ? "いまは目減りしていない（物価が下がっている）"
          : "いまは目減りしていない（物価は前年と同じ水準）",
    };
  }

  const denom = Math.log1p(pi);
  const rawYears = denom > 0 ? Math.LN2 / denom : Number.POSITIVE_INFINITY;
  const years = Number.isFinite(rawYears)
    ? Math.round(rawYears * 10) / 10
    : Number.POSITIVE_INFINITY;

  const spanText =
    !Number.isFinite(years) || years >= MAX_DISPLAY_YEARS
      ? "100年以上"
      : years < 0.1
        ? "0.1年未満"
        : `約${years.toFixed(1)}年`;

  const yoyText = `+${yoyPct.toFixed(1)}%`;

  return {
    state: "ok",
    years: Number.isFinite(years) ? years : null,
    yoyPct,
    word: `いまの物価の動きが続いた場合、1万円の買う力が半分になるまで${spanText}（過去1年の物価上昇率 ${yoyText}の目安）。お金の価値も時間で目減りします`,
  };
}
