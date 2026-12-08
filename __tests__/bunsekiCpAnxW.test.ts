import fs from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import {
  CP_ANX_W_WEIGHT,
  contractScore,
  cpAnxW,
  cpAnxWSeries,
  formatOneDecimal,
} from "@/lib/bunseki/cpAnxW";
import { parseCftcJson } from "@/lib/bunseki/marketParsers";

const FIXTURES_DIR = path.join(__dirname, "fixtures", "bunseki");

function loadCftcFixture() {
  const raw: unknown = JSON.parse(
    fs.readFileSync(path.join(FIXTURES_DIR, "cftc.json"), "utf8"),
  );
  return parseCftcJson(raw);
}

describe("CP-ANX-W v1.0", () => {
  it("reproduces the published golden values for 2026-11-17", () => {
    const rowsByCode = loadCftcFixture();
    const res = cpAnxW(rowsByCode, "2026-11-17");
    expect(res).not.toBeNull();
    if (!res) return;

    expect(res.date).toBe("2026-11-17");
    expect(res.value).toBeCloseTo(79.1667, 3);
    expect(formatOneDecimal(res.value)).toBe("79.2");

    const byCode = Object.fromEntries(res.contracts.map((c) => [c.code, c]));

    const vix = byCode["1170E1"];
    expect(vix.weight).toBe(CP_ANX_W_WEIGHT);
    expect(vix.score.long).toBe(54280);
    expect(vix.score.short).toBe(127196);
    expect(vix.score.oi).toBe(397522);
    expect(vix.score.r).toBeCloseTo(-0.183426, 6);
    expect(vix.score.median).toBeCloseTo(-0.06924, 6);
    expect(vix.score.d).toBeCloseTo(0.114186, 6);
    expect(vix.score.below).toBe(149);
    expect(vix.score.equal).toBe(1);
    expect(vix.score.p).toBeCloseTo(95.8333, 3);

    const es = byCode["13874A"];
    expect(es.weight).toBe(CP_ANX_W_WEIGHT);
    expect(es.score.long).toBe(197833);
    expect(es.score.short).toBe(432811);
    expect(es.score.oi).toBe(2096958);
    expect(es.score.r).toBeCloseTo(-0.112057, 6);
    expect(es.score.median).toBeCloseTo(-0.163288, 6);
    expect(es.score.d).toBeCloseTo(0.051231, 6);
    expect(es.score.below).toBe(127);
    expect(es.score.equal).toBe(1);
    expect(es.score.p).toBeCloseTo(81.7308, 3);

    const jpy = byCode["097741"];
    expect(jpy.weight).toBe(CP_ANX_W_WEIGHT);
    expect(jpy.score.long).toBe(93108);
    expect(jpy.score.short).toBe(116898);
    expect(jpy.score.oi).toBe(390361);
    expect(jpy.score.r).toBeCloseTo(-0.060944, 6);
    expect(jpy.score.median).toBeCloseTo(-0.156682, 6);
    expect(jpy.score.d).toBeCloseTo(0.095738, 6);
    expect(jpy.score.below).toBe(93);
    expect(jpy.score.equal).toBe(1);
    expect(jpy.score.p).toBeCloseTo(59.9359, 3);

    const sumContrib = res.contracts.reduce(
      (acc, c) => acc + c.contribution,
      0,
    );
    expect(sumContrib).toBeCloseTo(res.value, 10);
  });

  it("returns null when a week is missing inside the 156-week window", () => {
    const rowsByCode = loadCftcFixture();
    const vixWithGap = rowsByCode["1170E1"].filter(
      (r) => r.date !== "2026-11-10",
    );
    expect(contractScore(vixWithGap, "2026-11-17")).toBeNull();
  });

  it("builds cpAnxWSeries ascending and includes 2026-11-17 as 79.2", () => {
    const rowsByCode = loadCftcFixture();
    const series = cpAnxWSeries(rowsByCode, 6);
    expect(series.length).toBeLessThanOrEqual(6);
    expect(series.length).toBeGreaterThan(0);
    for (let i = 1; i < series.length; i++) {
      expect(series[i].date > series[i - 1].date).toBe(true);
    }
    const nov17 = series.find((p) => p.date === "2026-11-17");
    expect(nov17).toBeDefined();
    if (nov17) {
      expect(formatOneDecimal(nov17.value)).toBe("79.2");
    }
  });
});
