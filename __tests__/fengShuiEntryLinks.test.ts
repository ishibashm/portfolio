import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const source = (path: string) => readFileSync(path, "utf8");
const countFengShuiLinks = (path: string) =>
  source(path).match(/href="\/houi\/fengshui"/g)?.length ?? 0;

describe("八宅風水への文脈リンク", () => {
  it.each([
    ["ホーム", "src/components/home/HomeMain.tsx"],
    ["九星の早見", "src/app/houi/page.tsx"],
    ["今日の吉方位", "src/app/houi/today/page.tsx"],
  ])("%s から重複せず1本だけ案内する", (_, path) => {
    expect(countFengShuiLinks(path)).toBe(1);
  });
});
