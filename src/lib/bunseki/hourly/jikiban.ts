import { calculateTimeDirections } from "@/lib/timeDirections";

const DAY_MS = 24 * 60 * 60 * 1000;
const DEFAULT_LAT_FOR_VALIDATION = 35.6895;

export type JikibanTone = "good" | "bad" | "neutral";

/**
 * 緑・赤は吉凶の印（good / bad）だけに割り当てる。
 * neutral は薄灰を使う。
 */
export const JIKIBAN_TONE_HEX: Readonly<Record<JikibanTone, string>> = {
  good: "#15803d",
  bad: "#b91c1c",
  neutral: "#cbd5e1",
} as const;

export const JIKIBAN_NOTE = "占い上の目安";
export const JIKIBAN_COMMON_ONLY_NOTE = "共通の凶方位のみ（登録すると本人用）";

export interface JikibanPersonalRule {
  /** 吉とする最小の吉方位数 */
  readonly goodMinFavorable: number;
  /** 吉とする最大の凶方位数 */
  readonly goodMaxUnfavorable: number;
  /** 吉方位がこの数以下のときは凶とする */
  readonly badZeroFavorable: 0;
  /** 凶方位がこの数以上かつ吉方位が badMaxFavorable 以下のとき凶とする */
  readonly badMinUnfavorable: number;
  /** badMinUnfavorable と組み合わせて凶とする吉方位数の上限 */
  readonly badMaxFavorable: number;
}

export interface JikibanCommonOnlyRule {
  /** 本命星なしでは吉（good）を付けない */
  readonly allowGood: false;
  /** 共通の凶方位がこの数以上で凶（bad）とする */
  readonly badMinUnfavorable: number;
}

export interface JikibanRuleSpec {
  readonly basis: "hour-board-only";
  readonly personal: JikibanPersonalRule;
  readonly commonOnly: JikibanCommonOnlyRule;
}

export const JIKIBAN_RULE: JikibanRuleSpec = {
  basis: "hour-board-only",
  personal: {
    goodMinFavorable: 2,
    goodMaxUnfavorable: 2,
    badZeroFavorable: 0,
    badMinUnfavorable: 4,
    badMaxFavorable: 1,
  },
  commonOnly: {
    allowGood: false,
    badMinUnfavorable: 2,
  },
} as const;

export interface JikibanSlot {
  readonly index: number;
  readonly branch: string;
  readonly stemBranch: string;
  readonly hourStar: {
    readonly number: number;
    readonly name: string;
  };
  /** 実際の開始時刻（JST ISO 8601。子の刻は前日を含む） */
  readonly start: string;
  /** 実際の終了時刻（JST ISO 8601） */
  readonly end: string;
  /** 当日 0〜24 時軸上の開始位置（0〜1 にクランプ） */
  readonly xStart: number;
  /** 当日 0〜24 時軸上の終了位置（0〜1 にクランプ） */
  readonly xEnd: number;
  readonly tone: JikibanTone;
  readonly favorableCount: number;
  readonly unfavorableCount: number;
  readonly favorableLabels: readonly string[];
  readonly unfavorableLabels: readonly string[];
}

export interface BuildHourSlotsInput {
  /** YYYY-MM-DD（日本時間） */
  readonly todayJst: string;
  /** 観測地点・居住地の経度（真太陽時の計算に使用） */
  readonly lon: number;
  /** 任意の緯度（calculateTimeDirections の入力検証用） */
  readonly lat?: number;
  /** 本命星（1〜9）。省略または null のときは共通の凶方位のみで判定 */
  readonly honmeiStar?: number | null;
}

export interface BuildHourSlotsResult {
  readonly date: string;
  readonly lon: number;
  readonly honmeiStar: number | null;
  readonly hasPersonalStar: boolean;
  readonly coverage: {
    readonly start: string;
    readonly end: string;
  };
  readonly slots: readonly JikibanSlot[];
  readonly note: string;
  readonly scopeNote: string;
}

/**
 * JIKIBAN_RULE に従って1コマの吉凶トーンを決める。
 */
export function classifyJikibanTone(
  favorableCount: number,
  unfavorableCount: number,
  hasPersonalStar: boolean,
): JikibanTone {
  if (!hasPersonalStar) {
    return unfavorableCount >= JIKIBAN_RULE.commonOnly.badMinUnfavorable
      ? "bad"
      : "neutral";
  }

  const rule = JIKIBAN_RULE.personal;
  if (
    favorableCount >= rule.goodMinFavorable &&
    unfavorableCount <= rule.goodMaxUnfavorable
  ) {
    return "good";
  }
  if (
    favorableCount <= rule.badZeroFavorable ||
    (unfavorableCount >= rule.badMinUnfavorable &&
      favorableCount <= rule.badMaxFavorable)
  ) {
    return "bad";
  }
  return "neutral";
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

/**
 * JST タイムスタンプを当日 0:00〜24:00 の 0〜1 比率へ変換する。
 */
export function timestampToDayFrac(isoJst: string, dayStartMs: number): number {
  const ms = Date.parse(isoJst);
  if (!Number.isFinite(ms)) return 0;
  return clamp01((ms - dayStartMs) / DAY_MS);
}

/**
 * calculateTimeDirections を使い、今日の時盤12コマを 0〜24 時の軸上へ並べる。
 * 開始・終了の実際の時刻（JST）から xStart / xEnd（0〜1）を算出する。
 */
export function buildHourSlots(
  input: BuildHourSlotsInput,
): BuildHourSlotsResult {
  const hasPersonalStar =
    typeof input.honmeiStar === "number" &&
    Number.isInteger(input.honmeiStar) &&
    input.honmeiStar >= 1 &&
    input.honmeiStar <= 9;

  const lat = input.lat ?? DEFAULT_LAT_FOR_VALIDATION;
  const computed = calculateTimeDirections({
    date: input.todayJst,
    location: { lat, lon: input.lon },
    ...(hasPersonalStar ? { honmeiStar: input.honmeiStar! } : {}),
  });

  const dayStartMs = Date.parse(`${input.todayJst}T00:00:00+09:00`);

  const slots: JikibanSlot[] = computed.slots.map((slot) => {
    const favorableLabels = slot.directions
      .filter((d) => d.status === "favorable")
      .map((d) => d.label);
    const unfavorableLabels = slot.directions
      .filter((d) => d.status === "unfavorable")
      .map((d) => d.label);

    const favorableCount = favorableLabels.length;
    const unfavorableCount = unfavorableLabels.length;

    return {
      index: slot.index,
      branch: slot.branch,
      stemBranch: slot.stemBranch,
      hourStar: slot.hourStar,
      start: slot.start,
      end: slot.end,
      xStart: timestampToDayFrac(slot.start, dayStartMs),
      xEnd: timestampToDayFrac(slot.end, dayStartMs),
      tone: classifyJikibanTone(
        favorableCount,
        unfavorableCount,
        hasPersonalStar,
      ),
      favorableCount,
      unfavorableCount,
      favorableLabels,
      unfavorableLabels,
    };
  });

  return {
    date: computed.date,
    lon: input.lon,
    honmeiStar: computed.honmeiStar,
    hasPersonalStar,
    coverage: computed.coverage,
    slots,
    note: JIKIBAN_NOTE,
    scopeNote: hasPersonalStar ? JIKIBAN_NOTE : JIKIBAN_COMMON_ONLY_NOTE,
  };
}
