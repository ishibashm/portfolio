import type { CompassDirection } from "@/utils/directionGeo";

export interface DaylightWindow {
  readonly sunrise: string | null;
  readonly sunset: string | null;
  readonly minutes: number | null;
}

export interface PracticalConditionInput {
  readonly weather: string | null;
  readonly precipitationProbability: number | null;
  readonly daylight: DaylightWindow;
  readonly selectedDirection: CompassDirection;
  readonly now: string;
  readonly selectedStart: string | null;
  readonly selectedEnd: string | null;
}

export interface PracticalCondition {
  readonly label: string;
  readonly detail: string;
  readonly kind: "weather" | "daylight" | "planning";
}

function daylightInstant(isoDate: string, hhmm: string | null): number | null {
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(isoDate) ||
    !/^\d{2}:\d{2}$/.test(hhmm ?? "")
  ) {
    return null;
  }
  const value = Date.parse(`${isoDate}T${hhmm}:00+09:00`);
  return Number.isFinite(value) ? value : null;
}

function daylightCondition(input: PracticalConditionInput): PracticalCondition {
  const now = Date.parse(input.now);
  const start = Date.parse(input.selectedStart ?? "");
  const end = Date.parse(input.selectedEnd ?? "");
  if (
    !input.daylight.sunrise ||
    !input.daylight.sunset ||
    !Number.isFinite(start) ||
    !Number.isFinite(end)
  ) {
    return {
      kind: "daylight",
      label: "日照または刻が欠測",
      detail:
        "日の出・日の入りと選択刻を比較できません。明るさは出発前に確認してください。",
    };
  }
  if (Number.isFinite(now) && end <= now) {
    return {
      kind: "daylight",
      label: "この刻は終了",
      detail:
        "過去の刻には戻れません。「今」か次の刻を選んで、実行できる候補を見直してください。",
    };
  }

  const slotDate = new Date(start + 9 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 10);
  const sunrise = daylightInstant(slotDate, input.daylight.sunrise);
  const sunset = daylightInstant(slotDate, input.daylight.sunset);
  if (sunrise === null || sunset === null) {
    return {
      kind: "daylight",
      label: "日照は欠測",
      detail: "日の出・日の入りを算出できませんでした。",
    };
  }
  const timing =
    Number.isFinite(now) && start > now ? "これからの刻" : "進行中の刻";
  if (end <= sunrise) {
    return {
      kind: "daylight",
      label: "日の出前の刻",
      detail: `${timing}は日の出${input.daylight.sunrise}より前です。照明・交通・安全を確認し、必要なら日の出後の刻へ替えてください。`,
    };
  }
  if (start < sunrise && end > sunrise) {
    return {
      kind: "daylight",
      label: "日の出をまたぐ刻",
      detail: `${timing}の途中、${input.daylight.sunrise}ごろから明るくなります。出発を日の出後に寄せる案も比較できます。`,
    };
  }
  if (start >= sunset) {
    return {
      kind: "daylight",
      label: "日没後の刻",
      detail: `${timing}は日の入り${input.daylight.sunset}より後です。日没前を勧めず、屋内目的・明るい経路・帰路を先に確認してください。`,
    };
  }
  if (start < sunset && end > sunset) {
    return {
      kind: "daylight",
      label: "日没をまたぐ刻",
      detail: `${timing}の途中、${input.daylight.sunset}ごろに日没します。屋外の用事は日没までに終え、帰路の明るさも確認してください。`,
    };
  }
  return {
    kind: "daylight",
    label: "明るい時間内の刻",
    detail: `${timing}は日の出${input.daylight.sunrise}〜日の入り${input.daylight.sunset}の範囲内です。実際の雲量や現地の明るさも出発前に確認してください。`,
  };
}

const rad = (degrees: number) => (degrees * Math.PI) / 180;
const deg = (radians: number) => (radians * 180) / Math.PI;

function formatJstMinutes(minutes: number): string {
  const normalized = ((Math.round(minutes) % 1440) + 1440) % 1440;
  return `${String(Math.floor(normalized / 60)).padStart(2, "0")}:${String(normalized % 60).padStart(2, "0")}`;
}

/**
 * NOAA の近似式で代表地点の日の出・日の入りを求める。
 * 方位判定には使わず、外出可能時間の実用指標としてだけ表示する。
 */
export function daylightWindow(
  date: string,
  lat: number,
  lon: number,
): DaylightWindow {
  const parsed = new Date(`${date}T12:00:00+09:00`);
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
    !Number.isFinite(parsed.getTime()) ||
    !Number.isFinite(lat) ||
    !Number.isFinite(lon) ||
    lat < 20 ||
    lat > 46 ||
    lon < 122 ||
    lon > 154
  ) {
    return { sunrise: null, sunset: null, minutes: null };
  }

  const yearStart = Date.UTC(parsed.getUTCFullYear(), 0, 0);
  const day = Math.floor((parsed.getTime() - yearStart) / 86_400_000);
  const gamma = (2 * Math.PI * (day - 1)) / 365;
  const equationOfTime =
    229.18 *
    (0.000075 +
      0.001868 * Math.cos(gamma) -
      0.032077 * Math.sin(gamma) -
      0.014615 * Math.cos(2 * gamma) -
      0.040849 * Math.sin(2 * gamma));
  const declination =
    0.006918 -
    0.399912 * Math.cos(gamma) +
    0.070257 * Math.sin(gamma) -
    0.006758 * Math.cos(2 * gamma) +
    0.000907 * Math.sin(2 * gamma) -
    0.002697 * Math.cos(3 * gamma) +
    0.00148 * Math.sin(3 * gamma);
  const cosHourAngle =
    Math.cos(rad(90.833)) / Math.cos(rad(lat)) / Math.cos(declination) -
    Math.tan(rad(lat)) * Math.tan(declination);
  if (cosHourAngle < -1 || cosHourAngle > 1) {
    return { sunrise: null, sunset: null, minutes: null };
  }
  const hourAngle = deg(Math.acos(cosHourAngle));
  const solarNoon = 720 - 4 * lon - equationOfTime + 9 * 60;
  const sunrise = solarNoon - hourAngle * 4;
  const sunset = solarNoon + hourAngle * 4;
  return {
    sunrise: formatJstMinutes(sunrise),
    sunset: formatJstMinutes(sunset),
    minutes: Math.round(sunset - sunrise),
  };
}

/** 占いの吉凶とは合算せず、行動判断に使える条件を文章で返す。 */
export function practicalConditions(
  input: PracticalConditionInput,
): readonly PracticalCondition[] {
  const conditions: PracticalCondition[] = [];
  if (input.weather === null) {
    conditions.push({
      kind: "weather",
      label: "天気は欠測",
      detail:
        "気象庁予報を取得できませんでした。出発前に最新情報を確認してください。",
    });
  } else if (
    input.precipitationProbability !== null &&
    input.precipitationProbability >= 50
  ) {
    conditions.push({
      kind: "weather",
      label: "雨への備え",
      detail: `今日の残り時間帯予報で最大${input.precipitationProbability}%です（選択した刻だけの値ではありません）。屋内目的か短い移動を候補にします。`,
    });
  } else {
    conditions.push({
      kind: "weather",
      label: "外出条件を確認",
      detail: `${input.weather}。予報は吉凶ではなく、服装と移動手段を決める条件です。`,
    });
  }

  conditions.push(daylightCondition(input));
  conditions.push({
    kind: "planning",
    label: `${input.selectedDirection}方面を比較`,
    detail:
      "候補地は距離、営業時間、交通、安全情報も比較してから決めてください。",
  });
  return conditions;
}

/**
 * 羅針盤の選択を URL から読む。star は本命星の番号（1〜9）、
 * koku は 0 始まりの刻の番号。読めない値は null（既定の選択に戻す）。
 */
function parseIndexParam(
  value: string | string[] | undefined,
  min: number,
  max: number,
): number | null {
  const raw = Array.isArray(value) ? value[0] : value;
  if (typeof raw !== "string" || !/^\d{1,2}$/.test(raw.trim())) return null;
  const n = Number(raw.trim());
  return n >= min && n <= max ? n : null;
}

export function parseCompassStar(
  value: string | string[] | undefined,
): number | null {
  return parseIndexParam(value, 1, 9);
}

export function parseCompassKoku(
  value: string | string[] | undefined,
): number | null {
  return parseIndexParam(value, 0, 23);
}
