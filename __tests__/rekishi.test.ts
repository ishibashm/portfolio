import { describe, expect, it } from "vitest";
import {
  REKISHI_ITEMS,
  groupRekishiItems,
  parseRekishiFilter,
  parseRekishiOrder,
} from "@/lib/timing/rekishi";

describe("rekishi data and helpers", () => {
  it("has 19 valid items with sequential numbers, unique ids, and https sources", () => {
    expect(REKISHI_ITEMS).toHaveLength(19);
    expect(REKISHI_ITEMS.map((item) => item.no)).toEqual(
      Array.from({ length: 19 }, (_, i) => i + 1),
    );
    const ids = new Set(REKISHI_ITEMS.map((item) => item.id));
    expect(ids.size).toBe(19);

    for (const item of REKISHI_ITEMS) {
      expect(item.basis.trim().length).toBeGreaterThan(0);
      expect(item.factOrLore.trim().length).toBeGreaterThan(0);
      expect(item.placement.trim().length).toBeGreaterThan(0);
      expect(item.sources.length).toBeGreaterThanOrEqual(1);
      expect(item.sources.some((s) => s.url.startsWith("https://"))).toBe(true);
    }
  });

  it("groups items by era and filters modern items", () => {
    const eraAll = groupRekishiItems("era", "all");
    const total = eraAll.reduce((sum, g) => sum + g.items.length, 0);
    expect(total).toBe(19);

    const kindModern = groupRekishiItems("kind", "modern");
    const modernItems = kindModern.flatMap((g) => g.items);
    expect(modernItems).toHaveLength(5);
    expect(modernItems.every((item) => item.kind === "probability")).toBe(true);
  });

  it("parses order and filter with safe defaults", () => {
    expect(parseRekishiOrder(undefined)).toBe("era");
    expect(parseRekishiOrder("unknown")).toBe("era");
    expect(parseRekishiOrder("kind")).toBe("kind");

    expect(parseRekishiFilter(undefined)).toBe("all");
    expect(parseRekishiFilter("unknown")).toBe("all");
    expect(parseRekishiFilter("fortune")).toBe("fortune");
    expect(parseRekishiFilter("history")).toBe("history");
    expect(parseRekishiFilter("modern")).toBe("modern");
  });
});
