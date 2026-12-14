import { afterEach, describe, expect, it, vi } from "vitest";
import { createRequire } from "module";
import path from "path";
import {
  CALENDAR_MONTH_PAGES_START,
  calendarMonthSlug,
  isPastCalendarMonth,
  publishedCalendarMonths,
} from "@/lib/calendarMonths";
import { generateMetadata } from "@/app/calendar/[month]/page";

/**
 * 過ぎた月の暦（/calendar/YYYY-MM）は頁を残したまま索引から外す。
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
  it("日本時間の今月より前だけが過去月", () => {
    expect(isPastCalendarMonth(2026, 11, NOW)).toBe(true);
    expect(isPastCalendarMonth(2026, 1, NOW)).toBe(true);
    expect(isPastCalendarMonth(2026, 12, NOW)).toBe(false);
    expect(isPastCalendarMonth(2027, 1, NOW)).toBe(false);
    // 日本時間で月が替わった直後（UTC ではまだ前月）
    const jstNewMonth = new Date("2026-12-31T15:30:00Z");
    expect(isPastCalendarMonth(2026, 12, jstNewMonth)).toBe(true);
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
