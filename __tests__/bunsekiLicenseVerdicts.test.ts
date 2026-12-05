import { describe, expect, it } from "vitest";
import {
  LICENSE_CHECKED_AT,
  LICENSE_VERDICTS,
} from "@/lib/bunseki/licenseVerdicts";

describe("licenseVerdicts", () => {
  it("has https:// URLs for every basis entry", () => {
    expect(LICENSE_CHECKED_AT).toBe("2026-12-05（JST）");
    expect(LICENSE_VERDICTS.length).toBeGreaterThan(0);

    for (const row of LICENSE_VERDICTS) {
      for (const b of row.basis) {
        expect(b.url.startsWith("https://")).toBe(true);
        expect(b.label.length).toBeGreaterThan(0);
      }
    }
  });

  it("has at least one basis entry for every omitted ('載せない') row", () => {
    const omitted = LICENSE_VERDICTS.filter((r) => r.verdict === "載せない");
    expect(omitted.length).toBeGreaterThan(0);
    for (const row of omitted) {
      expect(row.basis.length).toBeGreaterThanOrEqual(1);
    }
  });

  it("includes VIX, Nikkei, S&P500, TOPIX, Dow, Nasdaq, SOX, Gold, Bitcoin, and WTI", () => {
    const names = LICENSE_VERDICTS.map((r) => r.name);
    const requiredSubstrings = [
      "VIX",
      "日経平均",
      "S&P 500",
      "TOPIX",
      "ダウ",
      "ナスダック",
      "SOX",
      "金",
      "ビットコイン",
      "原油",
    ];
    for (const sub of requiredSubstrings) {
      expect(names.some((n) => n.includes(sub))).toBe(true);
    }
  });
});
