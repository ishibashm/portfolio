import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { EconomicDecisionGrid } from "@/components/home/EconomicDecisionGrid";
import type { HomeDigestIndicator } from "@/lib/home/todayDigest";

const ids: HomeDigestIndicator["id"][] = [
  "temperature",
  "usdjpy",
  "jp10y",
  "us10y",
  "cot-jpy",
  "watcher",
  "cpi",
  "housing",
];

const indicators: HomeDigestIndicator[] = ids.map((id, index) => ({
  id,
  label: `項目${index + 1}`,
  valueText: `${index + 1}`,
  observedAt: index > 4 ? "2026-10-01" : "2026-12-10",
  frequency: index > 4 ? "monthly" : "daily",
  points: [
    { date: "2026-01-01", value: index },
    { date: "2026-11-20", value: index + 0.5 },
    { date: "2026-12-10", value: index + 1 },
  ],
  reason: `項目${index + 1}の理由`,
  detailHref: `/bunseki#${id}`,
  missing: false,
}));

describe("EconomicDecisionGrid", () => {
  it("8項目と共通期間切替を横スクロールなしの格子として出す", () => {
    const { container } = render(
      <EconomicDecisionGrid indicators={indicators} />,
    );
    const group = screen.getByRole("group", { name: "一覧の表示期間" });
    expect(
      within(group).getByRole("button", { name: "3か月" }),
    ).toHaveAttribute("aria-pressed", "true");
    expect(
      container.querySelectorAll('button[aria-pressed="false"]'),
    ).toHaveLength(9);
    expect(container.innerHTML).toContain("md:grid-rows-4");
    expect(container.innerHTML).not.toContain("overflow-x-auto");
  });

  it("期間と行を選ぶと、拡大欄の傾向と理由を切り替える", () => {
    render(<EconomicDecisionGrid indicators={indicators} />);
    fireEvent.click(screen.getByRole("button", { name: "1年" }));
    fireEvent.click(screen.getByRole("button", { name: /項目8/ }));
    expect(screen.getByText(/1年で↗上向き/)).toBeInTheDocument();
    expect(screen.getByText("項目8の理由")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "/bunsekiで詳しく →" }),
    ).toHaveAttribute("href", "/bunseki#housing");
  });
});
