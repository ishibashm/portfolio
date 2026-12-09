import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  RISING_SHARE_NOTE,
  PARALLEL_NOTE,
  ParallelGrid,
  axisEndLabels,
  GRID_LABEL_OVERRIDES,
  OWNER_ADR_SAMPLE_LABEL,
  OWNER_ADR_SOURCE,
  OWNER_ADR_TITLE,
  positionSpanLabel,
  tileSeriesForTf,
  tileView,
  type GridAxis,
} from "@/components/bunseki/ParallelGrid";
import type { TimelineSeriesData } from "@/components/bunseki/TimelineChart";
import type { Tf } from "@/lib/bunseki/chart/timeframe";
import type { DatePoint } from "@/lib/bunseki/correlation";
import { buildAxis } from "@/lib/bunseki/hero/axis";
import {
  TIMELINE_SERIES,
  type RangeKey,
  type TimelineSeriesId,
} from "@/lib/bunseki/timeline";

const TODAY = "2026-12-01";

function axisOf(range: RangeKey, tf: Tf): GridAxis {
  return buildAxis({ todayJst: TODAY, range, tf });
}

/** 2025-12 から 12 か月、毎月 15 日の点 */
function monthlyPoints(values: number[]): DatePoint[] {
  return values.map((value, i) => {
    const idx = 2025 * 12 + 11 + i;
    const y = Math.floor(idx / 12);
    const m = String((idx % 12) + 1).padStart(2, "0");
    return { date: `${y}-${m}-15`, value };
  });
}

/** from から n 日、毎日の点（値は日ごとに 1 ずつ増える） */
function dailyPoints(from: string, n: number): DatePoint[] {
  const out: DatePoint[] = [];
  const t0 = Date.UTC(
    Number(from.slice(0, 4)),
    Number(from.slice(5, 7)) - 1,
    Number(from.slice(8, 10)),
  );
  for (let i = 0; i < n; i++) {
    out.push({
      date: new Date(t0 + i * 86_400_000).toISOString().slice(0, 10),
      value: i,
    });
  }
  return out;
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

function render(
  seriesById: Record<TimelineSeriesId, TimelineSeriesData>,
  axis: GridAxis = axisOf("1y", "d"),
) {
  return renderToStaticMarkup(
    <ParallelGrid
      axis={axis}
      series={TIMELINE_SERIES}
      seriesById={seriesById}
    />,
  );
}

function tileHtml(html: string, id: string): string {
  const start = html.indexOf(`data-parallel-tile="${id}"`);
  const end = html.indexOf("data-parallel-tile=", start + 1);
  return html.slice(start, end === -1 ? undefined : end);
}

describe("ParallelGrid", () => {
  it("renders one tile per series plus the rising-share tile, on a 2-column mobile grid", () => {
    const html = render(build({}));
    expect(html).toContain('id="parallel"');
    expect(html).toMatch(/grid-cols-2[^"]*sm:grid-cols-3[^"]*lg:grid-cols-4/);
    for (const def of TIMELINE_SERIES) {
      expect(html).toContain(`data-parallel-tile="${def.id}"`);
    }
    expect(html).toContain('data-parallel-tile="rising-share"');
    expect(html.match(/data-parallel-chart="true"/g) ?? []).toHaveLength(
      TIMELINE_SERIES.length,
    );
    expect(html).toContain(`全${TIMELINE_SERIES.length}指標`);
  });

  it("uses the same time axis ticks on every tile", () => {
    const html = render(build({}));
    const svgs = html.match(/<svg[\s\S]*?<\/svg>/g) ?? [];
    const tickSets = svgs.map((svg) =>
      (svg.match(/<line[^>]*>/g) ?? []).join("|"),
    );
    expect(new Set(tickSets).size).toBe(1);
  });

  it("says 取得できませんでした for failed series instead of drawing", () => {
    const html = render(build({ usdjpy: { ok: false, points: [] } }));
    const tile = tileHtml(html, "usdjpy");
    expect(tile).toContain("取得できませんでした");
    expect(tile).not.toContain("<svg");
  });

  it("links every tile to its source", () => {
    const html = render(build({}));
    for (const def of TIMELINE_SERIES) {
      expect(tileHtml(html, def.id), def.id).toContain(
        `href="${def.sourceUrl.replace(/&/g, "&amp;")}"`,
      );
    }
  });

  it("counts the share of rising series per month in the rising-share tile", () => {
    // 全系列が毎月上がる → 各月 100%
    const tile = tileHtml(render(build({})), "rising-share");
    expect(tile).toContain("100%");
    expect(tile).toContain("13/13本が上がった");
    // 表示期間（2025-12-01〜2026-12-01）に入る 11 か月（2026-01〜2026-11）
    expect(tile.match(/title="/g) ?? []).toHaveLength(11);
    expect(tile).toContain(RISING_SHARE_NOTE);
  });

  it("carries the reading note and avoids green/red and forbidden words", () => {
    const html = render(build({}));
    expect(html).toContain(PARALLEL_NOTE);
    expect(html).not.toMatch(
      /emerald|rose-|red-\d|green-|theme-good|theme-bad|#15803d|#b91c1c/,
    );
    expect(html).not.toMatch(
      /過熱|暴落|買われすぎ|売られすぎ|当たる|儲かる|買い時|売り時|的中|Cloud Paletteでは/,
    );
  });
});

describe("足と期間はヒーローの軸に従う（a）", () => {
  it("header shows the same period and bar as the hero axis, including the 5y expansion", () => {
    const html = render(build({}), axisOf("3m", "m"));
    const head = /data-parallel-period="true">([\s\S]*?)<\/p>/.exec(html)?.[1];
    expect(head).toContain("5年・月足");
    expect(head).toContain("月足は5年表示");
    const axis = axisOf("3m", "m");
    expect(head).toContain(axis.from);
  });

  it("weekly bars condense a daily series to one point per ISO week", () => {
    const daily = dailyPoints("2026-09-01", 91);
    const tile = tileSeriesForTf(
      { id: "usdjpy", frequency: "daily" },
      daily,
      "w",
    );
    expect(tile.barLabel).toBe("週足");
    expect(tile.keptOriginal).toBe(false);
    // 2026-09-01(火)〜11-30(月): 週の数だけ、各週の終値
    expect(tile.points.length).toBeLessThanOrEqual(15);
    expect(tile.points.length).toBeGreaterThanOrEqual(13);
    expect(tile.points[tile.points.length - 1].value).toBe(90);
  });

  it("temperature and rainfall are averaged per bar, not closed", () => {
    const daily = dailyPoints("2026-01-01", 31);
    const tile = tileSeriesForTf(
      { id: "temp", frequency: "daily" },
      daily,
      "m",
    );
    expect(tile.barLabel).toBe("月平均");
    expect(tile.points).toEqual([{ date: "2026-01-31", value: 15 }]);
  });

  it("a monthly series stays monthly under daily/weekly bars and says so", () => {
    const m = monthlyPoints([1, 2, 3]);
    for (const tf of ["d", "w"] as const) {
      const tile = tileSeriesForTf(
        { id: "watcher-tokai", frequency: "monthly" },
        m,
        tf,
      );
      expect(tile.keptOriginal).toBe(true);
      expect(tile.barLabel).toBe("月次のまま");
      expect(tile.points).toEqual(m); // 日次に埋めない
    }
  });

  it("a weekly series stays weekly under daily bars but is condensed under monthly bars", () => {
    const weekly: DatePoint[] = [
      { date: "2026-10-06", value: 1 },
      { date: "2026-10-13", value: 2 },
      { date: "2026-10-27", value: 3 },
      { date: "2026-11-03", value: 4 },
    ];
    const d = tileSeriesForTf(
      { id: "cot-jpy", frequency: "weekly" },
      weekly,
      "d",
    );
    expect(d.barLabel).toBe("週次のまま");
    expect(d.points).toHaveLength(4);
    const m = tileSeriesForTf(
      { id: "cot-jpy", frequency: "weekly" },
      weekly,
      "m",
    );
    expect(m.barLabel).toBe("月足");
    expect(m.points.map((p) => p.value)).toEqual([3, 4]);
  });

  it("yearly bars take the yearly close of a monthly series", () => {
    const m = monthlyPoints([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    const tile = tileSeriesForTf(
      { id: "cpi-car", frequency: "monthly" },
      m,
      "y",
    );
    expect(tile.barLabel).toBe("年足");
    expect(tile.points.map((p) => p.value)).toEqual([1, 12]);
  });

  it("each tile labels its bar on the card", () => {
    const html = render(
      build({ usdjpy: { points: dailyPoints("2026-06-01", 180) } }),
      axisOf("1y", "w"),
    );
    expect(tileHtml(html, "usdjpy")).toContain('data-parallel-bar="w"');
    expect(tileHtml(html, "watcher-tokai")).toContain(
      'data-parallel-bar="original"',
    );
    expect(tileHtml(html, "watcher-tokai")).toContain("月次のまま");
  });
});

describe("月次の系列を 3 か月表示で取得失敗と取り違えない（b）", () => {
  // 2026-12-09 に実測した形。月次は月初の日付で、公表は遅れる
  const today = "2026-12-09";
  const axis3m: GridAxis = buildAxis({ todayJst: today, range: "3m", tf: "d" });
  const monthsUpTo = (lastYm: string, n: number): DatePoint[] => {
    const [y, m] = lastYm.split("-").map(Number);
    const out: DatePoint[] = [];
    for (let i = n - 1; i >= 0; i--) {
      const idx = y * 12 + (m - 1) - i;
      const yy = Math.floor(idx / 12);
      const mm = String((idx % 12) + 1).padStart(2, "0");
      out.push({ date: `${yy}-${mm}-01`, value: 100 + (idx % 7) });
    }
    return out;
  };
  const housing = monthsUpTo("2026-04", 229); // 国交省は 4 月分まで公表
  const cpi = monthsUpTo("2026-10", 82);
  const watcher = monthsUpTo("2026-11", 299);

  function html3m() {
    return render(
      build({
        "mansion-aichi": { points: housing },
        "cpi-car": { points: cpi },
        "watcher-tokai": { points: watcher },
      }),
      axis3m,
    );
  }

  it("a series with no value in the period shows its latest value, not 取得できませんでした", () => {
    const tile = tileHtml(html3m(), "mansion-aichi");
    expect(tile).toContain('data-parallel-state="no-value-in-period"');
    expect(tile).not.toContain("取得できませんでした");
    expect(tile).toContain("2026年4月分");
    expect(tile).toContain("この期間に公表された値はまだありません");
  });

  it("a monthly series with one point in the period is drawn, joined from the left edge", () => {
    const tile = tileSeriesForTf(
      { id: "cpi-car", frequency: "monthly" },
      cpi,
      "d",
    );
    const view = tileView(true, tile, axis3m);
    expect(view.state).toBe("drawn");
    expect(view.inPeriod).toBe(1); // 2026-10-01 だけが 2026-09-09 以降
    expect(view.drawPoints.map((p) => p.date)).toEqual([
      "2026-09-01",
      "2026-10-01",
    ]);
    const htmlTile = tileHtml(html3m(), "cpi-car");
    expect(htmlTile).toContain("<polyline");
    expect(htmlTile).toContain("2026年10月分");
  });

  it("position is measured over the past 5 years, not the few points in view", () => {
    const tile = tileSeriesForTf(
      { id: "watcher-tokai", frequency: "monthly" },
      watcher,
      "d",
    );
    const view = tileView(true, tile, axis3m);
    expect(view.inPeriod).toBe(2); // 10-01 と 11-01（窓は 2026-09-08 から）
    expect(view.position?.n).toBe(59); // 2021-12-08 以降の月初 = 2022-01〜2026-11
    expect(tileHtml(html3m(), "watcher-tokai")).toMatch(
      /5年の中の位置 \d+\/100（59点）/,
    );
  });

  it("only a failed fetch says 取得できませんでした", () => {
    const html = render(
      build({ "cpi-car": { ok: false, points: [] } }),
      axis3m,
    );
    expect(tileHtml(html, "cpi-car")).toContain("取得できませんでした");
    expect(tileHtml(html, "cpi-car")).toContain('data-parallel-state="failed"');
  });

  it("points after today are not drawn or used as latest", () => {
    const tile = tileSeriesForTf(
      { id: "usdjpy", frequency: "daily" },
      [
        { date: "2026-12-01", value: 1 },
        { date: "2026-12-08", value: 2 },
        { date: "2026-12-31", value: 99 },
      ],
      "d",
    );
    const view = tileView(true, tile, axis3m);
    expect(view.latest?.value).toBe(2);
    expect(view.drawPoints.map((p) => p.value)).toEqual([1, 2]);
  });
});

describe("横軸の日付は両端の 2 つだけ（c）", () => {
  it("SVG の中に目盛りの文字を置かない（縮んで重なり、端が切れるため）", () => {
    for (const range of ["3m", "1y", "5y"] as const) {
      const html = render(build({}), axisOf(range, "d"));
      const svgs = html.match(/<svg[\s\S]*?<\/svg>/g) ?? [];
      expect(svgs.length).toBeGreaterThan(0);
      for (const svg of svgs) expect(svg).not.toContain("<text");
    }
  });

  it("every drawn tile has exactly two HTML labels: start and end", () => {
    const html = render(build({}), axisOf("1y", "d"));
    const axes =
      html.match(/data-parallel-axis="true">([\s\S]*?)<\/div>/g) ?? [];
    expect(axes).toHaveLength(TIMELINE_SERIES.length);
    for (const a of axes) expect(a.match(/<span>/g) ?? []).toHaveLength(2);
  });

  it("formats month/day for 3 months and year/month otherwise", () => {
    expect(axisEndLabels(axisOf("3m", "d"))).toEqual(["8/31", "12/1"]); // 92 日前
    expect(axisEndLabels(axisOf("1y", "d"))).toEqual(["2025/11", "2026/12"]);
    // 月足は 5 年に広がる（ヒーローと同じ）
    expect(axisEndLabels(axisOf("3m", "m"))).toEqual(["2021/11", "2026/12"]);
  });
});

describe("格子に株価指数の名前を出さない（e）", () => {
  it("the CFTC equity-futures tile uses a neutral label, and S&P appears nowhere in the grid", () => {
    const html = render(build({}));
    const tile = tileHtml(html, "cot-es");
    expect(tile).toContain("米株先物の投機筋の持ち高（CFTC）");
    expect(html).not.toMatch(/S&amp;P|S&P|500/);
  });

  it("only the grid is renamed; the shared series definition keeps its original label", () => {
    const def = TIMELINE_SERIES.find((d) => d.id === "cot-es");
    expect(def?.label).toBe("E-mini S&P 500 COT");
    expect(Object.keys(GRID_LABEL_OVERRIDES)).toEqual(["cot-es"]);
  });
});

describe("位置を測った長さを正しく書く（b の続き）", () => {
  const today = "2026-12-09";
  const axis3m: GridAxis = buildAxis({ todayJst: today, range: "3m", tf: "d" });

  it("a series with only the displayed period does not claim 5 years", () => {
    // 気温は表示期間ぶんしか取得していない
    const temps = dailyPoints(axis3m.from, 92);
    const html = render(build({ temp: { points: temps } }), axis3m);
    const tile = tileHtml(html, "temp");
    expect(tile).not.toContain("5年の中の位置");
    expect(tile).toMatch(/2026\/9\/8以降の中の位置 \d+\/100（92点）/);
  });

  it("a series reaching back 5 years says 5年", () => {
    expect(positionSpanLabel({ from: "2022-01-01" }, today)).toBe("5年");
    expect(positionSpanLabel({ from: "2021-12-08" }, today)).toBe("5年");
    expect(positionSpanLabel({ from: "2024-03-01" }, today)).toBe(
      "2024/3/1以降",
    );
  });
});

describe("公開の割合は「上がった指標の割合」と呼ぶ（2026-12-09 の本人の決定）", () => {
  it("titles the tile 上がった指標の割合 and says it is not the real advance-decline ratio", () => {
    const tile = tileHtml(render(build({})), "rising-share");
    expect(tile).toContain("上がった指標の割合（月ごと）");
    expect(RISING_SHARE_NOTE).toContain("騰落レシオの考え方を応用");
    expect(RISING_SHARE_NOTE).toContain("本物の騰落レシオではありません");
    expect(tile).toContain(RISING_SHARE_NOTE);
  });

  it("does not call the public share 騰落レシオ or 広がり anywhere else on the grid", () => {
    const html = render(build({})).replace(RISING_SHARE_NOTE, "");
    expect(html).not.toContain("騰落レシオ");
    expect(html).not.toContain("広がり");
  });
});

describe("本人だけの騰落レシオ（25日）の札", () => {
  const latest = { date: "2026-12-09", value: 112.34 };
  const okData = (kind: "live" | "sample") => ({
    ok: true as const,
    data: {
      kind,
      latest,
      series: [latest],
      primeCodes: 1600,
      tradingDays: 26,
    },
  });
  function renderWith(
    ownerAdr: Parameters<typeof ParallelGrid>[0]["ownerAdr"],
  ) {
    return renderToStaticMarkup(
      <ParallelGrid
        axis={axisOf("1y", "d")}
        series={TIMELINE_SERIES}
        seriesById={build({})}
        ownerAdr={ownerAdr}
      />,
    );
  }

  it("is not rendered at all without owner data (匿名・別の利用者では page が null を渡す)", () => {
    for (const html of [render(build({})), renderWith(null)]) {
      expect(html).not.toContain('data-parallel-tile="owner-adr"');
      expect(html).not.toContain(OWNER_ADR_TITLE);
      expect(html).not.toContain("J-Quants");
    }
  });

  it("shows the current value, date, source and only a neutral 100 line for the owner", () => {
    const tile = tileHtml(renderWith(okData("live")), "owner-adr");
    expect(tile).toContain(OWNER_ADR_TITLE);
    expect(tile).toContain("112.3");
    expect(tile).toContain("12/09");
    expect(tile).toContain(OWNER_ADR_SOURCE);
    expect(tile.match(/data-owner-adr-baseline="/g) ?? []).toEqual([
      'data-owner-adr-baseline="',
    ]);
    expect(tile).toContain('data-owner-adr-baseline="100"');
    expect(tile).not.toContain(OWNER_ADR_SAMPLE_LABEL);
    expect(tile).not.toMatch(
      /買われすぎ|売られすぎ|過熱|暴落|的中|当たる|儲かる|買い時|売り時|買い|売り|120|70/,
    );
  });

  it("labels sample data so it cannot pass for real values", () => {
    const tile = tileHtml(renderWith(okData("sample")), "owner-adr");
    expect(tile).toContain(OWNER_ADR_SAMPLE_LABEL);
    expect(tile).toContain('data-owner-adr-sample="true"');
  });

  it("says 取得できませんでした on failure and explains a null value", () => {
    expect(
      tileHtml(renderWith({ ok: false, reason: "x" }), "owner-adr"),
    ).toContain("取得できませんでした");
    const nullValue = {
      ok: true as const,
      data: {
        ...okData("live").data,
        latest: { date: "2026-12-09", value: null },
      },
    };
    expect(tileHtml(renderWith(nullValue), "owner-adr")).toContain(
      "値を出せません",
    );
  });

  it("uses no green/red", () => {
    const tile = tileHtml(renderWith(okData("live")), "owner-adr");
    expect(tile).not.toMatch(
      /emerald|rose-|red-\d|green-|theme-good|theme-bad|#15803d|#b91c1c/,
    );
  });
});
