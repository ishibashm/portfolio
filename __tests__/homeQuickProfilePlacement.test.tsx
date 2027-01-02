/* @vitest-environment jsdom */
import { readFileSync } from "node:fs";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { QuickProfileBar } from "@/components/home/QuickProfileBar";

/**
 * 入力欄「まずここを入れる」の置き場所。スマホで約 6,700px 下まで下がって
 * いたので、見出しのすぐ下へ戻した（2027-01-03）。要点を押し下げないよう、
 * 最初に見せるのは生年月日とボタンだけにしてある。
 */
beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response("{}", { status: 401 })),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("見出しの直後、今日の要点より前に 1 回だけ置く", () => {
  const main = readFileSync("src/components/home/HomeMain.tsx", "utf8");
  expect(main.match(/<QuickProfileBar \/>/g)).toHaveLength(1);
  const at = main.indexOf("<QuickProfileBar />");
  expect(at).toBeGreaterThan(main.indexOf("</header>"));
  expect(at).toBeLessThan(main.indexOf("<TodayOverview\n"));
});

it("最初は生年月日とボタンだけを見せ、残りは同じ場所で開く", () => {
  const { container } = render(<QuickProfileBar />);
  const birth = screen.getByLabelText("生年月日・出生時間");
  expect(birth.closest("[hidden]")).toBeNull();
  expect(
    screen.getByRole("button", { name: "この設定で見る" }).closest("[hidden]"),
  ).toBeNull();

  const toggle = screen.getByRole("button", {
    name: "住まい・生まれたところも入れる",
  });
  const panel = container.querySelector(
    `[id="${toggle.getAttribute("aria-controls")}"]`,
  );
  expect(toggle.getAttribute("aria-expanded")).toBe("false");
  expect(panel?.hasAttribute("hidden")).toBe(true);
  expect(panel?.textContent).toContain("いま住んでいるところ（出発地）");
  expect(panel?.textContent).toContain("使用中のプロフィール");

  fireEvent.click(toggle);
  expect(toggle.getAttribute("aria-expanded")).toBe("true");
  expect(panel?.hasAttribute("hidden")).toBe(false);
});

it("もう無いダッシュボードや、仮の生年月日での計算を案内しない", () => {
  const { container } = render(<QuickProfileBar />);
  expect(container.textContent).not.toContain("ダッシュボード");
  expect(container.textContent).not.toContain("2000-01-01");
  expect(container.textContent).toContain("下の「今日の吉方位」");
});
