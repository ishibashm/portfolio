import { describe, expect, it } from "vitest";
import { ogTitleFontSize, ogTitleLayout } from "@/lib/og/card";

/**
 * 画像そのものの描画は next/og が sharp に SVG を渡す。Vitest の変換下では
 * そのバイト列が壊れるので、ここでは折り返しと大きさだけを固定する。
 * 描画はビルドした opengraph-image で見る。
 */
describe("共有カードの題の大きさと行", () => {
  it("短い題は C 案の 72px のまま", () => {
    expect(ogTitleFontSize("短い題")).toBe(72);
    expect(
      ogTitleLayout("凶方位への移動を、吉が上回ることはできるのか").size,
    ).toBe(72);
  });

  it("明示の改行を残す", () => {
    expect(ogTitleLayout("2027年\n三碧木星の吉方位・凶方位").lines).toEqual([
      "2027年",
      "三碧木星の吉方位・凶方位",
    ]);
  });

  it("長い題は 3 行以内に収める", () => {
    const { lines } = ogTitleLayout(
      "引越しの方位は、契約日・鍵の受け取り・荷物の搬入・初めて泊まる日・住民票の異動のどれで決まるのか",
    );
    expect(lines.length).toBeLessThanOrEqual(3);
  });

  it("長すぎる題は 3 行目を「…」で切る", () => {
    const { size, lines } = ogTitleLayout("あ".repeat(120));
    expect(lines.length).toBe(3);
    expect(lines[2].endsWith("…")).toBe(true);
    expect(size).toBe(42);
  });

  it("最終行が 1 字だけになる割り方は避ける", () => {
    const { lines } = ogTitleLayout("あ".repeat(15));
    if (lines.length > 1) {
      expect(Array.from(lines[lines.length - 1]).length).toBeGreaterThan(1);
    }
  });

  it("句点は行頭に来ない", () => {
    const { lines } = ogTitleLayout("あ".repeat(14) + "。いいいい");
    for (const l of lines) expect(l.startsWith("。")).toBe(false);
  });
});
