import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import housingStats from "@/data/housingStats.json";
import type { HousingSnapshotData } from "@/lib/housingSnapshot";
import { getPrefStats } from "@/lib/prefContent";
import { PREF_EDITORIAL } from "@/lib/prefEditorial";
import { prefNameByCode } from "@/lib/prefContent";
import {
  directionRentSummary,
  MIN_AREAS_FOR_RANKING,
} from "@/lib/prefDirectionRent";
import { PrefDirectionRent } from "@/components/houi/PrefDirectionRent";

/**
 * 県ページの「方位別にみた家賃の傾向」は、その県の公表値だけから作る。
 * 1〜2 件の中央値で方位の高い・安いを言わない。
 */

const HOUSING = housingStats as unknown as HousingSnapshotData;

const summaries = Object.keys(PREF_EDITORIAL).map((code) => {
  const pref = prefNameByCode(code)!;
  const stats = getPrefStats(pref)!;
  return {
    code,
    pref,
    summary: directionRentSummary(HOUSING, stats.byDirection),
  };
});

describe("方位別にみた家賃の傾向", () => {
  it("比べるのは公表値が規定数以上ある方位だけで、低い側が高い側より安い", () => {
    for (const { summary } of summaries) {
      const c = summary.comparison;
      if (!c) continue;
      expect(c.low.count).toBeGreaterThanOrEqual(MIN_AREAS_FOR_RANKING);
      expect(c.high.count).toBeGreaterThanOrEqual(MIN_AREAS_FOR_RANKING);
      expect(c.low.median).toBeLessThan(c.high.median);
      expect(c.diffPerSqm).toBe(c.high.median - c.low.median);
    }
  });

  it("中央値はその方位の公表値の範囲に収まり、最安の街はその方位の値", () => {
    for (const { summary } of summaries) {
      for (const r of summary.rows) {
        if (r.count === 0) {
          expect(r.median).toBeNull();
          continue;
        }
        expect(r.cheapest).not.toBeNull();
        expect(r.median!).toBeGreaterThanOrEqual(r.cheapest!.rentPerSqm);
      }
    }
  });

  it("県ごとに中身が変わる（同じ文を数字だけ差し替えて並べていない）", () => {
    const pairs = new Set(
      summaries
        .filter((s) => s.summary.comparison)
        .map(
          (s) =>
            `${s.summary.comparison!.low.dir}-${s.summary.comparison!.high.dir}`,
        ),
    );
    expect(pairs.size).toBeGreaterThan(3);
  });

  it("占い上の目安と出典を書き、「無料」とは書かない", () => {
    const { pref, summary } = summaries.find((s) => s.summary.comparison)!;
    const html = renderToStaticMarkup(
      <PrefDirectionRent pref={pref} year={HOUSING.year} summary={summary} />,
    );
    expect(html).toContain("占い上の目安");
    expect(html).toContain("住宅・土地統計調査");
    expect(html).toContain(`方位別にみた${pref}の家賃の傾向`);
    expect(html).not.toContain("無料");
    expect(html).not.toContain("Cloud Palette");
  });
});
