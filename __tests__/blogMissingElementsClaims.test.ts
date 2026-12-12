// @vitest-environment node
import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";
import { kanshiAt } from "@/lib/kanshi";

/**
 * 公開記事の数値を計算と照合する。
 *
 * 記事 missing-elements-and-counting-rules は、2024 年・2025 年の年干支
 * （各年 3 月 1 日正午で甲辰・乙巳）と、その年干がどちらも木であること、
 * 架空の分類票の集計（木3・火1・土1・水1・金0、合計 6、50%・0%、
 * 8 欄に広げたときの 37.5%〜62.5%）を具体的な値で書いている。
 * 散文なので、暦の計算を直しても誰も気付かない。/houi と同じ kanshiAt に当てる。
 *
 * 記事の文が変わったら、このテストも一緒に直すこと。
 */

const md = readFileSync(
  join(__dirname, "../content/blog/missing-elements-and-counting-rules.md"),
  "utf-8",
).replace(/\*\*/g, "");

/** 十干の五行（定義。記事が「十干の五行対応」と呼んでいるもの） */
const STEM_ELEMENT: Record<string, string> = {
  甲: "木",
  乙: "木",
  丙: "火",
  丁: "火",
  戊: "土",
  己: "土",
  庚: "金",
  辛: "金",
  壬: "水",
  癸: "水",
};

const yearKanshiOnMarch1 = (year: number) =>
  kanshiAt(new Date(`${year}-03-01T12:00:00+09:00`)).year;

describe("記事: 2024 年・2025 年の年干支", () => {
  const m = md.match(
    /各年3月1日正午で比べると、(\d{4})年は(\S{2})、(\d{4})年は(\S{2})です。/,
  );

  it("本文に年干支の比較がある", () => {
    expect(m).not.toBeNull();
    expect([m![1], m![3]]).toEqual(["2024", "2025"]);
  });

  it("年干支が kanshiAt と一致する", () => {
    expect(m![2]).toBe(yearKanshiOnMarch1(2024));
    expect(m![4]).toBe(yearKanshiOnMarch1(2025));
  });

  it("description と表の年干支も同じ", () => {
    expect(md).toContain(
      `立春後の年干支は${yearKanshiOnMarch1(2024)}・${yearKanshiOnMarch1(2025)}`,
    );
  });

  it("年干は甲から乙へ一つ進み、どちらも木", () => {
    expect(md).toContain(
      "年干は甲から乙へ一つ進み、どちらも十干の五行対応では木に属します",
    );
    const s24 = yearKanshiOnMarch1(2024)[0];
    const s25 = yearKanshiOnMarch1(2025)[0];
    expect([s24, s25]).toEqual(["甲", "乙"]);
    expect(STEM_ELEMENT[s24]).toBe("木");
    expect(STEM_ELEMENT[s25]).toBe("木");
  });

  it("「年から4を引いた値の60による余り」は実装の並びと同じ", () => {
    expect(md).toContain("年から4を引いた値の60による余り");
    const JIKKAN = "甲乙丙丁戊己庚辛壬癸";
    const JUNISHI = "子丑寅卯辰巳午未申酉戌亥";
    for (let year = 1950; year <= 2050; year++) {
      const r = (((year - 4) % 60) + 60) % 60;
      expect(JIKKAN[r % 10] + JUNISHI[r % 12], String(year)).toBe(
        yearKanshiOnMarch1(year),
      );
    }
  });
});

describe("記事: 架空の分類票の集計", () => {
  it("6 欄の個数・合計・割合", () => {
    expect(md).toContain("木3、火1、土1、水1、金0とします");
    const counts = { 木: 3, 火: 1, 土: 1, 水: 1, 金: 0 };
    const total = Object.values(counts).reduce((a, b) => a + b, 0);
    expect(total).toBe(6);
    expect(md).toContain("合計は3＋1＋1＋1＋0＝6です");
    expect(md).toContain("表示された6欄");
    expect((counts.木 / total) * 100).toBe(50);
    expect(md).toContain("木の欄の割合は3÷6＝50%");
    expect((counts.金 / total) * 100).toBe(0);
    expect(md).toContain("金は0÷6＝0%");
  });

  it("8 欄に広げたときの木の割合の範囲", () => {
    expect(md).toContain("木が追加で0〜2欄あるとすると");
    const low = (3 / 8) * 100;
    const high = ((3 + 2) / 8) * 100;
    expect(low).toBe(37.5);
    expect(high).toBe(62.5);
    expect(md).toContain("3÷8＝37.5%から5÷8＝62.5%の範囲");
  });
});
