import { describe, expect, it } from "vitest";
import { fetchMetaphysicalData } from "@/utils/metaphysicalApis";

describe("fetchMetaphysicalData", () => {
  const today = new Date("2026-08-13T00:00:00+09:00");

  it("生年月日が無ければ、生年月日から決まるものを出さない", () => {
    const d = fetchMetaphysicalData(null, today, null);

    expect(d.divineApi.numerology).toBeNull();
    expect(d.astrologyApi.horoscope).toBeNull();
    expect(d.astrologyApi.aspects).toEqual([]);
    expect(d.vedAstro.activeDasha).toBeNull();
    expect(d.chineseMetasoft.daYunPillar).toBeNull();
    expect(d.ziWeiDouShu).toBeUndefined();
    expect(d.nineStarKi).toBeUndefined();
    expect(d.mayaTzolkin).toBeUndefined();
    expect(d.kabbalahTree).toBeUndefined();
    expect(d.humanDesign).toBeUndefined();
  });

  it("当日から決まるものは、生年月日が無くても出す", () => {
    const d = fetchMetaphysicalData(null, today, null);

    expect(d.divineApi.tarot.name).toBeTruthy();
    expect(d.roxyApi.ichingCast.hexagramNumber).toBeGreaterThan(0);
    expect(d.chineseMetasoft.qiMenGate.name).toBeTruthy();
    expect(d.geomancy?.figureName).toBeTruthy();
  });

  it("生年月日があれば、これまでどおり全部出る", () => {
    const d = fetchMetaphysicalData(new Date("1990-01-01T12:00"), today, null);

    expect(d.divineApi.numerology?.lifePathNumber).toBeGreaterThan(0);
    expect(d.astrologyApi.horoscope).toContain("本日の星回り");
    expect(d.astrologyApi.aspects.length).toBeGreaterThan(0);
    expect(d.vedAstro.activeDasha).toBeTruthy();
    expect(d.nineStarKi?.yearStar).toBeTruthy();
    expect(d.humanDesign?.chartType).toBeTruthy();
  });
});
