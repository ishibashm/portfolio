// @vitest-environment node
import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";
import { Solar } from "lunar-javascript";
import { kanshiAt, solarTermsForYear } from "@/lib/kanshi";
import { JIKKAN, JUNISHI } from "@/utils/tenchusatsuCore";

/**
 * 公開記事の数値を暦の計算と照合する。
 *
 * 記事 daiun-start-age-calculation は「1979 年 6 月 15 日 12 時生まれ」を例に、
 * 年柱・月柱、前後の節入り（芒種・小暑）までの間隔、立運の年齢（男性
 * 約 2 歳 11 か月・女性 約 7 歳 6 か月）、大運の干支の並びを**具体的な値**で
 * 書いている。記事は散文なので、暦の計算を直しても誰も気付かない
 * （#656・#657 で別の記事に起きた）。サイトの節気計算と、記事が「一致を
 * 確かめた」と書く lunar-javascript の大運に当てる。
 *
 * 記事の文の形が変わったら、このテストも一緒に直すこと。
 */

const md = readFileSync(
  join(__dirname, "../content/blog/daiun-start-age-calculation.md"),
  "utf-8",
).replace(/\*\*/g, "");

const BIRTH = Date.parse("1979-06-15T12:00:00+09:00");
const HOUR = 3_600_000;
const terms = solarTermsForYear(1979);
const at = (name: string) =>
  Date.parse(terms.find((t) => t.name === name)!.atJst);

/**
 * 記事の換算（3 日＝1 年、1 日＝4 か月、1 時辰＝2 時間＝10 日）で、
 * 間隔を「年・か月」にする。日の端数は 30 日＝1 か月で繰り上げない
 * （記事も「約」で丸めている）。
 */
function startAge(ms: number) {
  const hours = Math.abs(ms) / HOUR;
  const days = Math.floor(hours / 24);
  const shichen = Math.round((hours - days * 24) / 2);
  let months = Math.floor(days / 3) * 12 + (days % 3) * 4;
  months += Math.floor((shichen * 10) / 30);
  return { years: Math.floor(months / 12), months: months % 12 };
}

/** 月柱から六十干支を 1 つずつ進める（順行 +1 / 逆行 -1） */
function daiunSequence(monthPillar: string, step: 1 | -1, n: number) {
  const idx = Array.from({ length: 60 }, (_, k) => k).find(
    (k) => JIKKAN[k % 10] + JUNISHI[k % 12] === monthPillar,
  )!;
  return Array.from({ length: n }, (_, i) => {
    const k = (((idx + step * (i + 1)) % 60) + 60) % 60;
    return JIKKAN[k % 10] + JUNISHI[k % 12];
  });
}

describe("記事: 1979 年 6 月 15 日 12 時生まれ", () => {
  const pillars = kanshiAt(new Date(BIRTH));

  it("年柱は己未（陰年）、月柱は庚午", () => {
    expect(md).toContain("年柱は己未（つちのとひつじ）");
    expect(md).toContain("月柱は庚午（かのえうま）");
    expect(md).toContain("(1979−4)÷60の余り55");
    expect(pillars.year).toBe("己未");
    expect(pillars.month).toBe("庚午");
    expect((1979 - 4) % 60).toBe(55);
    // 己は陰干（偶数番が陽、奇数番が陰）
    expect(JIKKAN.indexOf("己") % 2).toBe(1);
  });

  it("前の節は芒種（6 月 6 日 16 時ごろ）、次の節は小暑（7 月 8 日 2 時半ごろ）", () => {
    expect(md).toContain("前の節は芒種（6月6日16時ごろ）");
    expect(md).toContain("次の節は小暑（7月8日2時半ごろ）");
    const boshu = new Date(at("芒種") + 9 * HOUR);
    const shosho = new Date(at("小暑") + 9 * HOUR);
    expect([
      boshu.getUTCMonth() + 1,
      boshu.getUTCDate(),
      boshu.getUTCHours(),
    ]).toEqual([6, 6, 16]);
    expect([shosho.getUTCMonth() + 1, shosho.getUTCDate()]).toEqual([7, 8]);
    // 2 時半ごろ: 2 時台
    expect(shosho.getUTCHours()).toBe(2);
    // 生まれた日を挟む節はこの 2 つ（間に別の節が無い）
    const sections = terms
      .filter((t) => t.changesMonth)
      .map((t) => Date.parse(t.atJst));
    expect(sections.filter((s) => s > at("芒種") && s < at("小暑"))).toEqual(
      [],
    );
    expect(at("芒種") < BIRTH && BIRTH < at("小暑")).toBe(true);
  });

  it("男性（陰年・逆行）: 芒種まで約 8 日 20 時間、立運は約 2 歳 11 か月", () => {
    expect(md).toContain("約8日20時間");
    expect(md).toContain("立運は約2歳11か月");
    const ms = BIRTH - at("芒種");
    expect(Math.abs(ms / HOUR - (8 * 24 + 20))).toBeLessThan(1);
    expect(startAge(ms)).toEqual({ years: 2, months: 11 });
  });

  it("女性（陰年・順行）: 小暑まで約 22 日 14 時間、立運は約 7 歳 6 か月", () => {
    expect(md).toContain("約22日14時間");
    expect(md).toContain("立運は約7歳6か月");
    const ms = at("小暑") - BIRTH;
    expect(Math.abs(ms / HOUR - (22 * 24 + 14))).toBeLessThan(1);
    expect(startAge(ms)).toEqual({ years: 7, months: 6 });
  });

  it("大運の干支の並びが、月柱からの計算と lunar-javascript の両方に一致する", () => {
    expect(md).toContain("己巳・戊辰・丁卯・丙寅");
    expect(md).toContain("辛未・壬申・癸酉・甲戌");
    expect(daiunSequence(pillars.month, -1, 4)).toEqual([
      "己巳",
      "戊辰",
      "丁卯",
      "丙寅",
    ]);
    expect(daiunSequence(pillars.month, 1, 4)).toEqual([
      "辛未",
      "壬申",
      "癸酉",
      "甲戌",
    ]);
    const ec = Solar.fromYmdHms(1979, 6, 15, 12, 0, 0)
      .getLunar()
      .getEightChar();
    // getDaYun()[0] は立運前の空の区間。1 番目から大運。
    const seq = (gender: number) =>
      ec
        .getYun(gender)
        .getDaYun()
        .slice(1, 5)
        .map((d) => d.getGanZhi());
    expect(seq(1)).toEqual(["己巳", "戊辰", "丁卯", "丙寅"]);
    expect(seq(0)).toEqual(["辛未", "壬申", "癸酉", "甲戌"]);
  });

  it("節入りまで約 15 日なら 5 歳で立運（15÷3＝5）", () => {
    expect(md).toContain("約15日（15÷3＝5）");
    expect(startAge(15 * 24 * HOUR)).toEqual({ years: 5, months: 0 });
  });
});
