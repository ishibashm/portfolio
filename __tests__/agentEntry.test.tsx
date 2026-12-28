import { afterEach, expect, it, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { readFileSync } from "node:fs";
import { renderToString } from "react-dom/server";
import { AgentEntry } from "@/components/home/AgentEntry";
import { SETTINGS_KEY } from "@/lib/userSettings";

afterEach(() => {
  cleanup();
  localStorage.clear();
  sessionStorage.clear();
  vi.unstubAllGlobals();
});

it("ホームは入力欄やチャットJSを持たず、固定選択肢で案内を始める", async () => {
  const source = readFileSync("src/components/home/AgentEntry.tsx", "utf8");
  expect(source).not.toContain("HomeAgentChat");
  expect(source).not.toContain("/api/mcp-chain/status");
  render(<AgentEntry />);
  expect(screen.queryByRole("textbox")).toBeNull();
  expect(
    screen.getByRole("link", { name: /引越しを考えている/ }),
  ).toHaveAttribute("href", "/relocation/arbitrage");
  expect(
    screen.getByRole("link", { name: /いまの街から方位ごとの街を探す/ }),
  ).toHaveAttribute("href", "/houi/area");
  expect(screen.getByRole("link", { name: "案内役に聞く" })).toHaveAttribute(
    "href",
    "/annai",
  );
  expect(localStorage.getItem(SETTINGS_KEY)).toBeNull();
  fireEvent.click(
    screen.getByRole("button", { name: "よくある質問（AI不要）" }),
  );
  expect(screen.getByText("AIを使わずに調べられますか？")).toBeTruthy();
});

it("JSなしの初回描画でも、しるべの指さし・/annai・/mcp への道が出る", () => {
  const html = renderToString(<AgentEntry />);
  expect(html).toContain("しるべに案内してもらう");
  expect(html).not.toContain("エージェント");
  expect(html).toContain('href="/annai"');
  expect(html).toContain("案内役に聞く");
  expect(html).toContain('href="/mcp"');
  expect(html).toContain("自分のAIからつなぐ");
  expect(html).toContain("結果は、ご自分のAIに渡して続きを相談できます。");
  expect(html).not.toContain('href="/ask');
  expect(html).toMatch(/alt="[^"]*しるべ/);
});

it("保存済みの拠点名はマウント後だけ案内に使い、設定を書き換えない", async () => {
  const saved = JSON.stringify({ base_label: "名古屋駅" });
  localStorage.setItem(SETTINGS_KEY, saved);
  const html = renderToString(<AgentEntry />);
  expect(html).toContain("いまの街から方位ごとの街を探す");
  expect(html).not.toContain("名古屋駅");
  render(<AgentEntry />);
  await waitFor(() =>
    expect(
      screen.getByRole("link", { name: /名古屋駅から方位ごとの街を探す/ }),
    ).toHaveAttribute("href", "/houi/area"),
  );
  expect(localStorage.getItem(SETTINGS_KEY)).toBe(saved);
});

it.each(["", "   ", 123])(
  "拠点名が使えないときは汎用の案内にする: %s",
  (baseLabel) => {
    localStorage.setItem(
      SETTINGS_KEY,
      JSON.stringify({ base_label: baseLabel }),
    );
    render(<AgentEntry />);
    expect(
      screen.getByRole("link", { name: /いまの街から方位ごとの街を探す/ }),
    ).toHaveAttribute("href", "/houi/area");
  },
);
