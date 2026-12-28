import { act } from "@testing-library/react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { GlobalSidebar } from "@/components/GlobalSidebar";
import { homeOriginRewritePath } from "@/lib/homeOriginRewrite";
import { browserPathname } from "@/lib/siteStructure";

const { usePathname } = vi.hoisted(() => ({ usePathname: vi.fn() }));
vi.mock("next/navigation", () => ({ usePathname, useRouter: () => ({}) }));

beforeEach(() => {
  window.matchMedia = vi.fn().mockReturnValue({
    matches: false,
    addEventListener() {},
    removeEventListener() {},
  });
});
afterEach(() => {
  document.body.innerHTML = "";
  vi.restoreAllMocks();
});

/**
 * `/?from=…` とログイン済みの `/` は、サーバーが別の経路（/home-origin/…）で
 * 描く。経路の名前をそのまま使うと「ホーム」の印がサーバーの HTML にだけ
 * 無く、水和に失敗して頁全体を描き直していた（React #418）。
 */
it.each([
  ["大阪", homeOriginRewritePath("/", "osaka", false)],
  ["県コード 28", homeOriginRewritePath("/", "28", false)],
  ["ログイン済み", homeOriginRewritePath("/", null, true)],
])("%s のホームでも、サーバーと画面が同じサイドバーを描く", async (_, path) => {
  expect(path).toMatch(/^\/home-origin\//);
  usePathname.mockReturnValue(path);
  const box = document.createElement("div");
  document.body.append(box);
  box.innerHTML = renderToString(<GlobalSidebar />);
  expect(box.innerHTML).toContain('href="/login?next=%2F"');

  usePathname.mockReturnValue("/");
  const onRecoverableError = vi.fn();
  const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
  await act(async () => {
    hydrateRoot(box, <GlobalSidebar />, { onRecoverableError });
  });
  expect(onRecoverableError).not.toHaveBeenCalled();
  expect(consoleError).not.toHaveBeenCalled();
});

it("ほかの頁のパスは変えない", () => {
  for (const path of ["/", "/houi/today", "/home-origins", null])
    expect(browserPathname(path)).toBe(path);
});
