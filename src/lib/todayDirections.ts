import { DIRECTIONS, STARS, STAR_NAMES } from "@/lib/kigakuContent";
import { directionLabelName, haLabelForLayer } from "@/lib/directionLabels";
import { DIRECTION_LABELS } from "@/utils/directionGeo";
import { jstNoonOf } from "@/utils/boardInstant";
import {
  parseJapanDateTime,
  todayInJapan,
  toJapanDateString,
} from "@/utils/japanDate";
import { getDailySolarSchedule } from "@/utils/solarTime";
import {
  calculateVectorCollision,
  generateBoard,
  getClassicalDayStar,
  getHonmeiStar,
  type StarFrequency,
  type VectorStatus,
} from "@/utils/ephemerisEngine";

export const TOKYO_LONGITUDE = 139.6917;

function verdicts(center: StarFrequency, star: StarFrequency, date?: Date) {
  const board = generateBoard(center);
  // Only the day layer is read; year/month placeholders do not enter the result.
  return calculateVectorCollision(
    star,
    board,
    board,
    board,
    [],
    "DEFAULT",
    date,
  ).dayLayer;
}

function summarize(layer: ReturnType<typeof verdicts>) {
  const keyed = DIRECTIONS.map((direction) => ({
    direction,
    status: layer[direction] ?? ("SAFE" as VectorStatus),
  }));
  const lucky: string[] = [];
  const unlucky: string[] = [];
  const neutral: string[] = [];
  for (const direction of DIRECTIONS) {
    const status = layer[direction] ?? "SAFE";
    const label = DIRECTION_LABELS[direction];
    if (status.startsWith("NOISE_")) {
      const reason =
        status === "NOISE_HA"
          ? haLabelForLayer("day")
          : directionLabelName(status);
      unlucky.push(`${label}（${reason}）`);
    } else if (status.startsWith("OPTIMAL")) lucky.push(label);
    else neutral.push(label);
  }
  return { lucky, unlucky, neutral, keyed };
}

/*
  ## その日の 9 星 × 24 刻を、1 日に 1 回だけ組む（2026-12-14）

  この関数は最初に `now` を `jstNoonOf` でその日の正午に丸め、以降は
  丸めた `date` と `lon` しか読まない。**同じ日・同じ経度なら、何時に
  呼んでも答えは同じ**。それなのに、9 星 × 26 刻ぶんの判定（234 回）を
  訪問のたびに組み直していた。実測で 1 回 30ms。

  /houi/today は searchParams を読む動的描画、/bunseki も動的描画なので、
  どちらも訪問ごとに丸ごと払っていた。費用は CPU 秒で決まるため、
  アクセスが増えるとそのまま効く。

  丸めた日付と経度を鍵にして覚えておく。呼び出し側（/houi/today・
  /bunseki・MCP）は find と map で読むだけで、返したものを書き換えて
  いないことを確かめた。
*/
const todayDirectionsCache = new Map<
  string,
  ReturnType<typeof buildTodayDirectionsUncached>
>();
/*
  上限は 16（2026-12-28 に 200 から下げた）。1 件は 9 星 × 約 26 刻ぶんの
  判定で、**実測 1 件あたり約 0.32MB**。200 件まで埋まると 63MB になり、
  1GiB の Cloud Run では無視できない（12-28 に ISR の控えでメモリ不足の
  停止が起きている。#2049）。

  鍵は（日本時間の日付, 経度）で、実際に熱いのは「今日と明日」×「使われる
  出発地の経度」だけ。16 件あれば 2 日ぶん × 8 経度を覚えられる。外れても
  30ms で組み直すだけで、答えは変わらない。
*/
const TODAY_DIRECTIONS_CACHE_LIMIT = 16;

export function buildTodayDirections(
  now: Date = new Date(),
  lon = TOKYO_LONGITUDE,
) {
  const key = `${jstNoonOf(now).getTime()}|${lon}`;
  const cached = todayDirectionsCache.get(key);
  if (cached) return cached;

  const built = buildTodayDirectionsUncached(now, lon);
  if (todayDirectionsCache.size >= TODAY_DIRECTIONS_CACHE_LIMIT) {
    const oldest = todayDirectionsCache.keys().next();
    if (!oldest.done) todayDirectionsCache.delete(oldest.value);
  }
  todayDirectionsCache.set(key, built);
  return built;
}

/**
 * 今日と明日の日盤だけ。刻は組まない。
 *
 * 時間帯つきの表（buildTodayDirections）の同じ項目と 1 つの計算を共有する。
 * 9 星 × 2 日ぶんの判定だけで軽いので、結果は覚えておかない。
 */
export function buildTodayDayBoards(now: Date = new Date()) {
  const date = jstNoonOf(now);
  const tomorrow = new Date(date.getTime() + 86400000);
  const center = getClassicalDayStar(date);
  const tomorrowCenter = getClassicalDayStar(tomorrow);
  return {
    date: todayInJapan(date),
    tomorrow: todayInJapan(tomorrow),
    center,
    stars: STARS.map((value) => {
      const star = value as StarFrequency;
      return {
        star,
        name: STAR_NAMES[star],
        today: summarize(verdicts(center, star, date)),
        tomorrow: summarize(verdicts(tomorrowCenter, star, tomorrow)),
      };
    }),
  };
}

function buildTodayDirectionsUncached(now: Date, lon: number) {
  const date = jstNoonOf(now);
  const tomorrow = new Date(date.getTime() + 86400000);
  const dayBoards = buildTodayDayBoards(now);
  const { center } = dayBoards;
  // Reuse the dashboard's solar-hour schedule at the selected origin.
  const schedule = getDailySolarSchedule(date, lon, 9);
  const lateSlots = getDailySolarSchedule(tomorrow, lon, 9).filter(
    (slot) => todayInJapan(slot.startStandard) === todayInJapan(date),
  );
  const timeFormatter = new Intl.DateTimeFormat("ja-JP", {
    timeZone: "Asia/Tokyo",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  const timeLabel = (instant: Date) =>
    `${toJapanDateString(instant) < todayInJapan(date) ? "前日 " : ""}${timeFormatter.format(instant)}`;
  return {
    ...dayBoards,
    stars: dayBoards.stars.map((day) => {
      const { star } = day;
      const daily = verdicts(center, star, date);
      const hours = [...schedule, ...lateSlots].map((slot) => {
        const hourly = verdicts(slot.kyusei.number as StarFrequency, star);
        // Daily unlucky directions remain unlucky even when the hour is favorable.
        const combined = { ...hourly };
        for (const direction of DIRECTIONS) {
          if (daily[direction]?.startsWith("NOISE_"))
            combined[direction] = daily[direction] as VectorStatus;
        }
        return {
          start: slot.startStandard.toISOString(),
          end: slot.endStandard.toISOString(),
          common: summarize(
            commonLayer(center, slot.kyusei.number as StarFrequency, date),
          ),
          branch: slot.japanese,
          center: slot.kyusei.japanese,
          time: `${timeLabel(slot.startStandard)}〜${timeLabel(slot.endStandard)}`,
          ...summarize(combined),
        };
      });
      return {
        ...day,
        hours: hours.slice(0, schedule.length),
        lateHours: hours.slice(schedule.length),
      };
    }),
  };
}

/** 現在の刻。夜の最終刻を過ぎたら翌日の表から選び、日盤は今日を使う。 */
export function buildCurrentDirections(
  now = new Date(),
  birthDate?: string,
  lon = TOKYO_LONGITUDE,
) {
  const birth = birthDate ? parseJapanDateTime(birthDate) : null;
  const star =
    birth && Number.isFinite(birth.getTime())
      ? getHonmeiStar(birth).classical
      : null;
  const date = jstNoonOf(now);
  const schedule = [-1, 0, 1].flatMap((offset) =>
    getDailySolarSchedule(new Date(date.getTime() + offset * 86400000), lon, 9),
  );
  // 日ごとの正午補正には数秒の差があるため、次の刻の開始を終端にする。
  const index = schedule.findLastIndex((item) => item.startStandard <= now);
  const slot = schedule[index];
  const end = schedule[index + 1]?.startStandard ?? slot.endStandard;
  const general = (layer: ReturnType<typeof verdicts>) => {
    if (star !== null) return layer;
    return Object.fromEntries(
      Object.entries(layer).map(([direction, status]) => [
        direction,
        ["NOISE_GOU", "NOISE_ANKEN", "NOISE_HA"].includes(status)
          ? status
          : "SAFE",
      ]),
    ) as ReturnType<typeof verdicts>;
  };
  const daily = general(verdicts(getClassicalDayStar(date), star ?? 5, date));
  const hourly = general(
    verdicts(slot.kyusei.number as StarFrequency, star ?? 5),
  );
  for (const direction of DIRECTIONS) {
    if (daily[direction]?.startsWith("NOISE_"))
      hourly[direction] = daily[direction];
  }
  return {
    asOf: now.toISOString(),
    date: todayInJapan(now),
    star,
    center: slot.kyusei.japanese,
    stars: STARS.map((value) => {
      const personal = verdicts(
        slot.kyusei.number as StarFrequency,
        value as StarFrequency,
      );
      const day = verdicts(
        getClassicalDayStar(date),
        value as StarFrequency,
        date,
      );
      for (const direction of DIRECTIONS) {
        if (day[direction]?.startsWith("NOISE_"))
          personal[direction] = day[direction];
      }
      return { star: value, name: STAR_NAMES[value], ...summarize(personal) };
    }),
    starName: star ? STAR_NAMES[star] : null,
    branch: slot.japanese,
    start: slot.startStandard.toISOString(),
    end: end.toISOString(),
    ...summarize(hourly),
  };
}

const COMMON_UNLUCKY = ["NOISE_GOU", "NOISE_ANKEN", "NOISE_HA"] as const;

type KeyedVerdict = ReturnType<typeof summarize>["keyed"][number];

/** 方位キーで共通分を引く。個人固有の理由は同じ方位でも残す。 */
export function additionalUnlucky(
  personal: readonly KeyedVerdict[],
  common: readonly KeyedVerdict[],
) {
  return personal
    .filter(({ direction, status }) => {
      if (!status.startsWith("NOISE_")) return false;
      const shared = common.find(
        (item) =>
          item.direction === direction && item.status.startsWith("NOISE_"),
      );
      return (
        !shared ||
        (status !== shared.status &&
          !(COMMON_UNLUCKY as readonly string[]).includes(status))
      );
    })
    .map(
      ({ direction, status }) =>
        `${DIRECTION_LABELS[direction]}（${status === "NOISE_HA" ? haLabelForLayer("day") : directionLabelName(status)}）`,
    );
}

function commonLayer(
  dayCenter: StarFrequency,
  hourCenter: StarFrequency,
  date: Date,
) {
  const day = verdicts(dayCenter, 5, date);
  const hour = verdicts(hourCenter, 5);
  for (const direction of DIRECTIONS) {
    const daily = day[direction] ?? "SAFE";
    hour[direction] = (COMMON_UNLUCKY as readonly string[]).includes(daily)
      ? daily
      : (COMMON_UNLUCKY as readonly string[]).includes(
            hour[direction] ?? "SAFE",
          )
        ? hour[direction]
        : "SAFE";
  }
  return hour;
}

/** 当日内で、現在より後に始まる最初の吉の刻。夜の翌日扱いも除く。 */
export function nextLuckyHour(
  data: ReturnType<typeof buildTodayDirections>,
  star: number,
  now: Date,
) {
  return (
    data.stars
      .filter((item) => item.star === star)
      .flatMap((item) => [...item.hours, ...item.lateHours])
      .find(
        (hour) =>
          new Date(hour.start) > now &&
          todayInJapan(new Date(hour.start)) === todayInJapan(now) &&
          hour.lucky.length > 0,
      ) ?? null
  );
}

/**
 * ホームの「今日の天気と方位」用の東京基準の日盤。
 *
 * 全員に共通の凶（五黄殺・暗剣殺・日破）は、九つの本命星すべてで凶になり、
 * そのうちどれかの星で共通の凶として出る方位とする。本命星によっては同じ
 * 方位が本命殺などの名前で出るため、1 つの星だけを見て決めない。
 */
export function buildTodayBoard(now: Date = new Date()) {
  const date = jstNoonOf(now);
  const center = getClassicalDayStar(date);
  const layers = STARS.map((value) => {
    const star = value as StarFrequency;
    return { star, layer: verdicts(center, star, date) };
  });
  const common = DIRECTIONS.flatMap((direction) => {
    const statuses = layers.map(({ layer }) => layer[direction] ?? "SAFE");
    if (!statuses.every((status) => status.startsWith("NOISE_"))) return [];
    const shared = statuses.find((status) =>
      (COMMON_UNLUCKY as readonly string[]).includes(status),
    );
    if (!shared) return [];
    return [
      {
        direction,
        label: DIRECTION_LABELS[direction],
        reason:
          shared === "NOISE_HA"
            ? haLabelForLayer("day")
            : directionLabelName(shared),
      },
    ];
  });
  return {
    date: todayInJapan(date),
    center,
    board: generateBoard(center),
    common,
    stars: layers.map(({ star, layer }) => ({
      star,
      name: STAR_NAMES[star],
      lucky: DIRECTIONS.filter((direction) =>
        (layer[direction] ?? "SAFE").startsWith("OPTIMAL"),
      ),
    })),
  };
}
export type TodayBoard = ReturnType<typeof buildTodayBoard>;
