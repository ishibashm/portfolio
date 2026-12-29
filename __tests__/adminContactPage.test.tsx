import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * お問い合わせの管理画面。届いた文は誰でも書けるので、文字としてだけ出す。
 * 広告と閲覧の記録は、この頁では動かさない。
 */
const { pathname } = vi.hoisted(() => ({ pathname: vi.fn() }));
vi.mock("next/navigation", () => ({ usePathname: pathname }));

import AdminContactPage from "@/app/admin/contact/page";
import { ContactInboxLink } from "@/components/admin/ContactInboxLink";
import { PageViewBeacon } from "@/components/PageViewBeacon";
import nextConfig from "../next.config";

const message = {
  id: "00000000-0000-4000-8000-000000000001",
  name: "<b>架空の人</b>",
  email: "person@example.com",
  body: '<img src=x onerror="alert(1)">\nhttps://example.com/evil\njavascript:alert(1)',
  createdAt: "2026-12-28T15:30:00.000Z",
  handled: false,
  resolvedAt: null,
};
const inbox = (over = {}) => ({
  open: 1,
  total: 1,
  page: 1,
  pageCount: 1,
  messages: [message],
  ...over,
});
const reply = (data: unknown, status = 200) =>
  new Response(
    JSON.stringify(
      status === 200
        ? { success: true, data }
        : { success: false, error: data },
    ),
    { status },
  );
const fetchMock = vi.fn();

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("一覧の画面", () => {
  it("届いた文を HTML にもリンクにもしない。受付日時は日本時間", async () => {
    fetchMock.mockResolvedValue(reply(inbox()));
    const { container } = render(<AdminContactPage />);
    await screen.findByText("<b>架空の人</b>");
    expect(container.querySelector("li")!.textContent).toContain(message.body);
    expect(container.querySelectorAll("li img, li a, li b")).toHaveLength(0);
    expect(container.querySelector("time")!.textContent).toBe(
      "2026/12/29 0:30",
    );
    expect(screen.queryByRole("button", { name: /削除/ })).toBeNull();
  });

  it("対応済みにしても行は残り、その場で戻せる", async () => {
    fetchMock.mockResolvedValueOnce(reply(inbox()));
    render(<AdminContactPage />);
    fetchMock.mockResolvedValueOnce(
      reply({ open: 0, handled: true, resolvedAt: "2026-12-29T03:00:00.000Z" }),
    );
    fireEvent.click(await screen.findByText("対応済みにする"));
    await screen.findByText("未対応に戻す");
    screen.getByText("未対応 0件");
    const [url, init] = fetchMock.mock.calls[1];
    // どの行かは本文で送る。URL には何も載せない。
    expect(url).toBe("/api/admin/contact");
    expect(JSON.parse(init.body)).toEqual({ id: message.id, handled: true });
  });

  it("切り替えに失敗したら、状態を変えずに知らせる", async () => {
    fetchMock.mockResolvedValueOnce(reply(inbox()));
    render(<AdminContactPage />);
    fetchMock.mockResolvedValueOnce(reply("変更できませんでした。", 500));
    fireEvent.click(await screen.findByText("対応済みにする"));
    expect((await screen.findByRole("alert")).textContent).toContain(
      "変更できませんでした。",
    );
    screen.getByText("対応済みにする");
    screen.getByText("未対応 1件");
  });

  it("読めなかったときに「0件」と出さない。読み直せる", async () => {
    fetchMock.mockResolvedValueOnce(reply("読み込めませんでした。", 500));
    render(<AdminContactPage />);
    await screen.findByRole("alert");
    screen.getByText("未対応の件数は未取得です");
    expect(screen.queryByText(/お問い合わせはありません/)).toBeNull();
    fetchMock.mockResolvedValueOnce(reply(inbox({ open: 0, messages: [] })));
    fireEvent.click(screen.getByText("もう一度読み込む"));
    await screen.findByText("未対応のお問い合わせはありません。");
  });

  it("続けて切り替えたとき、遅れて届いた前の応答を出さない", async () => {
    fetchMock.mockResolvedValueOnce(reply(inbox({ pageCount: 3, total: 45 })));
    render(<AdminContactPage />);
    await screen.findByText("次へ");
    let late!: (r: Response) => void;
    fetchMock.mockReturnValueOnce(new Promise<Response>((r) => (late = r)));
    fireEvent.click(screen.getByText("次へ"));
    fetchMock.mockResolvedValueOnce(reply(inbox({ total: 7, messages: [] })));
    fireEvent.click(screen.getByText("すべて"));
    await screen.findByText("お問い合わせはまだありません。");
    late(reply(inbox({ page: 2 })));
    await new Promise((r) => setTimeout(r, 0));
    screen.getByText("お問い合わせはまだありません。");
  });
});

describe("ほかの管理画面からの入口", () => {
  it("未対応の件数を出し、頁ごと読み直すリンクにする", async () => {
    fetchMock.mockResolvedValue(reply({ open: 3 }));
    render(<ContactInboxLink />);
    const link = await screen.findByText(/未対応 3件/);
    expect(link.getAttribute("href")).toBe("/admin/contact");
    // next/link だと preventDefault され、広告のプログラムが残ったまま移る。
    let intercepted: boolean | null = null;
    const watch = (e: Event) => {
      intercepted = e.defaultPrevented;
      e.preventDefault();
    };
    window.addEventListener("click", watch);
    fireEvent.click(link);
    window.removeEventListener("click", watch);
    expect(intercepted).toBe(false);
  });

  it("数えられなかったら 0 件と出さない", async () => {
    fetchMock.mockResolvedValue(reply("x", 500));
    render(<ContactInboxLink />);
    const link = await screen.findByText(/件数を取得できません/);
    expect(link.textContent).not.toContain("0件");
  });
});

describe("広告と閲覧の記録を載せない", () => {
  it("この頁の閲覧は記録しない（ほかの頁は従来どおり）", async () => {
    const sendBeacon = vi.fn();
    vi.stubGlobal("navigator", { sendBeacon });
    pathname.mockReturnValue("/admin/contact");
    render(<PageViewBeacon />);
    expect(sendBeacon).not.toHaveBeenCalled();
    cleanup();
    pathname.mockReturnValue("/contact");
    render(<PageViewBeacon />);
    await waitFor(() => expect(sendBeacon).toHaveBeenCalledTimes(1));
  });

  it("CSP が外部のプログラムを許さず、共通の設定より後にある", async () => {
    const all = await nextConfig.headers!();
    const at = all.findIndex((h) => h.source === "/admin/contact");
    expect(at).toBeGreaterThan(all.findIndex((h) => h.source === "/:path*"));
    const csp = all[at].headers.find(
      (h) => h.key === "Content-Security-Policy",
    )!.value;
    const directive = (name: string) =>
      csp.split("; ").find((d) => d.startsWith(`${name} `));
    expect(directive("script-src")).toBe("script-src 'self' 'unsafe-inline'");
    expect(directive("default-src")).toBe("default-src 'self'");
    expect(directive("frame-src")).toBe("frame-src 'none'");
    // 共通の設定が持っていた守りを落とさない。
    for (const keep of [
      "frame-ancestors 'none'",
      "object-src 'none'",
      "base-uri 'self'",
    ])
      expect(csp).toContain(keep);
  });
});
