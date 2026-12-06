// @vitest-environment node
import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";
import { kanshiAt, kanshiForBirth, solarTermsForYear } from "@/lib/kanshi";

/**
 * 公開記事の数値を暦の計算と照合する。
 *
 * 記事 numbers-in-kanshi-heirin は、年干支の表（番号・干支・立春時刻・
 * 60 年後と 120 年後）と、1966 年生まれ 2 人の具体例（3 柱・空亡・干支
 * 併臨の年・甲戌の日）を**具体的な値**で載せている。記事は散文なので、
 * 暦の計算を直しても誰も気付かない（#656・#657 で別の記事に起きた）。
 * /houi と MCP の get_kanshi が使う kanshiForBirth に当てる。
 *
 * 記事の文や表の形が変わったら、このテストも一緒に直すこと。
 */

const md = readFileSync(
  join(__dirname, "../content/blog/numbers-in-kanshi-heirin.md"),
  "utf-8",
).replace(/\*\*/g, "");

/** その節年の立春の時刻（JST・分まで。記事と同じ "YYYY-MM-DD HH:MM"） */
function risshun(year: number): string {
  const t = solarTermsForYear(year).find((x) => x.name === "立春")!;
  return t.atJst.slice(0, 16).replace("T", " ");
}

/** 節年の年干支（立春から十分あとの日で引く） */
function yearKanshi(year: number): string {
  return kanshiAt(new Date(`${year}-06-01T12:00:00+09:00`)).year;
}

describe("記事: 年干支の表", () => {
  // | 1961年 | 32 余り 37 | 辛丑 | 1961-02-04 10:22 | 2021年（2021-02-03 23:58） | 2081年 |
  const rowRe =
    /\|\s*(\d{4})年\s*\|\s*(\d+) 余り (\d+)\s*\|\s*(\S{2})\s*\|\s*(\d{4}-\d{2}-\d{2} \d{2}:\d{2})\s*\|\s*(\d{4})年（(\d{4}-\d{2}-\d{2} \d{2}:\d{2})）\s*\|\s*(\d{4})年\s*\|/g;
  const rows = [...md.matchAll(rowRe)];

  it("6 行ある", () => {
    expect(rows.map((r) => r[1])).toEqual([
      "1961",
      "1962",
      "1966",
      "1984",
      "1996",
      "2000",
    ]);
  });

  it.each(rows.map((r) => [r[1], r] as const))(
    "%s 年の番号・干支・立春・60 年後・120 年後が計算と一致する",
    (_, r) => {
      const year = Number(r[1]);
      expect(Number(r[2]), "商").toBe(Math.floor((year - 4) / 60));
      expect(Number(r[3]), "余り").toBe((year - 4) % 60);
      expect(r[4], "年干支").toBe(yearKanshi(year));
      expect(r[5], "出生節年の立春").toBe(risshun(year));
      expect(Number(r[6]), "60 年後").toBe(year + 60);
      expect(yearKanshi(year + 60), "60 年後の干支").toBe(r[4]);
      expect(r[7], "60 年後の立春").toBe(risshun(year + 60));
      expect(Number(r[8]), "120 年後").toBe(year + 120);
    },
  );

  it("2021 年は辛丑、2022 年は壬寅、2026 年は丙午", () => {
    expect(md).toContain("2021年は辛丑（かのとうし）");
    expect(md).toContain("2022年は壬寅（みずのえとら）");
    expect(yearKanshi(2021)).toBe("辛丑");
    expect(yearKanshi(2022)).toBe("壬寅");
    expect(yearKanshi(2026)).toBe("丙午");
  });

  it("丙午の節年の範囲（1966・1967・2026・2027 の立春）", () => {
    expect(md).toContain("1966年2月4日15時37分〜1967年2月4日21時30分の前");
    expect(md).toContain("2026年2月4日5時01分〜2027年2月4日10時46分の前");
    expect(risshun(1966)).toBe("1966-02-04 15:37");
    expect(risshun(1967)).toBe("1967-02-04 21:30");
    expect(risshun(2026)).toBe("2026-02-04 05:01");
    expect(risshun(2027)).toBe("2027-02-04 10:46");
  });
});

describe("記事: 月干支は 60 か月で戻る", () => {
  it("2021 年 2 月節の寅月も、60 か月後の 2026 年 2 月節も庚寅", () => {
    expect(md).toContain("2021年2月節の寅月は庚寅");
    expect(kanshiAt(new Date("2021-02-20T12:00:00+09:00")).month).toBe("庚寅");
    expect(kanshiAt(new Date("2026-02-20T12:00:00+09:00")).month).toBe("庚寅");
  });
});

describe("記事: 1966 年 5 月 15 日生まれ", () => {
  const r = kanshiForBirth("1966-05-15");

  it("3 柱と空亡", () => {
    expect(md).toContain("年柱は丙午（添字42）");
    expect(md).toContain("月柱は立夏以後の巳月で癸巳（添字29）");
    expect(md).toContain("12,290日前");
    expect(md).toContain("甲戌（添字10、空亡は申・酉）");
    expect(r.kanshi.year).toBe("丙午");
    expect(r.kanshi.month).toBe("癸巳");
    expect(r.kanshi.day).toBe("甲戌");
    expect(r.kanshi.voidBranches).toEqual(["申", "酉"]);
    expect((Date.UTC(1966, 4, 15) - Date.UTC(2000, 0, 7)) / 86_400_000).toBe(
      -12290,
    );
  });

  it("各柱と年干支が一致する年（干支併臨）", () => {
    expect(md).toContain("1966年・2026年・2086年");
    expect(md).toContain("2013年・2073年");
    expect(md).toContain("1994年・2054年");
    expect(r.kanshiHeirin).toEqual({
      year: [1966, 2026, 2086],
      month: [2013, 2073],
      day: [1994, 2054],
    });
  });

  it("癸巳の月は 2016・2021・2026 年の 5 月節（5 年ごと）", () => {
    expect(md).toContain("2016年・2021年・2026年の各5月節");
    const may = (y: number) =>
      kanshiAt(new Date(`${y}-05-20T12:00:00+09:00`)).month;
    for (const y of [2016, 2021, 2026]) expect(may(y), String(y)).toBe("癸巳");
    for (const y of [2017, 2018, 2019, 2020])
      expect(may(y), String(y)).not.toBe("癸巳");
  });

  it("2026 年の甲戌の日は 6 回", () => {
    expect(md).toContain(
      "3月1日・4月30日・6月29日・8月28日・10月27日・12月26日の計6回",
    );
    const days: string[] = [];
    for (
      let t = Date.UTC(2026, 0, 1);
      t < Date.UTC(2027, 0, 1);
      t += 86_400_000
    ) {
      const d = new Date(t);
      const ymd = d.toISOString().slice(0, 10);
      if (kanshiAt(new Date(`${ymd}T12:00:00+09:00`)).day === "甲戌")
        days.push(`${d.getUTCMonth() + 1}月${d.getUTCDate()}日`);
    }
    expect(days).toEqual([
      "3月1日",
      "4月30日",
      "6月29日",
      "8月28日",
      "10月27日",
      "12月26日",
    ]);
  });
});

describe("記事: 1966 年 2 月 4 日生まれ（時刻不明・立春当日）", () => {
  const r = kanshiForBirth("1966-02-04");

  it("立春の前後で年柱と月柱が分かれ、日柱は甲午で共通", () => {
    expect(md).toContain("立春前なら年柱乙巳（一致年2025・2085年）");
    expect(md).toContain("月柱己丑（2009・2069年）");
    expect(md).toContain("立春後なら年柱丙午（1966・2026・2086年）");
    expect(md).toContain("月柱庚寅（2010・2070年）");
    expect(md).toContain("日柱甲午（2014・2074年）");
    expect(r.timeUnknown).toBe(true);
    const alt = r.boundaryAlternatives!;
    expect([alt.before.year, alt.before.month]).toEqual(["乙巳", "己丑"]);
    expect([alt.after.year, alt.after.month]).toEqual(["丙午", "庚寅"]);
    expect(alt.before.day).toBe("甲午");
    expect(alt.after.day).toBe("甲午");
    expect(r.kanshiHeirinAlternatives).toEqual({
      before: { year: [2025, 2085], month: [2009, 2069], day: [2014, 2074] },
      after: {
        year: [1966, 2026, 2086],
        month: [2010, 2070],
        day: [2014, 2074],
      },
    });
  });
});
