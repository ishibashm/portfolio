import { describe, expect, it } from "vitest";
import {
  buildHourSlots,
  classifyJikibanTone,
  JIKIBAN_COMMON_ONLY_NOTE,
  JIKIBAN_NOTE,
  JIKIBAN_RULE,
  JIKIBAN_TONE_HEX,
} from "@/lib/bunseki/hourly/jikiban";

const TOKYO_LON = 139.6917;
const NAHA_LON = 127.6809;
const DAY_MS = 24 * 60 * 60 * 1000;

describe("jikiban: JIKIBAN_RULE and classifyJikibanTone", () => {
  it("pins the explicit rule thresholds for personal and common-only modes", () => {
    expect(JIKIBAN_RULE).toEqual({
      basis: "hour-board-only",
      personal: {
        goodMinFavorable: 2,
        goodMaxUnfavorable: 2,
        badZeroFavorable: 0,
        badMinUnfavorable: 4,
        badMaxFavorable: 1,
      },
      commonOnly: {
        allowGood: false,
        badMinUnfavorable: 2,
      },
    });
  });

  it("classifies personal tones according to JIKIBAN_RULE", () => {
    expect(classifyJikibanTone(3, 2, true)).toBe("good");
    expect(classifyJikibanTone(2, 2, true)).toBe("good");
    expect(classifyJikibanTone(3, 0, true)).toBe("good");
    expect(classifyJikibanTone(0, 4, true)).toBe("bad");
    expect(classifyJikibanTone(1, 4, true)).toBe("bad");
    expect(classifyJikibanTone(2, 4, true)).toBe("neutral");
    expect(classifyJikibanTone(3, 4, true)).toBe("neutral");
    expect(classifyJikibanTone(1, 2, true)).toBe("neutral");
  });

  it("never produces good without honmeiStar and marks common unfavorable >= 2 as bad", () => {
    expect(classifyJikibanTone(0, 0, false)).toBe("neutral");
    expect(classifyJikibanTone(0, 1, false)).toBe("neutral");
    expect(classifyJikibanTone(0, 2, false)).toBe("bad");
    expect(classifyJikibanTone(4, 0, false)).toBe("neutral");
  });

  it("restricts green and red colors strictly to good and bad tones", () => {
    expect(JIKIBAN_TONE_HEX.good).toBe("#15803d");
    expect(JIKIBAN_TONE_HEX.bad).toBe("#b91c1c");
    expect(JIKIBAN_TONE_HEX.neutral).toBe("#cbd5e1");
    expect(JIKIBAN_TONE_HEX.neutral).not.toBe(JIKIBAN_TONE_HEX.good);
    expect(JIKIBAN_TONE_HEX.neutral).not.toBe(JIKIBAN_TONE_HEX.bad);
  });
});

describe("jikiban: buildHourSlots", () => {
  it("returns 12 slots with xStart/xEnd in [0, 1] computed from actual solar-time JST boundaries", () => {
    const result = buildHourSlots({
      todayJst: "2026-12-05",
      lon: TOKYO_LON,
    });

    expect(result.slots).toHaveLength(12);
    expect(result.note).toBe(JIKIBAN_NOTE);
    expect(result.scopeNote).toBe(JIKIBAN_COMMON_ONLY_NOTE);
    expect(result.hasPersonalStar).toBe(false);
    expect(result.honmeiStar).toBeNull();

    const dayStartMs = Date.parse("2026-12-05T00:00:00+09:00");
    // 子の刻 starts on the previous day in Tokyo (around 22:32 JST), so xStart is clamped to 0
    expect(result.slots[0].branch).toBe("子");
    expect(result.slots[0].start.startsWith("2026-12-04T")).toBe(true);
    expect(result.slots[0].xStart).toBe(0);

    const expectedSlot0End =
      (Date.parse(result.slots[0].end) - dayStartMs) / DAY_MS;
    expect(result.slots[0].xEnd).toBeCloseTo(expectedSlot0End, 6);
    // Must not be rounded to standard 1:00 (1/24) or 2:00 (2/24)
    expect(Math.abs(result.slots[0].xEnd - 1 / 24)).toBeGreaterThan(0.01);

    for (let i = 0; i < result.slots.length; i++) {
      const slot = result.slots[i];
      expect(slot.xStart).toBeGreaterThanOrEqual(0);
      expect(slot.xEnd).toBeLessThanOrEqual(1);
      expect(slot.xEnd).toBeGreaterThan(slot.xStart);
      if (i > 0) {
        const expectedStart = (Date.parse(slot.start) - dayStartMs) / DAY_MS;
        const expectedEnd = (Date.parse(slot.end) - dayStartMs) / DAY_MS;
        expect(slot.xStart).toBeCloseTo(expectedStart, 6);
        expect(slot.xEnd).toBeCloseTo(expectedEnd, 6);
        expect(slot.xStart).toBeCloseTo(result.slots[i - 1].xEnd, 6);
      }
    }
  });

  it("shifts slot boundaries according to longitude (Tokyo vs Naha)", () => {
    const tokyo = buildHourSlots({
      todayJst: "2026-12-05",
      lon: TOKYO_LON,
    });
    const naha = buildHourSlots({
      todayJst: "2026-12-05",
      lon: NAHA_LON,
    });

    // Naha is ~12 degrees west of Tokyo (~48 minutes later in standard clock time)
    const diffMinutes =
      (naha.slots[1].xStart - tokyo.slots[1].xStart) * 24 * 60;
    expect(diffMinutes).toBeGreaterThan(45);
    expect(diffMinutes).toBeLessThan(51);
  });

  it("produces only bad and neutral tones when honmeiStar is omitted", () => {
    const result = buildHourSlots({
      todayJst: "2026-12-05",
      lon: TOKYO_LON,
    });

    const tones = new Set(result.slots.map((s) => s.tone));
    expect(tones.has("good")).toBe(false);
    expect(tones.has("bad")).toBe(true);
    expect(tones.has("neutral")).toBe(true);

    // 五黄中宮のコマは共通の凶が0なので neutral
    const star5Slot = result.slots.find((s) => s.hourStar.number === 5);
    expect(star5Slot).toBeDefined();
    expect(star5Slot!.unfavorableCount).toBe(0);
    expect(star5Slot!.tone).toBe("neutral");
  });

  it("produces personal good/bad/neutral tones when honmeiStar is provided", () => {
    const result = buildHourSlots({
      todayJst: "2026-12-05",
      lon: TOKYO_LON,
      honmeiStar: 1,
    });

    expect(result.hasPersonalStar).toBe(true);
    expect(result.honmeiStar).toBe(1);
    expect(result.scopeNote).toBe(JIKIBAN_NOTE);

    const tones = new Set(result.slots.map((s) => s.tone));
    expect(tones.has("good")).toBe(true);
    expect(tones.has("bad")).toBe(true);
    expect(tones.has("neutral")).toBe(true);

    for (const slot of result.slots) {
      expect(slot.tone).toBe(
        classifyJikibanTone(slot.favorableCount, slot.unfavorableCount, true),
      );
    }
  });
});
