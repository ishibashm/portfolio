import { describe, expect, it } from "vitest";

import {
  DEFAULT_RANGE,
  DEFAULT_SELECTED,
  NORMALIZATION_NOTE,
  RANGES,
  TIMELINE_SERIES,
  buildQueryHref,
  clipToWindow,
  parseTimelineQuery,
  rangeWindow,
  toggleSeriesHref,
  zScores,
} from "@/lib/bunseki/timeline";

describe("timeline", () => {
  it("parses query parameters with fallbacks, deduplication, canonical order, and tf", () => {
    expect(parseTimelineQuery({})).toEqual({
      range: DEFAULT_RANGE,
      selected: [...DEFAULT_SELECTED],
      tf: "d",
    });

    expect(
      parseTimelineQuery({
        range: "invalid",
        s: "temp,usdjpy,temp,unknown,us10y",
        tf: "1h",
      }),
    ).toEqual({
      range: "3m",
      selected: ["usdjpy", "us10y", "temp"],
      tf: "d",
    });

    expect(parseTimelineQuery({ range: "5y", s: "unknown", tf: "m" })).toEqual({
      range: "5y",
      selected: [...DEFAULT_SELECTED],
      tf: "m",
    });

    expect(parseTimelineQuery({ tf: ["w", "y"] }).tf).toBe("w");
    expect(parseTimelineQuery({ tf: "y" }).tf).toBe("y");
  });

  it("builds hrefs preserving pref and tf, and prevents removing the last selected series", () => {
    expect(buildQueryHref("3m", ["temp", "usdjpy"])).toBe(
      "/bunseki?range=3m&s=usdjpy,temp#timeline",
    );
    expect(buildQueryHref("3m", ["temp", "usdjpy"], 23, "d")).toBe(
      "/bunseki?range=3m&s=usdjpy,temp&pref=23#timeline",
    );
    expect(buildQueryHref("1y", ["temp", "usdjpy"], 23, "w")).toBe(
      "/bunseki?range=1y&s=usdjpy,temp&pref=23&tf=w#timeline",
    );

    expect(
      toggleSeriesHref({ range: "1y", selected: ["usdjpy", "us10y"] }, "us10y"),
    ).toBe("/bunseki?range=1y&s=usdjpy#timeline");

    expect(
      toggleSeriesHref(
        { range: "1y", selected: ["usdjpy", "us10y"], pref: 23, tf: "m" },
        "us10y",
      ),
    ).toBe("/bunseki?range=1y&s=usdjpy&pref=23&tf=m#timeline");

    // Cannot remove the last remaining series
    expect(
      toggleSeriesHref({ range: "1y", selected: ["usdjpy"] }, "usdjpy"),
    ).toBe("/bunseki?range=1y&s=usdjpy#timeline");

    // Adding a series
    expect(
      toggleSeriesHref({ range: "1y", selected: ["usdjpy"] }, "temp"),
    ).toBe("/bunseki?range=1y&s=usdjpy,temp#timeline");
  });

  it("computes rangeWindow and clips points", () => {
    const win = rangeWindow("3m", "2026-12-05");
    expect(win.to).toBe("2026-12-05");
    expect(RANGES["3m"].days).toBe(92);

    const clipped = clipToWindow(
      [
        { date: "2026-01-01", value: 1 },
        { date: "2026-10-01", value: 2 },
        { date: "2026-12-05", value: 3 },
        { date: "2026-12-06", value: 4 },
      ],
      win.from,
      win.to,
    );
    expect(clipped.map((p) => p.date)).toEqual(["2026-10-01", "2026-12-05"]);
  });

  it("computes zScores with mean 0 and sd 1, and returns empty for <2 or constant", () => {
    expect(zScores([{ date: "2026-01-01", value: 10 }])).toEqual([]);
    expect(
      zScores([
        { date: "2026-01-01", value: 5 },
        { date: "2026-01-02", value: 5 },
      ]),
    ).toEqual([]);

    const zs = zScores([
      { date: "2026-01-01", value: 10 },
      { date: "2026-01-02", value: 20 },
      { date: "2026-01-03", value: 30 },
    ]);
    expect(zs).toHaveLength(3);
    expect(zs[1].z).toBeCloseTo(0, 10);
    expect(zs[0].z).toBeCloseTo(-Math.sqrt(1.5), 10);
    expect(zs[2].z).toBeCloseTo(Math.sqrt(1.5), 10);
  });

  it("defines all 13 series including 3 monthly series, preserves DEFAULT_SELECTED, and defines normalization note", () => {
    expect(TIMELINE_SERIES).toHaveLength(13);
    expect(TIMELINE_SERIES.some((s) => s.id === "wti")).toBe(true);
    expect(DEFAULT_SELECTED).toEqual([
      "usdjpy",
      "us10y",
      "jp10y",
      "cpanxw",
      "temp",
    ]);

    const mansion = TIMELINE_SERIES.find((s) => s.id === "mansion-aichi")!;
    const watcher = TIMELINE_SERIES.find((s) => s.id === "watcher-tokai")!;
    const cpiCar = TIMELINE_SERIES.find((s) => s.id === "cpi-car")!;

    expect(mansion.frequency).toBe("monthly");
    expect(mansion.changeKind).toBe("pct");
    expect(mansion.attribution).toContain("出典");
    expect(mansion.attribution).toContain("加工");

    expect(watcher.frequency).toBe("monthly");
    expect(watcher.changeKind).toBe("diff");
    expect(watcher.attribution).toContain("出典");
    expect(watcher.attribution).toContain("加工");

    expect(cpiCar.frequency).toBe("monthly");
    expect(cpiCar.changeKind).toBe("pct");
    expect(cpiCar.attribution).toContain("出典");
    expect(cpiCar.attribution).toContain("加工");

    expect(NORMALIZATION_NOTE).toContain("zスコア");
  });

  it("clips monthly YYYY-MM-01 series across 3m, 1y, and 5y windows", () => {
    const monthly: { date: string; value: number }[] = [];
    for (let y = 2020; y <= 2026; y++) {
      for (let m = 1; m <= 12; m++) {
        const date = `${y}-${String(m).padStart(2, "0")}-01`;
        if (date > "2026-10-01") break;
        monthly.push({ date, value: 100 + (y - 2020) * 12 + m });
      }
    }

    const w3m = rangeWindow("3m", "2026-12-05");
    const w1y = rangeWindow("1y", "2026-12-05");
    const w5y = rangeWindow("5y", "2026-12-05");

    expect(clipToWindow(monthly, w3m.from, w3m.to)).toHaveLength(1); // 2026-10-01
    expect(clipToWindow(monthly, w1y.from, w1y.to)).toHaveLength(10); // 2026-01..2026-10
    expect(
      clipToWindow(monthly, w5y.from, w5y.to).length,
    ).toBeGreaterThanOrEqual(58);
  });
});
