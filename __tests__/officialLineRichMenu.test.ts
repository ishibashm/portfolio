import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("公式LINEのリッチメニュー", () => {
  it("タップ範囲が隙間なく並び、画像とラベルが LINE の上限に収まる", () => {
    const menu = JSON.parse(
      readFileSync("docs/official-line/rich-menu.json", "utf8"),
    );
    let x = 0;
    for (const { bounds, action } of menu.areas) {
      expect(bounds).toMatchObject({ x, y: 0, height: menu.size.height });
      x += bounds.width;
      expect(action.label.length).toBeLessThanOrEqual(20);
      expect(new URL(action.uri).hostname).toBe("cloud-palette.com");
    }
    expect(x).toBe(menu.size.width);
    const png = readFileSync(
      "docs/official-line/assets/rich-menu-2500x843.png",
    );
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([2500, 843]);
    expect(png.byteLength).toBeLessThanOrEqual(1_000_000);
  });
});
