// @vitest-environment node
import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";
import { kanshiAt, solarTermsForYear } from "@/lib/kanshi";

/**
 * 公開記事の数値を計算と照合する。
 *
 * 記事 stems-branches-chart-combinations は、60 の 4 乗（12,960,000）、
 * 10 と 12 の最小公倍数 60（10×12＝120 の半分）、5×2＝10、2026 年の
 * 立春直後の年柱・月柱（丙午・庚寅）と「同じ寅月に甲寅・丙寅は出ない」を
 * 具体的な値で書いている。散文なので、暦の計算を直しても誰も気付かない。
 * /houi と同じ kanshiAt に当てる。
 *
 * 記事の文が変わったら、このテストも一緒に直すこと。
 */

const md = readFileSync(
  join(__dirname, "../content/blog/stems-branches-chart-combinations.md"),
  "utf-8",
).replace(/\*\*/g, "");

const JIKKAN = "甲乙丙丁戊己庚辛壬癸";
const JUNISHI = "子丑寅卯辰巳午未申酉戌亥";

const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));

describe("記事: 組み合わせの数", () => {
  it("60 の 4 乗は 12,960,000", () => {
    expect(60 ** 4).toBe(12_960_000);
    expect(md).toContain("60の4乗は12,960,000通り");
    expect(md).toContain("積は12,960,000");
  });

  it("10 と 12 の最小公倍数は 60 で、10×12＝120 の半分", () => {
    const lcm = (10 * 12) / gcd(10, 12);
    expect(lcm).toBe(60);
    expect(10 * 12).toBe(120);
    expect(lcm * 2).toBe(120);
    expect(md).toContain("10と12の最小公倍数である60回後");
    expect(md).toContain("10×12＝120から、使われる組が半分の60");
  });

  it("十干と十二支を一つずつ進めると 60 回で戻り、出る組は 60 種類だけ", () => {
    const seen = new Set<string>();
    for (let i = 0; i < 120; i++) {
      seen.add(JIKKAN[i % 10] + JUNISHI[i % 12]);
    }
    expect(seen.size).toBe(60);
    expect(JIKKAN[60 % 10] + JUNISHI[60 % 12]).toBe("甲子");
    for (let i = 1; i < 60; i++) {
      expect(JIKKAN[i % 10] + JUNISHI[i % 12]).not.toBe("甲子");
    }
  });

  it("五行の 5 と陰陽で十干は 5×2＝10", () => {
    expect(JIKKAN.length).toBe(5 * 2);
    expect(md).toContain("5×2＝10");
  });
});

describe("記事: 2026 年の立春直後の年柱・月柱", () => {
  const risshun = solarTermsForYear(2026).find((t) => t.name === "立春")!;
  // 立春から 1 日あと（同じ寅月の中）
  const justAfter = new Date(
    new Date(risshun.atJst).getTime() + 24 * 60 * 60 * 1000,
  );
  const k = kanshiAt(justAfter);

  it("年が丙午、月が庚寅", () => {
    expect(md).toContain("2026年の立春直後は年が丙午、月が庚寅です");
    expect(k.year).toBe("丙午");
    expect(k.month).toBe("庚寅");
  });

  it("同じ寅月の中で、月干は甲や丙にならない", () => {
    expect(md).toContain("甲寅や丙寅へ変更することはできません");
    const keisatsu = solarTermsForYear(2026).find((t) => t.name === "啓蟄")!;
    const start = new Date(risshun.atJst).getTime();
    const end = new Date(keisatsu.atJst).getTime();
    const months = new Set<string>();
    for (let t = start + 60 * 60 * 1000; t < end; t += 6 * 60 * 60 * 1000) {
      months.add(kanshiAt(new Date(t)).month);
    }
    expect([...months]).toEqual(["庚寅"]);
  });
});
