// @vitest-environment node
import { readFileSync } from "fs";
import { join } from "path";
import { describe, expect, it } from "vitest";
import { generateBoard, type StarFrequency } from "@/utils/ephemerisEngine";

/**
 * 公開記事の表を、盤を作る実装と照合する。
 *
 * 記事 mukyoku-taikyoku-inyo-hakke は九星の**定位**（一白＝北 … 九紫＝南）を
 * 表で載せている。定位盤は中宮が五黄の盤そのものなので、`generateBoard(5)` と
 * 突き合わせられる。記事と盤がずれると、記事を読んでから道具を使った人が
 * 違う配置を見ることになる。
 *
 * 洛書の「縦・横・斜めの和が 15」も、同じ盤から三行三列を組んで確かめる。
 * 爻の本数と組合せ（2・4・8・64）は 2 の冪の算術として確かめる。
 *
 * 先天八卦の方位は古典の配置で、実装は持っていない。記事の中で
 * 後天八卦の列が九星の表と食い違っていないかだけを見る。
 *
 * 記事の表が変わったら、このテストも一緒に直すこと。
 */
const md = readFileSync(
  join(__dirname, "../content/blog/mukyoku-taikyoku-inyo-hakke.md"),
  "utf-8",
).replace(/\*\*/g, "");

/** 記事の「九星 / 定位 / 後天八卦」の表を読む */
function starRows() {
  const re =
    /\|\s*([一二三四五六七八九][白黒碧緑黄赤紫]\S*星)\s*\|\s*(\S+?)\s*\|\s*(\S+?)\s*\|/g;
  return [...md.matchAll(re)].map((m) => ({
    star: m[1],
    direction: m[2],
    trigram: m[3],
  }));
}

const STAR_NUMBER: Record<string, StarFrequency> = {
  一白水星: 1,
  二黒土星: 2,
  三碧木星: 3,
  四緑木星: 4,
  五黄土星: 5,
  六白金星: 6,
  七赤金星: 7,
  八白土星: 8,
  九紫火星: 9,
};

/** 記事の方位の呼び名 → 盤の鍵 */
const KEY_BY_DIRECTION: Record<string, keyof ReturnType<typeof generateBoard>> =
  {
    北: "N",
    北東: "NE",
    東: "E",
    南東: "SE",
    南: "S",
    南西: "SW",
    西: "W",
    北西: "NW",
    中央: "CENTER",
  };

describe("記事: 九星の定位は、中宮が五黄の盤と同じ", () => {
  const rows = starRows();
  const board = generateBoard(5);

  it("表が 9 行ある", () => {
    expect(rows.map((r) => r.star)).toEqual(Object.keys(STAR_NUMBER));
  });

  it.each(starRows().map((r) => [r.star, r] as const))(
    "%s の定位が盤と一致する",
    (_, row) => {
      const key = KEY_BY_DIRECTION[row.direction];
      expect(key, `方位の呼び名: ${row.direction}`).toBeDefined();
      expect(board[key]).toBe(STAR_NUMBER[row.star]);
    },
  );

  it("五黄だけが中央で、対応する卦が無いと書いてある", () => {
    const center = rows.find((r) => r.direction === "中央")!;
    expect(center.star).toBe("五黄土星");
    expect(center.trigram).toBe("対応する卦なし");
    expect(board.CENTER).toBe(5);
  });

  it("八方位に 8 星が重複なく入る", () => {
    const eight = rows.filter((r) => r.direction !== "中央");
    expect(eight).toHaveLength(8);
    expect(new Set(eight.map((r) => r.direction)).size).toBe(8);
    expect(new Set(eight.map((r) => r.trigram)).size).toBe(8);
  });
});

describe("記事: 洛書は縦・横・斜めの和が 15", () => {
  it("本文がそう書いている", () => {
    expect(md).toContain("縦・横・斜めの和がいずれも 15 になる魔方陣");
  });

  it("定位盤から三行三列を組むと、すべての和が 15", () => {
    const b = generateBoard(5);
    const grid = [
      [b.SE, b.S, b.SW],
      [b.E, b.CENTER, b.W],
      [b.NE, b.N, b.NW],
    ];
    const sum = (ns: number[]) => ns.reduce((a, c) => a + c, 0);

    for (const row of grid) expect(sum(row)).toBe(15);
    for (let c = 0; c < 3; c++) expect(sum(grid.map((r) => r[c]))).toBe(15);
    expect(sum([grid[0][0], grid[1][1], grid[2][2]])).toBe(15);
    expect(sum([grid[0][2], grid[1][1], grid[2][0]])).toBe(15);

    // 1〜9 が 1 回ずつ
    expect([...grid.flat()].sort((a, b2) => a - b2)).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8, 9,
    ]);
  });
});

describe("記事: 爻の本数と組合せの数", () => {
  it("両儀 2・四象 4・八卦 8・六十四卦 64 が 2 の冪になっている", () => {
    expect(md).toContain("| 両儀     | 1 本   | 陰・陽の 2 通り");
    expect(md).toContain(
      "| 四象     | 2 本   | 太陽・少陰・少陽・太陰の 4 通り",
    );
    expect(md).toContain("| 八卦     | 3 本   | 8 通り");
    expect(md).toContain("| 六十四卦 | 6 本   | 64 通り");
    expect(2 ** 1).toBe(2);
    expect(2 ** 2).toBe(4);
    expect(2 ** 3).toBe(8);
    expect(2 ** 6).toBe(64);
  });

  it("八卦を 2 つ重ねると 64、1 本ずつなら 16・32・64", () => {
    expect(8 * 8).toBe(64);
    expect(md).toContain("8 × 8 = 64 通り");
    expect([2 ** 4, 2 ** 5, 2 ** 6]).toEqual([16, 32, 64]);
    expect(md).toContain("8 の次は 16、32、64 です");
  });
});
