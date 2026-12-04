import { describe, expect, it } from "vitest";
import {
  SOCIAL_LINK_ROWS,
  cpiRuleDate,
  socialDatedRowsAround,
  socialDatedRowsForYear,
} from "@/lib/timing/socialCalendar";

describe("socialCalendar", () => {
  it("computes CPI rule dates", () => {
    expect(cpiRuleDate(2025, 10)).toBe("2025-10-24");
    expect(cpiRuleDate(2026, 12)).toBe("2026-12-18");
  });

  it("returns dated rows around a month in date order including land price notice", () => {
    const rows = socialDatedRowsAround(2026, 3);
    expect(rows.some((r) => r.id === "chika-koji-2026")).toBe(true);
    const dates = rows.map((r) => r.date);
    const sorted = [...dates].sort((a, b) => a.localeCompare(b));
    expect(dates).toEqual(sorted);
  });

  it("returns 12 CPI rows and 2 land price rows for a full year", () => {
    const rows = socialDatedRowsForYear(2026);
    expect(rows.filter((r) => r.id.startsWith("cpi-"))).toHaveLength(12);
    expect(rows.filter((r) => r.id.startsWith("chika-koji-"))).toHaveLength(1);
    expect(rows.filter((r) => r.id.startsWith("chika-chosa-"))).toHaveLength(1);
  });

  it("includes required link rows with expected quote policy", () => {
    const byId = new Map(SOCIAL_LINK_ROWS.map((r) => [r.id, r]));
    expect(byId.has("boj-mpm")).toBe(true);
    expect(byId.has("flat35")).toBe(true);
    expect(byId.has("senkyo")).toBe(true);
    expect(byId.get("boj-mpm")?.quote).toBeNull();
    expect(byId.get("senkyo")?.quote).toBeNull();
  });
});
