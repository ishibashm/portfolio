import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { RelocationStepNavigator } from "@/components/houi/RelocationStepNavigator";

/**
 * /houi/[year]/[star] と /houi/fengshui の 3 ステップ導線の末尾ボタン。
 *
 * 以前は /relocation/candidates（ログインして使う頁。robots で閉じ、
 * noindex, nofollow、canonical はトップ向き）へ向けていた（2026-12-20 の
 * 監査 P1-3）。索引させる頁（引越しできる期間の一覧）へ向けることを固定する。
 */
describe("3 ステップ導線の次の一歩", () => {
  const html = renderToStaticMarkup(
    <RelocationStepNavigator year={2027} star={4} />,
  );

  it("ログイン前提の候補管理へは向けない", () => {
    expect(html).not.toContain('href="/relocation/candidates"');
  });

  it("吉方位取りプランナーと、方位で街を探すへ向ける", () => {
    expect(html).toContain('href="/houi/planner"');
    expect(html).toContain("吉方位取りを計画する");
    expect(html).toContain('href="/relocation/arbitrage"');
  });
});
