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
  it("parses query parameters with fallbacks, deduplication, and canonical order", () => {
    expect(parseTimelineQuery({})).toEqual({
      range: DEFAULT_RANGE,
      selected: [...DEFAULT_SELECTED],
    });

    expect(
      parseTimelineQuery({
        range: "invalid",
        s: "temp,usdjpy,temp,unknown,us10y",
      }),
    ).toEqual({
      range: "1y",
      selected: ["usdjpy", "us10y", "temp"],
    });

    expect(parseTimelineQuery({ range: "5y", s: "unknown" })).toEqual({
      range: "5y",
      selected: [...DEFAULT_SELECTED],
    });
  });

  it("builds hrefs and prevents removing the last selected series", () => {
    expect(buildQueryHref("3m", ["temp", "usdjpy"])).toBe(
      "/bunseki?range=3m&s=usdjpy,temp#timeline",
    );

    expect(
      toggleSeriesHref({ range: "1y", selected: ["usdjpy", "us10y"] }, "us10y"),
    ).toBe("/bunseki?range=1y&s=usdjpy#timeline");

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

  it("defines all 10 series and normalization note", () => {
    expect(TIMELINE_SERIES).toHaveLength(10);
    expect(TIMELINE_SERIES.some((s) => s.id === "wti")).toBe(true);
    expect(NORMALIZATION_NOTE).toContain("zスコア");
  });
});
