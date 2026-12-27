import { describe, it, expect } from "vitest";
import robots from "@/app/robots";

/**
 * 重い動的頁をクローラに辿らせない。
 *
 * /bunseki は索引しない頁だが、noindex は取りに来ることを止めない。
 * 2026-12-09 にサイドバー（全頁）へ入口が付いた翌日から、本番が詰まった
 * （/api/health が 0.3 秒 → 5〜8 秒、夜間監査でふつうの頁が 429）。
 * 頁は開くたびに十数本の取得と計算を走らせ、range・s・pref・tf・stl の
 * 組み合わせで URL が増える。robots から外れると、また同じことが起きる。
 */
describe("robots.txt: 重い動的頁はクローラに辿らせない", () => {
  const rules = robots().rules;
  const list = Array.isArray(rules) ? rules : [rules];

  it.each(list.map((r) => [String(r.userAgent), r] as const))(
    "%s の disallow に /bunseki と /houi/planner? がある",
    (_, rule) => {
      const disallow = Array.isArray(rule.disallow)
        ? rule.disallow
        : [rule.disallow];
      expect(disallow).toContain("/bunseki$");
      // クエリ付きの組み合わせが負荷の元。$ だけだと素通りする
      expect(disallow).toContain("/bunseki?");
      // 前方一致の "/bunseki" は索引する /bunseki/methodology まで止める
      expect(disallow).not.toContain("/bunseki");
      // /houi/planner 本体（索引対象）は許可し、クエリ付き組合せだけ止める
      expect(disallow).toContain("/houi/planner?");
      expect(disallow).not.toContain("/houi/planner");
    },
  );

  it("meta-webindexer と SERankingBacklinksBot が明示的に対象に含まれる", () => {
    const allAgents = list.flatMap((r) =>
      Array.isArray(r.userAgent) ? r.userAgent : [r.userAgent],
    );
    expect(allAgents).toContain("meta-webindexer");
    expect(allAgents).toContain("SERankingBacklinksBot");
  });
});
