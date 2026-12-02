import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { findGuidePage } from "@/lib/guideContent";

/**
 * 吉方位取りプランナーは、日取りの計算（auspiciousDays）に月命星を
 * 渡していない。注記が「生年月日が無いから月命星を見ていない」と言うと、
 * 生年月日があるときは見ているように読めるので、実際の動きに合わせる。
 */

const planner = readFileSync(
  join(process.cwd(), "src/app/houi/planner/page.tsx"),
  "utf8",
);
const days = readFileSync(
  join(process.cwd(), "src/utils/auspiciousDays.ts"),
  "utf8",
);

describe("プランナーの月命星の注記は、計算と食い違わない", () => {
  it("日取りの計算は月命星を渡していない（第 9 引数が undefined）", () => {
    expect(days).toContain("calculateVectorCollision(");
    expect(days).toMatch(
      /calculateVectorCollision\([\s\S]*?p\.lon,\s*undefined,/,
    );
    expect(days).not.toMatch(/getsuMeiStar/);
  });

  it("注記は、生年月日の有無にかかわらず月命星を入れていないと言う", () => {
    expect(planner).toContain("この画面の判定には月命星を入れていません。");
    expect(planner).not.toContain(
      "生年月日を使っていないので、個人の天中殺と月命星は見ていません。",
    );
    expect(planner).toContain(
      "生年月日を使っていないので、個人の天中殺は見ていません。",
    );
    expect(planner).toContain(
      "天中殺は登録プロフィールの生年月日から見ています。",
    );
  });
});

describe("試算ガイドの凶の説明は、試算の判定に月命殺を含めない", () => {
  it("試算画面は月命星を渡しておらず、ガイドも月命殺と言わない", () => {
    const sim = readFileSync(
      join(process.cwd(), "src/app/relocation/simulator/page.tsx"),
      "utf8",
    );
    // calculateVectorCollision の呼び出しに getsuMeiStar を渡していない
    expect(sim).not.toMatch(/getsuMeiStar/);
    const page = findGuidePage("simulate");
    expect(page).toBeDefined();
    const unlucky = page!.blocks
      .flatMap((b) => (b.k === "table" ? b.rows : []))
      .find((row) => row[0] === "凶");
    expect(unlucky?.[1]).toBe("本命殺・本命的殺などに当たる方位");
    expect(unlucky?.[1]).not.toContain("月命殺");
  });
});
