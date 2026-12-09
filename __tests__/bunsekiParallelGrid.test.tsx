import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  BREADTH_NOTE,
  PARALLEL_NOTE,
  ParallelGrid,
} from "@/components/bunseki/ParallelGrid";
import type { TimelineSeriesData } from "@/components/bunseki/TimelineChart";
import type { DatePoint } from "@/lib/bunseki/correlation";
import { TIMELINE_SERIES, type TimelineSeriesId } from "@/lib/bunseki/timeline";

const FROM = "2025-12-01";
const TO = "2026-12-01";

function monthlyPoints(values: number[]): DatePoint[] {
  return values.map((value, i) => {
    const idx = 2025 * 12 + 11 + i;
    const y = Math.floor(idx / 12);
    const m = String((idx % 12) + 1).padStart(2, "0");
    return { date: `${y}-${m}-15`, value };
  });
}

function build(
  overrides: Partial<Record<TimelineSeriesId, Partial<TimelineSeriesData>>>,
): Record<TimelineSeriesId, TimelineSeriesData> {
  const out = {} as Record<TimelineSeriesId, TimelineSeriesData>;
  for (const def of TIMELINE_SERIES) {
    out[def.id] = {
      def,
      ok: true,
      points: monthlyPoints([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]),
      ...overrides[def.id],
    };
  }
  return out;
}

function render(seriesById: Record<TimelineSeriesId, TimelineSeriesData>) {
  return renderToStaticMarkup(
    <ParallelGrid
      range="1y"
      from={FROM}
      to={TO}
      series={TIMELINE_SERIES}
      seriesById={seriesById}
    />,
  );
}

describe("ParallelGrid", () => {
  it("renders one tile per series plus the breadth tile, on a 2-column mobile grid", () => {
    const html = render(build({}));
    expect(html).toContain('id="parallel"');
    expect(html).toMatch(/grid-cols-2[^"]*sm:grid-cols-3[^"]*lg:grid-cols-4/);
    for (const def of TIMELINE_SERIES) {
      expect(html).toContain(`data-parallel-tile="${def.id}"`);
    }
    expect(html).toContain('data-parallel-tile="breadth"');
    expect(html.match(/data-parallel-chart="true"/g) ?? []).toHaveLength(
      TIMELINE_SERIES.length,
    );
    expect(html).toContain(`全${TIMELINE_SERIES.length}指標`);
  });

  it("uses the same time axis ticks on every tile", () => {
    const html = render(build({}));
    const svgs = html.match(/<svg[\s\S]*?<\/svg>/g) ?? [];
    const tickSets = svgs.map((svg) =>
      (svg.match(/<text[^>]*>[^<]+<\/text>/g) ?? []).join("|"),
    );
    expect(new Set(tickSets).size).toBe(1);
    expect(tickSets[0]).toContain("2026/1");
  });

  it("says 取得できませんでした for failed series instead of drawing", () => {
    const html = render(build({ usdjpy: { ok: false, points: [] } }));
    const tile = /data-parallel-tile="usdjpy"[\s\S]*?<\/li>/.exec(html)?.[0];
    expect(tile).toContain("取得できませんでした");
    expect(tile).not.toContain("<svg");
    expect(html.match(/data-parallel-chart="true"/g) ?? []).toHaveLength(
      TIMELINE_SERIES.length - 1,
    );
  });

  it("links every tile to its source", () => {
    const html = render(build({}));
    for (const def of TIMELINE_SERIES) {
      const tile = new RegExp(
        `data-parallel-tile="${def.id}"[\\s\\S]*?</li>`,
      ).exec(html)?.[0];
      expect(tile, def.id).toContain(
        `href="${def.sourceUrl.replace(/&/g, "&amp;")}"`,
      );
    }
  });

  it("counts the share of rising series per month in the breadth tile", () => {
    // 全系列が毎月上がる → 各月 100%
    const html = render(build({}));
    // 棒の <li> が入れ子なので、次のタイルの手前まで切り出す
    const start = html.indexOf('data-parallel-tile="breadth"');
    const end = html.indexOf("data-parallel-tile=", start + 1);
    const tile = html.slice(start, end);
    expect(tile).toContain("100%");
    expect(tile).toContain("13/13本が上がった");
    // 11 か月分（2026-01〜2026-11）。最初の月は比べる前の月が無い
    expect(tile.match(/title="/g) ?? []).toHaveLength(11);
    expect(tile).toContain(BREADTH_NOTE);
  });

  it("shows the in-window position only with enough points", () => {
    const html = render(build({ temp: { points: monthlyPoints([3, 2, 1]) } }));
    const tile = /data-parallel-tile="temp"[\s\S]*?<\/li>/.exec(html)?.[0];
    expect(tile).toContain("位置は出しません");
    const usd = /data-parallel-tile="usdjpy"[\s\S]*?<\/li>/.exec(html)?.[0];
    expect(usd).toMatch(/期間内の位置 96\/100（12点）/);
  });

  it("carries the reading note and avoids green/red and forbidden words", () => {
    const html = render(build({}));
    expect(html).toContain(PARALLEL_NOTE);
    expect(html).not.toMatch(
      /emerald|rose-|red-\d|green-|theme-good|theme-bad|#15803d|#b91c1c/,
    );
    expect(html).not.toMatch(
      /過熱|暴落|買われすぎ|売られすぎ|当たる|儲かる|買い時|売り時|Cloud Paletteでは/,
    );
  });
});
