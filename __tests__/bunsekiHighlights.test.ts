import { describe, expect, it } from "vitest";
import { EVENT_DEFS } from "@/lib/bunseki/calendarEvents";
import type { CorrelationCell } from "@/lib/bunseki/correlation";
import type {
  EventComparisonsResult,
  FlagComparison,
} from "@/lib/bunseki/eventComparison";
import {
  classifyVerdict,
  correlationStrength,
  formatCorrelationLife,
  formatCorrelationPlain,
  formatCorrelationRelation,
  topCorrelations,
  upcomingEvents,
} from "@/lib/bunseki/highlights";

function makeCell(
  r: number | null,
  n: number,
  p: number | null,
  basis: "daily" | "weekly" = "daily",
): CorrelationCell {
  return {
    r,
    n,
    p,
    significant: p !== null && p < 0.05,
    basis,
  };
}

function makeComp(
  n: number,
  mean: number,
  upRatio: number,
  welchP: number | null,
  permP: number | null,
  fdrQ: number | null = null,
): FlagComparison {
  return {
    inGroup: { n, mean, median: mean, upRatio },
    outGroup: { n: 200, mean: 0, median: 0, upRatio: 0.5 },
    diffMean: mean,
    welchT: 1.5,
    welchP,
    permP,
    fdrQ,
    fdrRejected: fdrQ !== null && fdrQ <= 0.05,
  };
}

describe("highlights", () => {
  it("ranks topCorrelations by |r|, excludes forbidden pairs, and formats text", () => {
    const defs = [
      { id: "usdjpy", label: "ドル円" },
      { id: "us10y", label: "米10年債" },
      { id: "cpanxw", label: "CP-ANX-W" },
      { id: "cot-vix", label: "VIX先物 COT" },
      { id: "temp", label: "名古屋の平均気温" },
      { id: "precip", label: "名古屋の降水量" },
    ];
    const len = defs.length;
    const matrix: CorrelationCell[][] = Array.from({ length: len }, () =>
      Array.from({ length: len }, () => makeCell(0, 100, 0.9)),
    );

    // usdjpy x us10y: +0.34, n=242, p=0.001 (included)
    matrix[0][1] = makeCell(0.34, 242, 0.001, "daily");
    // cpanxw x cot-vix: +0.95 (excluded: cpanxw with cot-*)
    matrix[2][3] = makeCell(0.95, 52, 0.0001, "weekly");
    // temp x precip: -0.60 (excluded: temp x precip)
    matrix[4][5] = makeCell(-0.6, 200, 0.0001, "daily");
    // cpanxw x precip weekly: -0.70 (excluded: precip with weekly basis)
    matrix[2][5] = makeCell(-0.7, 50, 0.001, "weekly");
    // usdjpy x temp: -0.15, n=240, p=0.02 (included, weak)
    matrix[0][4] = makeCell(-0.15, 240, 0.02, "daily");
    // us10y x temp: +0.50, n=20, p=0.01 (excluded: n < 30)
    matrix[1][4] = makeCell(0.5, 20, 0.01, "daily");

    const top = topCorrelations(matrix, defs, "1年", 3, {
      city: "名古屋",
      housingLabel: "愛知県",
      watcherRegionLabel: "東海",
    });
    expect(top).toHaveLength(2);
    expect(top[0].a).toBe("usdjpy");
    expect(top[0].b).toBe("us10y");
    expect(top[0].pairLabel).toBe("ドル円と米国の長期金利");
    expect(top[0].relation).toBe("一緒に動きやすい");
    expect(top[0].life).toBe(
      "過去の傾向では、米金利が上がる日はドル円も上がりやすい。金利のニュースは円安の合図になりやすい",
    );
    expect(top[0].text).toBe(
      "ドル円と米10年債：同じ向きに動きやすい +0.34（n=242・1年）",
    );
    expect(top[0].short).toBe("ドル円と米国の長期金利：一緒に動きやすい");
    expect(top[0].stats).toBe("+0.34・n=242");
    expect(top[1].a).toBe("usdjpy");
    expect(top[1].b).toBe("temp");
    expect(top[1].pairLabel).toBe("ドル円と名古屋の気温");
    expect(top[1].relation).toBe("ほぼ関係なし");
    expect(top[1].life).toBe("過去の傾向では、この二つの関係ははっきりしない");
    expect(top[1].text).toBe(
      "ドル円と名古屋の平均気温：逆向きに動きやすい −0.15（n=240・1年）（弱い）",
    );
    expect(top[1].short).toBe("ドル円と名古屋の気温：ほぼ関係なし");
    expect(top[1].stats).toBe("−0.15・n=240");

    for (const item of top) {
      expect(item.life.startsWith("過去の傾向では、")).toBe(true);
      expect(item.life).not.toMatch(/[−+]?0\.\d+|n=\d+|p\s*[=＜<]|%/);
    }
  });

  it("formats correlationStrength and formatCorrelationPlain for known and unknown ids", () => {
    expect(correlationStrength(0.19)).toBe("弱い");
    expect(correlationStrength(-0.53)).toBe("やや強い");
    expect(correlationStrength(0.6)).toBe("強い");

    expect(
      formatCorrelationPlain({
        aId: "usdjpy",
        aLabel: "ドル円",
        bId: "cot-jpy",
        bLabel: "日本円先物 COT",
        r: -0.53,
        basis: "weekly",
      }),
    ).toBe("ドル円が上がる週は、投機筋の円買いが減りやすい（やや強い逆）");

    expect(
      formatCorrelationPlain({
        aId: "unknown-a",
        aLabel: "指標A",
        bId: "unknown-b",
        bLabel: "指標B",
        r: 0.72,
        basis: "monthly",
      }),
    ).toBe("指標Aが上がる月は、指標Bも上がりやすい（強い同じ向き）");
  });

  it("formats formatCorrelationRelation and formatCorrelationLife without statistical numbers", () => {
    expect(formatCorrelationRelation(0.19)).toBe("ほぼ関係なし");
    expect(formatCorrelationRelation(-0.19)).toBe("ほぼ関係なし");
    expect(formatCorrelationRelation(0.2)).toBe("一緒に動きやすい");
    expect(formatCorrelationRelation(-0.2)).toBe("逆に動きやすい");

    // Weak correlation
    expect(
      formatCorrelationLife({
        aId: "usdjpy",
        aLabel: "ドル円",
        bId: "us10y",
        bLabel: "米10年債",
        r: 0.15,
        basis: "daily",
      }),
    ).toBe("過去の傾向では、この二つの関係ははっきりしない");

    // Known pair in both orders
    const expectedUsdjpyCotJpy =
      "過去の傾向では、ドル円が上がる週は投機筋の円買いが減りやすい。円安の局面では、円を買う建玉が細りやすい";
    expect(
      formatCorrelationLife({
        aId: "usdjpy",
        aLabel: "ドル円",
        bId: "cot-jpy",
        bLabel: "日本円先物 COT",
        r: -0.53,
        basis: "weekly",
      }),
    ).toBe(expectedUsdjpyCotJpy);
    expect(
      formatCorrelationLife({
        aId: "cot-jpy",
        aLabel: "日本円先物 COT",
        bId: "usdjpy",
        bLabel: "ドル円",
        r: -0.53,
        basis: "weekly",
      }),
    ).toBe(expectedUsdjpyCotJpy);

    // Known pair with opposite sign falls back without strength parentheses
    expect(
      formatCorrelationLife({
        aId: "usdjpy",
        aLabel: "ドル円",
        bId: "us10y",
        bLabel: "米10年債",
        r: -0.45,
        basis: "daily",
      }),
    ).toBe("過去の傾向では、ドル円が上がる日は、米国の長期金利は下がりやすい");

    // Unknown pair falls back without strength parentheses
    const unknownLife = formatCorrelationLife({
      aId: "unknown-a",
      aLabel: "指標A",
      bId: "unknown-b",
      bLabel: "指標B",
      r: 0.72,
      basis: "monthly",
    });
    expect(unknownLife).toBe(
      "過去の傾向では、指標Aが上がる月は、指標Bも上がりやすい",
    );
    expect(unknownLife).not.toMatch(/[−+]?0\.\d+|n=\d+|p\s*[=＜<]|%/);

    // Region-aware known pair (wti x watcher-tokai)
    expect(
      formatCorrelationLife({
        aId: "wti",
        aLabel: "原油（WTI）",
        bId: "watcher-tokai",
        bLabel: "景気ウォッチャー 近畿DI",
        r: -0.45,
        basis: "monthly",
        regionNames: {
          city: "大阪",
          housingLabel: "大阪府",
          watcherRegionLabel: "近畿",
        },
      }),
    ).toContain("近畿の街の景況感が悪くなりやすい");
  });

  it("classifies all 4 verdicts correctly", () => {
    expect(classifyVerdict(makeComp(4, 0.1, 0.5, 0.01, 0.01, 0.02), 0.05)).toBe(
      "件数不足",
    );
    expect(
      classifyVerdict(makeComp(20, 0.2, 0.7, 0.001, 0.002, 0.02), 0.05),
    ).toBe("補正後も差あり");
    expect(
      classifyVerdict(makeComp(20, 0.1, 0.6, 0.02, 0.03, 0.12), 0.05),
    ).toBe("補正前のみ差あり（偶然の可能性）");
    expect(classifyVerdict(makeComp(20, 0.05, 0.52, 0.4, 0.5, 0.8), 0.05)).toBe(
      "差ははっきりしない",
    );
  });

  it("prioritizes ongoing events and avoids prediction words", () => {
    const comparisons: EventComparisonsResult = {
      testsCount: 10,
      fdrQ: 0.05,
      fdrSignificantCount: 0,
      fdrThreshold: 0,
      rows: EVENT_DEFS.map((event) => ({
        event,
        available: true,
        byTarget: {
          usdjpy: makeComp(24, 0.08, 0.52, 0.4, 0.5, 0.8),
          us10y: null,
          jp10y: null,
        },
      })),
    };

    // 2026-12-28 is inside yearEndRally (ends 2027-01-05)
    const items = upcomingEvents({
      today: "2026-12-28",
      calendarFrom: "2026-12-20",
      calendarTo: "2027-02-28",
      comparisons,
      limit: 5,
    });

    expect(items.length).toBeGreaterThan(0);
    const rally = items.find((it) => it.eventId === "yearEndRally");
    expect(rally).toBeDefined();
    expect(rally?.ongoing).toBe(true);
    expect(rally?.daysUntil).toBe(0);
    expect(rally?.text).toContain("いま〜");
    expect(rally?.text).toContain("残り");
    expect(rally?.short).toMatch(
      /^年末ラリー期間（いま〜\d+\/\d+）：ドル円は過去に上がりやすい傾向は見られない$/,
    );
    expect(rally?.short).not.toContain("差ははっきりしない");

    const futureItem = items.find((it) => !it.ongoing);
    expect(futureItem).toBeDefined();
    expect(futureItem?.short).toMatch(
      /^.+（\d+\/\d+・あと\d+日）：ドル円は過去に上がりやすい傾向は見られない$/,
    );

    const forbidden = ["予測", "上がるでしょう", "下がるでしょう", "目標"];
    for (const item of items) {
      for (const word of forbidden) {
        expect(item.text).not.toContain(word);
        expect(item.short).not.toContain(word);
      }
    }
  });

  it("formats upcomingEvents short with 件数不足 when n < 5", () => {
    const comparisons: EventComparisonsResult = {
      testsCount: 10,
      fdrQ: 0.05,
      fdrSignificantCount: 0,
      fdrThreshold: 0,
      rows: EVENT_DEFS.map((event) => ({
        event,
        available: true,
        byTarget: {
          usdjpy: makeComp(3, 0.05, 0.67, 0.4, 0.5, 0.8),
          us10y: null,
          jp10y: null,
        },
      })),
    };

    const items = upcomingEvents({
      today: "2026-12-05",
      calendarFrom: "2026-12-05",
      calendarTo: "2027-02-28",
      comparisons,
      limit: 3,
    });

    expect(items.length).toBeGreaterThan(0);
    for (const item of items) {
      expect(item.short).toContain("：ドル円の過去データは件数が足りない");
    }
  });

  it("formats upcomingEvents short in plain Japanese for all verdicts", () => {
    const cases: {
      comp: FlagComparison;
      expectedShort: string;
    }[] = [
      {
        comp: makeComp(41, 0.03, 0.56, 0.4, 0.5, 0.8),
        expectedShort: "：ドル円は過去に上がりやすい傾向は見られない",
      },
      {
        comp: makeComp(20, 0.2, 0.7, 0.001, 0.002, 0.02),
        expectedShort: "：ドル円は過去に上がりやすい傾向がある",
      },
      {
        comp: makeComp(20, -0.2, 0.3, 0.001, 0.002, 0.02),
        expectedShort: "：ドル円は過去に下がりやすい傾向がある",
      },
      {
        comp: makeComp(20, 0.1, 0.6, 0.02, 0.03, 0.12),
        expectedShort: "：ドル円に差があるように見えるが、偶然の可能性がある",
      },
      {
        comp: makeComp(20, 0.05, 0.5, null, null, null),
        expectedShort: "：ドル円の過去データは件数が足りない",
      },
    ];

    for (const { comp, expectedShort } of cases) {
      const comparisons: EventComparisonsResult = {
        testsCount: 10,
        fdrQ: 0.05,
        fdrSignificantCount: comp.fdrRejected ? 1 : 0,
        fdrThreshold: comp.fdrRejected ? 0.005 : 0,
        rows: EVENT_DEFS.map((event) => ({
          event,
          available: true,
          byTarget: {
            usdjpy: comp,
            us10y: null,
            jp10y: null,
          },
        })),
      };

      const items = upcomingEvents({
        today: "2026-12-05",
        calendarFrom: "2026-12-05",
        calendarTo: "2027-02-28",
        comparisons,
        limit: 1,
      });

      expect(items).toHaveLength(1);
      expect(items[0].short).toContain(expectedShort);
      expect(items[0].short).not.toMatch(/上昇\d+%|平均|n=\d+|p\s*[=＜<]|%/);
    }
  });
});
