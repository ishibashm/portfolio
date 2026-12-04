import type { DistributionSummary, HedonicModel } from "@/utils/marketStats";

export interface CostInput {
  rent: number;
  mgmt: number;
  /** 想定居住年数（1〜6年） */
  years: number;
  /** 初期費用（円）。null のときは (rent + mgmt) * initMonths で仮置きする */
  initCost: number | null;
  /** initCost が null のときの仮置き月数（0〜12） */
  initMonths: number;
  moveCost: number;
  /** 1回あたりの更新料（円） */
  renewFee: number;
  /** 自己負担の月額交通費（円） */
  commuteFare: number;
  oneWayMin: number | null;
  workDays: number | null;
  prepDays: number | null;
  /** 予備幅の割合（0, 0.1, 0.15, 0.2, 0.3） */
  margin: number;
}

export interface CostResult {
  months: number;
  monthlyShown: number;
  init: number;
  initIsPlaceholder: boolean;
  total: number;
  effectiveMonthly: number;
  extraPerMonth: number;
  totalHigh: number;
  commuteHoursPerMonth: number | null;
  commuteHoursTotal: number | null;
  prepDaysHigh: number | null;
  renewals: number;
}

export interface HedonicEstimateResult {
  theoretical: number;
  deviationPct: number;
  r2: number;
  unexplainedPct: number;
}

export type RentPosition =
  | "p25未満"
  | "p25〜中央値"
  | "中央値〜p75"
  | "p75以上";

const ALLOWED_MARGINS = [0, 0.1, 0.15, 0.2, 0.3] as const;

/** 全角数字・記号・カンマ・「円」「万」を吸収して数値へ変換する */
export function parseTolerantNumber(raw: string | undefined): number | null {
  if (raw === undefined) return null;
  const trimmed = raw.trim();
  if (trimmed === "") return null;

  let normalized = trimmed
    .replace(/[０-９]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0))
    .replace(/．/g, ".")
    .replace(/[－−ー]/g, "-")
    .replace(/[,，、\s]/g, "")
    .replace(/円$/u, "");

  let multiplier = 1;
  if (normalized.endsWith("万")) {
    multiplier = 10000;
    normalized = normalized.slice(0, -1);
  }

  if (normalized === "" || normalized === "-") return Number.NaN;
  const n = Number(normalized);
  if (!Number.isFinite(n)) return Number.NaN;
  return n * multiplier;
}

export function parseCostInput(
  q: Record<string, string | undefined>,
): { ok: true; input: CostInput } | { ok: false; errors: string[] } {
  const errors: string[] = [];

  const rentVal = parseTolerantNumber(q.rent);
  if (rentVal === null || Number.isNaN(rentVal)) {
    errors.push("月額家賃を数字で入力してください。");
  } else if (rentVal < 0) {
    errors.push("月額家賃にマイナスの値は入れられません。");
  }

  const parseNonNegativeDefault = (
    raw: string | undefined,
    label: string,
    fallback: number,
  ): number => {
    const v = parseTolerantNumber(raw);
    if (v === null || Number.isNaN(v)) return fallback;
    if (v < 0) {
      errors.push(`${label}にマイナスの値は入れられません。`);
      return fallback;
    }
    return v;
  };

  const parseNonNegativeNullable = (
    raw: string | undefined,
    label: string,
  ): number | null => {
    const v = parseTolerantNumber(raw);
    if (v === null || Number.isNaN(v)) return null;
    if (v < 0) {
      errors.push(`${label}にマイナスの値は入れられません。`);
      return null;
    }
    return v;
  };

  const mgmt = parseNonNegativeDefault(q.mgmt, "管理費・共益費", 0);
  const yearsRaw = parseNonNegativeDefault(q.years, "想定居住年数", 2);
  const years = Math.min(6, Math.max(1, Math.round(yearsRaw)));

  const initCost = parseNonNegativeNullable(q.initCost, "初期費用");
  const initMonthsRaw = parseNonNegativeDefault(
    q.initMonths,
    "初期費用の仮置き月数",
    4.5,
  );
  const initMonths = Math.min(12, Math.max(0, initMonthsRaw));

  const moveCost = parseNonNegativeDefault(q.moveCost, "引越し・一時費用", 0);
  const renewFee = parseNonNegativeDefault(q.renewFee, "更新料", 0);
  const commuteFare = parseNonNegativeDefault(
    q.commuteFare,
    "自己負担の月額交通費",
    0,
  );

  const oneWayMin = parseNonNegativeNullable(q.oneWayMin, "片道の通勤時間");
  const workDays = parseNonNegativeNullable(q.workDays, "月の出社・通学日数");
  const prepDays = parseNonNegativeNullable(q.prepDays, "準備日数の見積もり");

  const marginRaw = parseTolerantNumber(q.margin);
  let margin = 0.15;
  if (marginRaw !== null && !Number.isNaN(marginRaw)) {
    if (marginRaw < 0) {
      errors.push("予備幅にマイナスの値は入れられません。");
    } else {
      const matched = ALLOWED_MARGINS.find(
        (m) => Math.abs(m - marginRaw) < 1e-6,
      );
      if (matched !== undefined) {
        margin = matched;
      }
    }
  }

  if (errors.length > 0 || rentVal === null || Number.isNaN(rentVal)) {
    return { ok: false, errors };
  }

  return {
    ok: true,
    input: {
      rent: rentVal,
      mgmt,
      years,
      initCost,
      initMonths,
      moveCost,
      renewFee,
      commuteFare,
      oneWayMin,
      workDays,
      prepDays,
      margin,
    },
  };
}

export function renewals(years: number): number {
  return Math.max(0, Math.floor((years - 1) / 2));
}

export function computeCost(i: CostInput): CostResult {
  const months = i.years * 12;
  const monthlyShown = i.rent + i.mgmt;
  const initIsPlaceholder = i.initCost === null;
  const init = i.initCost !== null ? i.initCost : monthlyShown * i.initMonths;
  const k = renewals(i.years);
  const total =
    (i.rent + i.mgmt + i.commuteFare) * months +
    init +
    i.moveCost +
    k * i.renewFee;
  const effectiveMonthly = total / months;
  const extraPerMonth = effectiveMonthly - monthlyShown;
  const totalHigh = total + i.margin * (init + i.moveCost);

  const commuteHoursPerMonth =
    i.oneWayMin && i.workDays ? (2 * i.oneWayMin * i.workDays) / 60 : null;
  const commuteHoursTotal =
    commuteHoursPerMonth !== null ? commuteHoursPerMonth * months : null;
  const prepDaysHigh = i.prepDays
    ? Math.ceil(i.prepDays * (1 + i.margin))
    : null;

  return {
    months,
    monthlyShown,
    init,
    initIsPlaceholder,
    total,
    effectiveMonthly,
    extraPerMonth,
    totalHigh,
    commuteHoursPerMonth,
    commuteHoursTotal,
    prepDaysHigh,
    renewals: k,
  };
}

export function hedonicEstimate(
  model: HedonicModel | null,
  area: number | null,
  age: number | null,
  walk: number | null,
  actualMonthly: number,
): HedonicEstimateResult | null {
  if (
    model === null ||
    model.beta.length < 4 ||
    area === null ||
    age === null ||
    walk === null ||
    !Number.isFinite(area) ||
    !Number.isFinite(age) ||
    !Number.isFinite(walk) ||
    !Number.isFinite(actualMonthly) ||
    area <= 0 ||
    age < 0 ||
    walk < 0
  ) {
    return null;
  }

  const [b0, b1, b2, b3] = model.beta;
  const theoretical = Math.exp(b0 + b1 * Math.log(area) + b2 * age + b3 * walk);
  const deviationPct = (actualMonthly / theoretical - 1) * 100;
  const unexplainedPct = (1 - model.r2) * 100;

  return {
    theoretical,
    deviationPct,
    r2: model.r2,
    unexplainedPct,
  };
}

export function rentPosition(
  rent: DistributionSummary,
  monthly: number,
): RentPosition {
  if (monthly < rent.p25) return "p25未満";
  if (monthly < rent.median) return "p25〜中央値";
  if (monthly < rent.p75) return "中央値〜p75";
  return "p75以上";
}

export const yen = (n: number): string => {
  const abs = Math.abs(n);
  const sign = n < 0 ? "−" : "";
  if (abs >= 10000) {
    return `${sign}${(abs / 10000).toFixed(1)}万円`;
  }
  return `${sign}${Math.round(abs).toLocaleString("ja-JP")}円`;
};
