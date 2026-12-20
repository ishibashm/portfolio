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

  it("引越しできる期間の一覧と、試算へ向ける", () => {
    expect(html).toContain('href="/houi/relocation-calendar"');
    expect(html).toContain("引越しできる期間を一覧で見る");
    expect(html).toContain('href="/relocation/simulator"');
  });
});
