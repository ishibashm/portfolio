// @vitest-environment node
import { readFileSync } from "fs";
import { join } from "path";
import { describe, expect, it } from "vitest";
import { kanshiAt, kanshiForBirth, solarTermsForYear } from "@/lib/kanshi";

/**
 * 公開記事の数値を暦の計算と照合する。
 *
 * 記事 birth-data-before-interpretation は、Cloud Palette の干支計算の
 * **仕様そのもの**を具体的な値で書いている。
 *
 * - 2026 年の立春の前は年が乙巳・月が己丑、後は年が丙午・月が庚寅
 * - 2000-01-07 23:59:59 は甲子、翌 8 日 0 時は乙丑（23 時で切り替えない）
 * - 日付だけの入力は JST の正午の代表値
 * - 24 節気のうち月を切り替えるものは交互に数えて 12
 *
 * 散文なので、暦の計算を直しても誰も気付かない。/houi と MCP の
 * `get_kanshi` が使うのと同じ入口に当てる。
 *
 * 記事の文が変わったら、このテストも一緒に直すこと。
 */
const md = readFileSync(
  join(__dirname, "../content/blog/birth-data-before-interpretation.md"),
  "utf-8",
).replace(/\*\*/g, "");

describe("記事: 2026 年の立春をまたぐ干支", () => {
  const risshun = solarTermsForYear(2026).find((t) => t.name === "立春")!;
  const before = new Date(new Date(risshun.atJst).getTime() - 60_000);
  const after = new Date(new Date(risshun.atJst).getTime() + 60_000);

  it("本文が前後の干支を具体的に書いている", () => {
    expect(md).toContain(
      "2026年の立春の前は年が乙巳・月が己丑、後は年が丙午・月が庚寅になります",
    );
  });

  it("立春の 1 分前は乙巳・己丑", () => {
    const k = kanshiAt(before);
    expect(k.year).toBe("乙巳");
    expect(k.month).toBe("己丑");
  });

  it("立春の 1 分後は丙午・庚寅", () => {
    const k = kanshiAt(after);
    expect(k.year).toBe("丙午");
    expect(k.month).toBe("庚寅");
  });

  it("2 月 4 日は境界をまたぐので、日付だけでは決まらない", () => {
    // 記事の「2月4日という日付だけでは決まらない」の根拠
    expect(risshun.atJst.slice(0, 10)).toBe("2026-02-04");
    expect(md).toContain("2月4日という日付だけでは");
  });
});

describe("記事: 日の干支は JST の 0 時で切り替える", () => {
  it("本文が 2000 年 1 月 7 日 23:59:59 と翌 0 時を書いている", () => {
    expect(md).toContain(
      "2000年1月7日23時59分59秒の干支は甲子、翌8日0時は乙丑です",
    );
    expect(md).toContain("23時で日の干支を切り替えていません");
  });

  it("23:59:59 は甲子、翌 0 時は乙丑", () => {
    expect(kanshiForBirth("2000-01-07T23:59:59").kanshi.day).toBe("甲子");
    expect(kanshiForBirth("2000-01-08T00:00").kanshi.day).toBe("乙丑");
  });

  it("23 時台はまだ前日のまま（子の刻で繰り上げない）", () => {
    for (const hhmm of ["23:00", "23:30", "23:59"]) {
      expect(kanshiForBirth(`2000-01-07T${hhmm}`).kanshi.day, hhmm).toBe(
        "甲子",
      );
    }
  });
});

describe("記事: 日付だけの入力は正午の代表値", () => {
  it("本文がそう書いている", () => {
    expect(md).toContain("日付だけの入力をJSTの正午の代表値として扱います");
    expect(md).toContain("正午に生まれたと推定したという意味ではありません");
  });

  it("日付だけの入力の干支が、同じ日の正午と同じになる", () => {
    for (const date of ["2000-01-07", "2026-02-04", "1990-07-15"]) {
      // 比べるのは干支だけ。返り値には入力そのもの（birthDate）と
      // 時刻が未入力かどうか（timeUnknown）も入っていて、そこは当然違う。
      expect(kanshiForBirth(date).kanshi, date).toEqual(
        kanshiForBirth(`${date}T12:00`).kanshi,
      );
      expect(kanshiForBirth(date).timeUnknown, date).toBe(true);
      expect(kanshiForBirth(`${date}T12:00`).timeUnknown, date).toBe(false);
    }
  });
});

describe("記事: 月を切り替える節気は 12", () => {
  it("本文がそう書いている", () => {
    expect(md).toContain("24節気のうち月を切り替えるものを交互に数えると12");
  });

  it("24 節気のうち、月を切り替えるものがちょうど 12 で、交互に並ぶ", () => {
    const terms = solarTermsForYear(2026);
    expect(terms).toHaveLength(24);
    expect(terms.filter((t) => t.changesMonth)).toHaveLength(12);
    // 交互（1 つおき）であること
    terms.forEach((t, i) => {
      expect(t.changesMonth, `${i} ${t.name}`).toBe(i % 2 === 0);
    });
  });
});
