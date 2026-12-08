import { describe, expect, it } from "vitest";
import { benjaminiHochberg, compareCorrections } from "@/lib/bunseki/fdr";

describe("benjaminiHochberg", () => {
  it("matches hand-calculated adjusted q-values and rejection count for the known m=8 example", () => {
    const pvalues = [0.001, 0.008, 0.039, 0.041, 0.042, 0.06, 0.074, 0.205];
    const res = benjaminiHochberg(pvalues, 0.05);

    expect(res.m).toBe(8);
    expect(res.q).toBe(0.05);
    expect(res.rejectedCount).toBe(2);
    expect(res.threshold).toBeCloseTo((2 / 8) * 0.05, 12);
    expect(res.rejected).toEqual([
      true,
      true,
      false,
      false,
      false,
      false,
      false,
      false,
    ]);

    const expectedQ = [
      0.008,
      0.032,
      0.0672,
      0.0672,
      0.0672,
      0.08,
      (0.074 * 8) / 7,
      0.205,
    ];
    for (let i = 0; i < expectedQ.length; i++) {
      expect(res.adjustedQ[i]).toBeCloseTo(expectedQ[i], 10);
    }

    // Preserves original input order when unsorted
    const shuffled = [0.205, 0.008, 0.042, 0.001, 0.074, 0.039, 0.06, 0.041];
    const resShuffled = benjaminiHochberg(shuffled, 0.05);
    expect(resShuffled.rejected).toEqual([
      false,
      true,
      false,
      true,
      false,
      false,
      false,
      false,
    ]);
    expect(resShuffled.adjustedQ[1]).toBeCloseTo(0.032, 10);
    expect(resShuffled.adjustedQ[3]).toBeCloseTo(0.008, 10);

    // At q=0.10, 7 hypotheses are rejected
    const resQ10 = benjaminiHochberg(pvalues, 0.1);
    expect(resQ10.rejectedCount).toBe(7);
  });

  it("always rejects at least as many hypotheses as Bonferroni, and strictly more on borderline sets", () => {
    const candidates = [
      { label: "H1", p: 0.001 },
      { label: "H2", p: 0.008 },
      { label: "H3", p: 0.039 },
      { label: "H4", p: 0.041 },
      { label: "H5", p: 0.042 },
      { label: "H6", p: 0.06 },
      { label: "H7", p: 0.074 },
      { label: "H8", p: 0.205 },
    ];
    const diff = compareCorrections(candidates, 0.05);
    expect(diff).toHaveLength(8);

    const bonfCount = diff.filter((d) => d.bonferroni).length;
    const fdrCount = diff.filter((d) => d.fdr).length;
    expect(bonfCount).toBe(1);
    expect(fdrCount).toBe(2);
    expect(fdrCount).toBeGreaterThanOrEqual(bonfCount);

    // Every hypothesis rejected by Bonferroni must also be rejected by FDR
    for (const item of diff) {
      if (item.bonferroni) {
        expect(item.fdr).toBe(true);
      }
    }

    const changed = diff.filter((d) => d.bonferroni !== d.fdr);
    expect(changed.map((c) => c.label)).toEqual(["H2"]);
  });

  it("rejects 0 hypotheses when all p-values are large", () => {
    const res = benjaminiHochberg([0.12, 0.25, 0.48, 0.89], 0.05);
    expect(res.rejectedCount).toBe(0);
    expect(res.threshold).toBe(0);
    expect(res.rejected).toEqual([false, false, false, false]);
    expect(res.adjustedQ[3]).toBeCloseTo(0.89, 10);
  });

  it("handles ties, single hypothesis, and empty input", () => {
    // Tied p-values receive identical adjusted q-values
    const tied = benjaminiHochberg([0.02, 0.02, 0.5], 0.05);
    expect(tied.adjustedQ[0]).toBeCloseTo(0.03, 10);
    expect(tied.adjustedQ[1]).toBeCloseTo(0.03, 10);
    expect(tied.adjustedQ[2]).toBeCloseTo(0.5, 10);
    expect(tied.rejected).toEqual([true, true, false]);
    expect(tied.rejectedCount).toBe(2);

    // Single hypothesis
    const singleSig = benjaminiHochberg([0.03], 0.05);
    expect(singleSig.adjustedQ).toEqual([0.03]);
    expect(singleSig.rejected).toEqual([true]);
    expect(singleSig.rejectedCount).toBe(1);
    expect(singleSig.threshold).toBeCloseTo(0.05, 12);

    const singleNo = benjaminiHochberg([0.08], 0.05);
    expect(singleNo.adjustedQ).toEqual([0.08]);
    expect(singleNo.rejected).toEqual([false]);
    expect(singleNo.rejectedCount).toBe(0);
    expect(singleNo.threshold).toBe(0);

    // Empty input
    const empty = benjaminiHochberg([], 0.05);
    expect(empty.m).toBe(0);
    expect(empty.adjustedQ).toEqual([]);
    expect(empty.rejected).toEqual([]);
    expect(empty.rejectedCount).toBe(0);
    expect(empty.threshold).toBe(0);
  });
});
