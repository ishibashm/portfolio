import { afterEach, describe, expect, it, vi } from "vitest";
import { createRequire } from "module";
import path from "path";
import {
  CALENDAR_MONTH_PAGES_START,
  calendarMonthSlug,
  publishedCalendarMonths,
} from "@/lib/calendarMonths";
import { isPastCalendarMonth } from "@/lib/monthlyCalendar";
import { kigakuMonthRange } from "@/lib/kigakuContent";
import { toJapanDateString } from "@/utils/japanDate";
import { generateMetadata } from "@/app/calendar/[month]/page";

/**
 * 過ぎた月の暦（/calendar/YYYY-MM）は頁を残したまま索引から外す。
 * 境目は暦の月末ではなく、月盤の適用期間が終わる日（節入りの前日）。
 *
 * 「その月に引越すなら何日か」は、月が過ぎると使い道が無い。2026-12 時点で
 * サイトマップの 29 か月のうち 11 か月が過去月だった。AdSense の
 * 「有用性の低いコンテンツ」への手当てとして、頁側（noindex, follow）と
 * サイトマップ（exclude）を同じ境目で外す。片方だけだと指示が食い違う。
 */

const require_ = createRequire(import.meta.url);
const config = require_(path.resolve(process.cwd(), "next-sitemap.config.js"));

const NOW = new Date("2026-12-14T19:00:00+09:00");

afterEach(() => {
  vi.useRealTimers();
});

describe("過ぎた月の暦", () => {
  it("月盤の適用期間が終わった月だけが過去月", () => {
    expect(isPastCalendarMonth(2026, 11, NOW)).toBe(true);
    expect(isPastCalendarMonth(2026, 1, NOW)).toBe(true);
    expect(isPastCalendarMonth(2026, 12, NOW)).toBe(false);
    expect(isPastCalendarMonth(2027, 1, NOW)).toBe(false);
  });

  it.each([
    ["2026-12-31T00:00:00", false],
    ["2026-12-31T23:59:59", false],
    ["2027-01-01T00:00:00", false],
    ["2027-01-05T00:00:00", false],
    ["2027-01-05T23:59:59", false],
    ["2027-01-06T00:00:00", true],
  ])(
    "日本時間 %s に 2026-12 が過去月か: %s（頁とサイトマップが同じ）",
    async (jst, past) => {
      const now = new Date(`${jst}+09:00`);
      expect(isPastCalendarMonth(2026, 12, now)).toBe(past);
      expect(config.pastCalendarMonths(now).includes("/calendar/2026-12")).toBe(
        past,
      );
      vi.useFakeTimers({ now });
      const meta = await generateMetadata({
        params: Promise.resolve({ month: "2026-12" }),
      });
      expect(meta.robots).toEqual(
        past ? { index: false, follow: true } : undefined,
      );
      expect(isPastCalendarMonth(2027, 1, now)).toBe(false);
    },
  );

  it("適用期間の終わりの写しは、既存の節入りの計算と一致し、公開中の月を全部持つ", async () => {
    const ends: Record<string, string> = {};
    for (let year = CALENDAR_MONTH_PAGES_START.year; year <= 2035; year++)
      for (let month = 1; month <= 12; month++)
        ends[calendarMonthSlug({ year, month })] = toJapanDateString(
          kigakuMonthRange(year, month).end,
        );
    // 期間を延ばすときは上の 2035 を変えて このファイルを `npx vitest run <ファイル> -u` で書き直す
    await expect(`${JSON.stringify(ends, null, 2)}\n`).toMatchFileSnapshot(
      "../src/data/kigakuMonthEnds.json",
    );
    for (const c of publishedCalendarMonths())
      expect(ends).toHaveProperty(calendarMonthSlug(c));
  });

  it("2026〜2028年のどの日でも、頁側とサイトマップの過去月が同じ", () => {
    for (let d = Date.UTC(2026, 0, 1, 3); d < Date.UTC(2029, 0, 1); ) {
      const now = new Date(d);
      expect(config.pastCalendarMonths(now)).toEqual(
        publishedCalendarMonths(now)
          .filter((c) => isPastCalendarMonth(c.year, c.month, now))
          .map((c) => `/calendar/${calendarMonthSlug(c)}`),
      );
      d += 86400000;
    }
  });

  it("サイトマップの除外は、頁側の過去月とちょうど同じ", () => {
    const fromConfig: string[] = config.pastCalendarMonths(NOW);
    const fromPages = publishedCalendarMonths(NOW)
      .filter((c) => isPastCalendarMonth(c.year, c.month, NOW))
      .map((c) => `/calendar/${calendarMonthSlug(c)}`);
    expect(fromConfig).toEqual(fromPages);
    expect(fromConfig).toHaveLength(11);
    expect(fromConfig[0]).toBe(
      `/calendar/${calendarMonthSlug(CALENDAR_MONTH_PAGES_START)}`,
    );
    expect(fromConfig).not.toContain("/calendar/2026-12");
  });

  it("実際の exclude に、ビルド時点の過去月が入っている", () => {
    const exclude: string[] = config.exclude;
    for (const p of config.pastCalendarMonths()) expect(exclude).toContain(p);
  });

  it("過去月の頁は noindex, follow、今月以降は索引のまま", async () => {
    vi.useFakeTimers({ now: NOW });
    const past = await generateMetadata({
      params: Promise.resolve({ month: "2026-11" }),
    });
    expect(past.robots).toEqual({ index: false, follow: true });
    const current = await generateMetadata({
      params: Promise.resolve({ month: "2026-12" }),
    });
    expect(current.robots).toBeUndefined();
    const yearPage = await generateMetadata({
      params: Promise.resolve({ month: "2026" }),
    });
    expect(yearPage.robots).toBeUndefined();
  });
});
