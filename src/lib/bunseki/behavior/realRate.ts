export interface RealRateInput {
  readonly nominalPct: number | null | undefined;
  readonly nominalDate: string | null | undefined;
  readonly cpiYoyPct: number | null | undefined;
  readonly cpiDate: string | null | undefined;
}

export interface RealRateResult {
  readonly realPct: number | null;
  readonly nominalPct: number | null;
  readonly cpiYoyPct: number | null;
  readonly nominalDate: string | null;
  readonly cpiDate: string | null;
  readonly word: string;
}

const UNAVAILABLE_TEXT = "取得できませんでした";

function round2(value: number): number {
  const r = Math.round(value * 100) / 100;
  return r === 0 ? 0 : r;
}

function formatUnsignedOrNegative(value: number, digits: number): string {
  const rounded = Number(value.toFixed(digits));
  const absText = Math.abs(rounded).toFixed(digits);
  return rounded < 0 ? `−${absText}%` : `${absText}%`;
}

function formatSignedPct(value: number, digits: number): string {
  const rounded = Number(value.toFixed(digits));
  const absText = Math.abs(rounded).toFixed(digits);
  if (rounded > 0) return `+${absText}%`;
  if (rounded < 0) return `−${absText}%`;
  return `${absText}%`;
}

function formatCpiDateLabel(cpiDate: string | null): string | null {
  if (!cpiDate) return null;
  return cpiDate.length >= 7 ? cpiDate.slice(0, 7) : cpiDate;
}

/**
 * 日本10年国債利回り（日次・名目）と日本の総合CPI前年同月比（月次）から
 * 実質金利（名目 − 物価前年比）を算出する。
 * 金利（日次）と物価（月次）の日付のずれを cpiDate で明示する。
 */
export function realRate(input: RealRateInput): RealRateResult {
  const nominalPct =
    input.nominalPct !== null &&
    input.nominalPct !== undefined &&
    Number.isFinite(input.nominalPct)
      ? input.nominalPct
      : null;
  const cpiYoyPct =
    input.cpiYoyPct !== null &&
    input.cpiYoyPct !== undefined &&
    Number.isFinite(input.cpiYoyPct)
      ? input.cpiYoyPct
      : null;
  const nominalDate = input.nominalDate ?? null;
  const cpiDate = input.cpiDate ?? null;

  if (nominalPct === null || cpiYoyPct === null) {
    return {
      realPct: null,
      nominalPct,
      cpiYoyPct,
      nominalDate,
      cpiDate,
      word: UNAVAILABLE_TEXT,
    };
  }

  const realPct = round2(nominalPct - cpiYoyPct);
  const nomText = formatUnsignedOrNegative(nominalPct, 2);
  const cpiText = formatSignedPct(cpiYoyPct, 1);
  const realText = formatSignedPct(realPct, 2);

  let meaning: string;
  if (realPct < 0) {
    meaning = "預けても買う力は目減りする目安";
  } else if (realPct > 0) {
    meaning = "物価の伸びを名目金利が上回る目安";
  } else {
    meaning = "名目金利と物価の伸びがほぼ同じ目安";
  }

  const cpiLabel = formatCpiDateLabel(cpiDate);
  let datePart = "";
  if (nominalDate && cpiLabel) {
    datePart = `・金利 ${nominalDate}／物価 ${cpiLabel}時点`;
  } else if (cpiLabel) {
    datePart = `・物価 ${cpiLabel}時点`;
  } else if (nominalDate) {
    datePart = `・金利 ${nominalDate}`;
  }

  return {
    realPct,
    nominalPct,
    cpiYoyPct,
    nominalDate,
    cpiDate,
    word: `名目 ${nomText} − 物価 ${cpiText} ＝ 実質 ${realText}（${meaning}${datePart}）`,
  };
}
