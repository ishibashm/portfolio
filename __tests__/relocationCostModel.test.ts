import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import type { HedonicModel } from "@/utils/marketStats";
import {
  computeCost,
  hedonicEstimate,
  parseCostInput,
  renewals,
  rentPosition,
  yen,
} from "@/utils/relocationCostModel";

describe("renewals", () => {
  it("computes expected renewal counts for 1..5 years", () => {
    expect(renewals(1)).toBe(0);
    expect(renewals(2)).toBe(0);
    expect(renewals(3)).toBe(1);
    expect(renewals(4)).toBe(1);
    expect(renewals(5)).toBe(2);
  });
});

describe("computeCost", () => {
  it("computes known 2-year example accurately", () => {
    const res = computeCost({
      rent: 80000,
      mgmt: 5000,
      years: 2,
      initCost: 400000,
      initMonths: 4.5,
      moveCost: 100000,
      renewFee: 80000,
      commuteFare: 0,
      oneWayMin: null,
      workDays: null,
      prepDays: 20,
      margin: 0.15,
    });

    expect(res.months).toBe(24);
    expect(res.monthlyShown).toBe(85000);
    expect(res.init).toBe(400000);
    expect(res.initIsPlaceholder).toBe(false);
    expect(res.renewals).toBe(0);
    expect(res.total).toBe(2540000);
    expect(res.effectiveMonthly).toBeCloseTo(2540000 / 24, 6);
    expect(res.extraPerMonth).toBeCloseTo(2540000 / 24 - 85000, 6);
    expect(res.totalHigh).toBe(2540000 + 0.15 * 500000);
    expect(res.prepDaysHigh).toBe(23);
  });

  it("uses placeholder initial cost when initCost is null", () => {
    const res = computeCost({
      rent: 80000,
      mgmt: 5000,
      years: 2,
      initCost: null,
      initMonths: 4.5,
      moveCost: 100000,
      renewFee: 0,
      commuteFare: 0,
      oneWayMin: 30,
      workDays: 20,
      prepDays: null,
      margin: 0.15,
    });

    expect(res.initIsPlaceholder).toBe(true);
    expect(res.init).toBe(85000 * 4.5);
    expect(res.commuteHoursPerMonth).toBe(20);
    expect(res.commuteHoursTotal).toBe(480);
  });
});

describe("parseCostInput", () => {
  it("parses formatted yen, full-width digits, and man-yen", () => {
    const r1 = parseCostInput({ rent: "80,000円", mgmt: "５，０００円" });
    expect(r1.ok).toBe(true);
    if (r1.ok) {
      expect(r1.input.rent).toBe(80000);
      expect(r1.input.mgmt).toBe(5000);
      expect(r1.input.years).toBe(2);
      expect(r1.input.margin).toBe(0.15);
      expect(r1.input.initMonths).toBe(4.5);
    }

    const r2 = parseCostInput({ rent: "８００００" });
    expect(r2.ok).toBe(true);
    if (r2.ok) {
      expect(r2.input.rent).toBe(80000);
    }

    const r3 = parseCostInput({ rent: "８万" });
    expect(r3.ok).toBe(true);
    if (r3.ok) {
      expect(r3.input.rent).toBe(80000);
    }
  });

  it("returns errors on negative values or missing rent", () => {
    const missing = parseCostInput({});
    expect(missing.ok).toBe(false);

    const negativeRent = parseCostInput({ rent: "-1000" });
    expect(negativeRent.ok).toBe(false);

    const negativeMove = parseCostInput({ rent: "80000", moveCost: "-5000" });
    expect(negativeMove.ok).toBe(false);
  });
});

describe("hedonicEstimate", () => {
  const model: HedonicModel = {
    beta: [9.5, 0.55, -0.012, -0.015],
    r2: 0.7,
    n: 1000,
    effects: {
      sizeElasticityPct: 5.4,
      agePctPerYear: -1.19,
      stationPctPerMin: -1.49,
    },
  };

  it("matches exp(b0 + b1*ln(area) + b2*age + b3*walk) and scenario ratio", () => {
    const est5 = hedonicEstimate(model, 30, 10, 5, 90000);
    const est15 = hedonicEstimate(model, 30, 10, 15, 90000);
    expect(est5).not.toBeNull();
    expect(est15).not.toBeNull();
    if (!est5 || !est15) return;

    const expected5 = Math.exp(
      9.5 + 0.55 * Math.log(30) + -0.012 * 10 + -0.015 * 5,
    );
    expect(est5.theoretical).toBeCloseTo(expected5, 6);
    expect(est5.deviationPct).toBeCloseTo((90000 / expected5 - 1) * 100, 6);
    expect(est5.unexplainedPct).toBeCloseTo(30, 6);

    // Consistency with HedonicFactorTable scenarioOf station10: exp(10 * b3)
    expect(est15.theoretical / est5.theoretical).toBeCloseTo(
      Math.exp(10 * model.beta[3]),
      8,
    );
  });

  it("returns null when model is null or area <= 0", () => {
    expect(hedonicEstimate(null, 30, 10, 5, 90000)).toBeNull();
    expect(hedonicEstimate(model, 0, 10, 5, 90000)).toBeNull();
    expect(hedonicEstimate(model, null, 10, 5, 90000)).toBeNull();
  });
});

describe("rentPosition and yen", () => {
  it("classifies rent against quartiles and formats yen", () => {
    const dist = {
      n: 100,
      mean: 80000,
      sd: 15000,
      p10: 55000,
      p25: 65000,
      median: 80000,
      p75: 95000,
      p90: 110000,
      skewness: 0.5,
      kurtosis: 3,
      cv: 15000 / 80000,
    };
    expect(rentPosition(dist, 60000)).toBe("p25未満");
    expect(rentPosition(dist, 70000)).toBe("p25〜中央値");
    expect(rentPosition(dist, 90000)).toBe("中央値〜p75");
    expect(rentPosition(dist, 100000)).toBe("p75以上");

    expect(yen(123000)).toBe("12.3万円");
    expect(yen(9800)).toBe("9,800円");
  });
});

describe("site policy invariants", () => {
  const root = process.cwd();
  const nonTestFiles = [
    "src/utils/relocationCostModel.ts",
    "src/components/relocation/MoveCostCards.tsx",
    "src/app/relocation/total-cost/page.tsx",
  ];

  const forbiddenTokens = [
    "use client",
    "localStorage",
    "emerald",
    "rose-",
    "red-",
    "green-",
    "theme-good",
    "theme-bad",
  ];

  it("forbids client JS, localStorage, and green/red tokens in all 3 new files", () => {
    for (const relPath of nonTestFiles) {
      const src = readFileSync(resolve(root, relPath), "utf8");
      for (const token of forbiddenTokens) {
        expect(src, `${relPath} must not contain "${token}"`).not.toContain(
          token,
        );
      }
    }
  });

  it("ensures relocationCostModel.ts and MoveCostCards.tsx do not import ephemerisEngine or auspiciousDays", () => {
    for (const relPath of [
      "src/utils/relocationCostModel.ts",
      "src/components/relocation/MoveCostCards.tsx",
    ]) {
      const src = readFileSync(resolve(root, relPath), "utf8");
      expect(src).not.toContain("ephemerisEngine");
      expect(src).not.toContain("auspiciousDays");
    }
  });
});
