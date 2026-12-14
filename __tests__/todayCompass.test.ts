import { describe, expect, it } from "vitest";
import { daylightWindow, practicalConditions } from "@/lib/todayCompass";
import { buildTodayDirections } from "@/lib/todayDirections";
import { todayInJapan } from "@/utils/japanDate";
import {
  COMPASS_DIRECTIONS,
  directionAngleRange,
  directionFromBearing,
} from "@/utils/directionGeo";

describe("今日の2D方位盤", () => {
  it("既存の伝統区分を境界角の両側でも再利用する", () => {
    const cases = [
      [14.999, "N"],
      [15, "NE"],
      [74.999, "NE"],
      [75, "E"],
      [344.999, "NW"],
      [345, "N"],
    ] as const;
    for (const [bearing, expected] of cases) {
      expect(directionFromBearing(bearing, "traditional")).toBe(expected);
    }
    expect(
      COMPASS_DIRECTIONS.map((direction) =>
        directionAngleRange(direction, "traditional"),
      ),
    ).toEqual([
      [345, 15],
      [15, 75],
      [75, 105],
      [105, 165],
      [165, 195],
      [195, 255],
      [255, 285],
      [285, 345],
    ]);
  });

  it("地域代表点の日照時間をJSTで返し、不正・欠測入力は明示的にnullにする", () => {
    const summer = daylightWindow("2026-06-21", 35.6812, 139.7671);
    const winter = daylightWindow("2026-12-21", 35.6812, 139.7671);
    expect(summer.sunrise).toMatch(/^\d{2}:\d{2}$/);
    expect(summer.sunset).toMatch(/^\d{2}:\d{2}$/);
    expect(summer.minutes!).toBeGreaterThan(winter.minutes!);
    expect(daylightWindow("invalid", 35, 139)).toEqual({
      sunrise: null,
      sunset: null,
      minutes: null,
    });
    expect(daylightWindow("2026-06-21", Number.NaN, 139)).toEqual({
      sunrise: null,
      sunset: null,
      minutes: null,
    });
  });

  it("天気欠測を吉凶に混ぜず、行動条件として説明する", () => {
    const result = practicalConditions({
      weather: null,
      precipitationProbability: null,
      daylight: { sunrise: null, sunset: null, minutes: null },
      selectedDirection: "E",
      now: "2026-11-25T12:00:00+09:00",
      selectedStart: "2026-11-25T13:00:00+09:00",
      selectedEnd: "2026-11-25T15:00:00+09:00",
    });
    expect(result.map((item) => item.kind)).toEqual([
      "weather",
      "daylight",
      "planning",
    ]);
    expect(result[0].label).toContain("欠測");
    expect(result[1].label).toContain("欠測");
    expect(result.map((item) => item.detail).join(" ")).not.toMatch(/吉|凶/);
  });

  it.each([
    {
      name: "終了済み",
      now: "2026-11-25T12:00:00+09:00",
      start: "2026-11-25T08:00:00+09:00",
      end: "2026-11-25T10:00:00+09:00",
      label: "この刻は終了",
    },
    {
      name: "日の出前",
      now: "2026-11-25T03:00:00+09:00",
      start: "2026-11-25T04:00:00+09:00",
      end: "2026-11-25T06:00:00+09:00",
      label: "日の出前の刻",
    },
    {
      name: "日の出跨ぎ",
      now: "2026-11-25T05:00:00+09:00",
      start: "2026-11-25T05:30:00+09:00",
      end: "2026-11-25T07:00:00+09:00",
      label: "日の出をまたぐ刻",
    },
    {
      name: "日没後",
      now: "2026-11-25T18:00:00+09:00",
      start: "2026-11-25T18:36:00+09:00",
      end: "2026-11-25T20:36:00+09:00",
      label: "日没後の刻",
    },
    {
      name: "日没跨ぎ",
      now: "2026-11-25T15:00:00+09:00",
      start: "2026-11-25T16:00:00+09:00",
      end: "2026-11-25T18:00:00+09:00",
      label: "日没をまたぐ刻",
    },
    {
      name: "日中",
      now: "2026-11-25T09:00:00+09:00",
      start: "2026-11-25T10:00:00+09:00",
      end: "2026-11-25T12:00:00+09:00",
      label: "明るい時間内の刻",
    },
  ])("$nameを現在時刻と選択刻から判定する", ({ now, start, end, label }) => {
    const result = practicalConditions({
      weather: "晴れ",
      precipitationProbability: 60,
      daylight: { sunrise: "06:25", sunset: "16:28", minutes: 603 },
      selectedDirection: "S",
      now,
      selectedStart: start,
      selectedEnd: end,
    });
    expect(result.find((item) => item.kind === "daylight")?.label).toBe(label);
    expect(result[0].detail).toContain("選択した刻だけの値ではありません");
  });

  it("日跨ぎ後の子の刻を当日候補として保持する", () => {
    const data = buildTodayDirections(new Date("2026-11-19T23:30:00+09:00"));
    for (const star of data.stars) {
      const slots = [...star.hours, ...star.lateHours];
      expect(slots).toHaveLength(13);
      expect(slots.at(-1)?.branch).toBe("子");
      expect(todayInJapan(new Date(slots.at(-1)!.start))).toBe("2026-11-19");
    }
  });
});
