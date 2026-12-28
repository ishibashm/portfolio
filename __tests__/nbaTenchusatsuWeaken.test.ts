import { describe, expect, it } from "vitest";
import {
  TENCHUSATSU_WEAK_NOTE,
  attenuateTowardNeutral,
  summarizeTenchusatsu,
  tenchusatsuModeFrom,
  voidScopesOf,
} from "@/utils/tenchusatsuPolicy";

/**
 * NBA 系（/api/nba・/api/relocation/nba-evaluate）でも天中殺は
 * **禁止しない・弱める**（2026-11-02 本人決定）。止めるのは strict などを
 * 明示したときだけ。
 */
describe("NBA 向けの天中殺の要約", () => {
  const inVoid = { year: false, month: false, day: true };

  it("既定（weaken）は止めず、弱めて注記を付ける", () => {
    const s = summarizeTenchusatsu(inVoid, tenchusatsuModeFrom(undefined));
    expect(s.mode).toBe("weaken");
    expect(s.blocksMove).toBe(false);
    expect(s.inVoidPeriod).toBe(true);
    expect(s.attenuation).toBe(0.6);
    expect(s.note).toBe(TENCHUSATSU_WEAK_NOTE);
  });

  it("strict を明示したときだけ止める", () => {
    const s = summarizeTenchusatsu(inVoid, tenchusatsuModeFrom("strict"));
    expect(s.blocksMove).toBe(true);
    expect(s.attenuation).toBe(1);
  });

  it("不正な値は既定に落ちる", () => {
    expect(tenchusatsuModeFrom("nope")).toBe("weaken");
    expect(tenchusatsuModeFrom(3)).toBe("weaken");
  });

  it("空亡に当たらない日は何もしない", () => {
    const s = summarizeTenchusatsu(
      { year: false, month: false, day: false },
      "weaken",
    );
    expect(s).toMatchObject({ blocksMove: false, attenuation: 1, note: "" });
  });

  it("voidScopesOf は年・月・日の支を見る", () => {
    expect(
      voidScopesOf(["午", "未"], {
        yearZodiac: "午",
        monthZodiac: "子",
        dayZodiac: "未",
      }),
    ).toEqual({ year: true, month: false, day: true });
  });

  it("弱める倍率で 50 へ寄せる", () => {
    expect(attenuateTowardNeutral(100, 0.6)).toBe(80);
    expect(attenuateTowardNeutral(0, 0.6)).toBe(20);
    expect(attenuateTowardNeutral(70, 1)).toBe(70);
  });
});
