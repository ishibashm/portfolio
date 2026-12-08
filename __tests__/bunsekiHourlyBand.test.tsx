import fs from "node:fs";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  HOURLY_SVG_HEIGHT,
  HOURLY_SVG_WIDTH,
  HourlyBand,
} from "@/components/bunseki/HourlyBand";
import {
  buildHourSlots,
  JIKIBAN_COMMON_ONLY_NOTE,
  JIKIBAN_NOTE,
  JIKIBAN_TONE_HEX,
} from "@/lib/bunseki/hourly/jikiban";
import {
  JMA_HOURLY_FAIL_REASON,
  JMA_HOURLY_SOURCE,
  type TodayHourlyData,
} from "@/lib/bunseki/hourly/jmaHourly";

const ROOT = process.cwd();

const SAMPLE_HOURLY: TodayHourlyData = {
  date: "2026-12-05",
  prefCode: 13,
  prefName: "東京都",
  city: "東京",
  amedasCode: "44132",
  latestTime: "2026-12-05T14:20:00+09:00",
  nowHour: 14 + 20 / 60,
  observations: [
    {
      hour: 0,
      timestamp: "2026-12-05T00:00:00+09:00",
      temp: 7.2,
      precipitation1h: 0,
    },
    {
      hour: 1,
      timestamp: "2026-12-05T01:00:00+09:00",
      temp: 6.9,
      precipitation1h: 0,
    },
    // 2時は欠測（補間せず線を区切る確認用）
    {
      hour: 2,
      timestamp: "2026-12-05T02:00:00+09:00",
      temp: null,
      precipitation1h: 0.5,
    },
    {
      hour: 3,
      timestamp: "2026-12-05T03:00:00+09:00",
      temp: 6.4,
      precipitation1h: 1.5,
    },
    {
      hour: 4,
      timestamp: "2026-12-05T04:00:00+09:00",
      temp: 6.1,
      precipitation1h: 0,
    },
    {
      hour: 13,
      timestamp: "2026-12-05T13:00:00+09:00",
      temp: 12.1,
      precipitation1h: 0,
    },
    {
      hour: 14,
      timestamp: "2026-12-05T14:00:00+09:00",
      temp: 12.3,
      precipitation1h: 0.5,
    },
  ],
  forecast: {
    date: "2026-12-05",
    areaName: "東京地方",
    reportDatetime: "2026-12-05T05:00:00+09:00",
    pops: [
      { startHour: 6, endHour: 12, pop: 10 },
      { startHour: 12, endHour: 18, pop: 40 },
      { startHour: 18, endHour: 24, pop: 20 },
    ],
    tempMax: 15,
    tempMin: 6,
  },
};

describe("HourlyBand server component", () => {
  it("renders label, 0/6/12/18/24 ticks, observed line without future interpolation, precip bars, PoP bands, now line, 12 jikiban slots, and 1 legend (common-only)", () => {
    const jikiban = buildHourSlots({
      todayJst: "2026-12-05",
      lon: 139.6917,
    });
    const html = renderToStaticMarkup(
      <HourlyBand hourly={SAMPLE_HOURLY} jikiban={jikiban} />,
    );

    // Row label and right summary
    expect(html).toContain("今日の時間");
    expect(html).toContain("東京");
    expect(html).toContain("いま 14時／12.3℃／降水0.5mm");
    expect(html).toContain("最高予報 15℃／最低予報 6℃");

    // 0/6/12/18/24 ticks
    for (const h of [0, 6, 12, 18, 24]) {
      expect(html).toContain(`data-hourly-tick="${h}"`);
      expect(html).toContain(`${h}時`);
    }

    // SVG dimensions and aspect ratio
    expect(HOURLY_SVG_HEIGHT).toBeGreaterThanOrEqual(28);
    expect(HOURLY_SVG_HEIGHT).toBeLessThanOrEqual(36);
    expect(html).toContain(
      `viewBox="0 0 ${HOURLY_SVG_WIDTH} ${HOURLY_SVG_HEIGHT}"`,
    );
    expect(html).toContain('preserveAspectRatio="none"');

    // Now vertical gold line
    expect(html).toContain('data-hourly-now-line="true"');
    expect(html).toContain("background-color:#c9a54a");

    // Observed temperature line stops at latest observed hour (14h) and does not bridge gaps
    const tempLineMatches = [
      ...html.matchAll(/data-hourly-temp-line="observed" points="([^"]+)"/g),
    ];
    expect(tempLineMatches).toHaveLength(3); // [0,1], [3,4], [13,14]
    const maxAllowedX = (SAMPLE_HOURLY.nowHour / 24) * HOURLY_SVG_WIDTH + 0.5;
    for (const m of tempLineMatches) {
      for (const pair of m[1].split(/\s+/)) {
        const x = Number(pair.split(",")[0]);
        expect(x).toBeLessThanOrEqual(maxAllowedX);
      }
    }

    // Precip bars only for positive precipitation hours (2, 3, 14)
    expect(html).toContain('data-hourly-precip-bar="2"');
    expect(html).toContain('data-hourly-precip-bar="3"');
    expect(html).toContain('data-hourly-precip-bar="14"');
    expect(html).not.toContain('data-hourly-precip-bar="0"');
    expect(html).not.toContain('data-hourly-precip-bar="4"');

    // Forecast PoP bands (3 six-hour bands)
    expect(html).toContain('data-hourly-pop-band="6-12"');
    expect(html).toContain('data-hourly-pop-band="12-18"');
    expect(html).toContain('data-hourly-pop-band="18-24"');

    // 12 jikiban slots
    const slotMatches = [...html.matchAll(/data-hourly-jikiban-slot="\d+"/g)];
    expect(slotMatches).toHaveLength(12);
    // Without honmeiStar, green (#15803d) must not appear at all
    expect(html).not.toContain(JIKIBAN_TONE_HEX.good);
    expect(html).toContain(JIKIBAN_TONE_HEX.bad);
    expect(html).toContain(JIKIBAN_TONE_HEX.neutral);

    // Legend appears exactly once with required notes
    const legendMatches = [...html.matchAll(/data-hourly-legend="true"/g)];
    expect(legendMatches).toHaveLength(1);
    expect(html).toContain(JMA_HOURLY_SOURCE.shortLabel);
    expect(html).toContain(JIKIBAN_NOTE);
    expect(html).toContain(JIKIBAN_COMMON_ONLY_NOTE);
  });

  it("renders personal jikiban good/bad/neutral colors and hides common-only note when honmeiStar is set", () => {
    const jikiban = buildHourSlots({
      todayJst: "2026-12-05",
      lon: 139.6917,
      honmeiStar: 1,
    });
    const html = renderToStaticMarkup(
      <HourlyBand hourly={SAMPLE_HOURLY} jikiban={jikiban} />,
    );

    expect(html).toContain(JIKIBAN_TONE_HEX.good);
    expect(html).toContain(JIKIBAN_TONE_HEX.bad);
    expect(html).toContain(JIKIBAN_TONE_HEX.neutral);
    expect(html).not.toContain(JIKIBAN_COMMON_ONLY_NOTE);
    expect(html).toContain(JIKIBAN_NOTE);
  });

  it("renders 1-line failure text when hourly is null without SVG or guessed numbers", () => {
    const html = renderToStaticMarkup(<HourlyBand hourly={null} />);

    expect(html).toContain('data-hourly-failed="true"');
    expect(html).toContain("今日の時間");
    expect(html).toContain(JMA_HOURLY_FAIL_REASON);
    expect(html).not.toContain("<svg");
    expect(html).not.toContain("data-hourly-jikiban");
  });

  it("has no 'use client', no forbidden words, no Tailwind green/red classes, and no text under 10px", () => {
    const files = [
      "src/lib/bunseki/hourly/jmaHourly.ts",
      "src/lib/bunseki/hourly/jikiban.ts",
      "src/lib/bunseki/hourly/index.ts",
      "src/components/bunseki/HourlyBand.tsx",
    ];
    const forbiddenWords = [
      "買い",
      "売り",
      "チャンス",
      "買い時",
      "売り時",
      "おすすめ",
      "予測",
      "見込み",
      "でしょう",
      "目標",
      "上がる見込み",
    ];

    for (const rel of files) {
      const src = fs.readFileSync(path.join(ROOT, rel), "utf8");
      expect(src, `${rel} must not contain 'use client'`).not.toContain(
        "use client",
      );
      for (const word of forbiddenWords) {
        expect(
          src,
          `${rel} must not contain forbidden word "${word}"`,
        ).not.toContain(word);
      }
    }

    const componentSrc = fs.readFileSync(
      path.join(ROOT, "src/components/bunseki/HourlyBand.tsx"),
      "utf8",
    );
    // No Tailwind green/red/emerald/rose/theme-good/theme-bad classes
    expect(componentSrc).not.toMatch(
      /emerald|rose-|red-\d|green-|theme-good|theme-bad/,
    );
    // No text smaller than 10px
    for (const m of componentSrc.matchAll(/text-\[(\d+)px\]/g)) {
      expect(Number(m[1])).toBeGreaterThanOrEqual(10);
    }
    // No <p> with <= 11px text
    expect(componentSrc).not.toMatch(
      /<p className="[^"]*text-\[(?:[0-9]|1[01])px\][^"]*"/,
    );
  });
});
