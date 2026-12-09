import { readFileSync } from "fs";
import { join } from "path";
import type { ReactNode } from "react";
import { cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { hasAuthCookie } from "@/lib/authCookie";
import { loadProfilePresets } from "@/lib/profilePresetSync";
import {
  addUserSpot,
  readUserSpots,
  resetUserSpotsSyncForTest,
  syncUserSpots,
} from "@/lib/userSpots";
import {
  loadSettings,
  saveSettings,
  writeLocalSettings,
} from "@/lib/userSettings";

/**
 * 未ログインのページ読み込みが 401 を出さない。
 *
 * 認証 cookie（sb-…-auth-token）が無ければ、開いたときの読み込みは
 * API へ行かず、これまで 401 のときに返していた結果をそのまま返す。
 * cookie があるときはこれまでどおり取りに行く。保存（POST）は対象外。
 *
 * 開発時は疑似ログインがあるので hasAuthCookie が常に真。この検査は
 * NODE_ENV が development でない前提（vitest は test）。
 */

vi.mock("next/dynamic", () => ({
  default: () => () => null,
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/",
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock("next/link", () => ({
  default: ({ children, href }: { children: ReactNode; href: string }) => (
    <a href={href}>{children}</a>
  ),
}));

const AUTH = "sb-test-auth-token";

function setAuthCookie(name = AUTH) {
  document.cookie = `${name}=1`;
}

function clearAuthCookie() {
  for (const part of document.cookie.split(";")) {
    const name = part.split("=")[0]?.trim();
    if (!name) continue;
    document.cookie = `${name}=; Path=/; Max-Age=0; expires=Thu, 01 Jan 1970 00:00:00 GMT`;
  }
}

function calledUrls(fetchMock: ReturnType<typeof vi.fn>): string[] {
  return fetchMock.mock.calls.map((call) => String(call[0]));
}

function jsonResponse(body: unknown, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  };
}

beforeEach(() => {
  localStorage.clear();
  clearAuthCookie();
  resetUserSpotsSyncForTest();
  expect(process.env.NODE_ENV).not.toBe("development");
  expect(hasAuthCookie()).toBe(false);
});

afterEach(() => {
  cleanup();
  clearAuthCookie();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("hasAuthCookie", () => {
  it("sb-…-auth-token が無いと偽、あると真（分割 cookie も真）", () => {
    document.cookie = "theme=dark";
    expect(hasAuthCookie()).toBe(false);
    setAuthCookie();
    expect(hasAuthCookie()).toBe(true);
    clearAuthCookie();
    setAuthCookie("sb-ref-auth-token.0");
    expect(hasAuthCookie()).toBe(true);
  });

  it("開発時は疑似ログインのため常に真、という分岐が残っている", () => {
    const src = readFileSync(
      join(__dirname, "../src/lib/authCookie.ts"),
      "utf8",
    );
    expect(src).toContain('process.env.NODE_ENV === "development"');
  });
});

describe("開いたときの読み込みは cookie が無いと取りに行かない", () => {
  it("loadSettings は端末の値を返し、cookie があるときだけ /api/user-config を読む", async () => {
    writeLocalSettings({ base_lat: 35.1, base_lon: 136.9 });
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse({
        base_lat: 43.06,
        personal_cloud_opt_in: true,
        updated_at: new Date(Date.now() + 60_000).toISOString(),
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const signedOut = await loadSettings();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(signedOut).toEqual({
      settings: expect.objectContaining({ base_lat: 35.1, base_lon: 136.9 }),
      synced: false,
    });

    setAuthCookie();
    const signedIn = await loadSettings();
    expect(fetchMock).toHaveBeenCalledWith("/api/user-config");
    expect(signedIn.synced).toBe(true);
    expect(signedIn.settings.base_lat).toBe(43.06);
  });

  it("保存（POST）は cookie が無くてもこれまでどおり送る", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({}, 401));
    vi.stubGlobal("fetch", fetchMock);
    const result = await saveSettings({ personal_cloud_opt_in: true });
    expect(result.synced).toBe(false);
    expect(result.reason).toBe("unauthenticated");
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/user-config",
      expect.objectContaining({ method: "POST" }),
    );
  });

  it("loadProfilePresets は未ログイン理由を返し、cookie があるときだけ fetcher を呼ぶ", async () => {
    const preset = {
      id: "preset_local",
      name: "京都",
      birthDate: "1990-01-01",
      baseLat: 35,
      baseLon: 135,
      createdAt: "2026-07-27T00:00:00.000Z",
    };
    localStorage.setItem("profile_presets_v1", JSON.stringify([preset]));
    const fetcher = vi
      .fn()
      .mockResolvedValue(
        new Response(
          JSON.stringify({ personal_cloud_opt_in: true, presets: [] }),
          { status: 200 },
        ),
      );

    const signedOut = await loadProfilePresets(fetcher, localStorage);
    expect(fetcher).not.toHaveBeenCalled();
    expect(signedOut).toEqual({
      presets: [preset],
      cloudSynced: false,
      reason: "unauthenticated",
    });

    setAuthCookie();
    await loadProfilePresets(fetcher, localStorage);
    expect(fetcher).toHaveBeenCalledWith("/api/profile-presets");
  });

  it("syncUserSpots は cookie が無いと remote を off にし、あるときだけ /api/spots を読む", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ spots: [] }));
    vi.stubGlobal("fetch", fetchMock);

    await syncUserSpots();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(readUserSpots()).toEqual([]);
    addUserSpot({ name: "実家", lat: 35.1, lon: 139.1 });
    expect(fetchMock).not.toHaveBeenCalled();

    resetUserSpotsSyncForTest();
    setAuthCookie();
    fetchMock.mockClear();
    await syncUserSpots();
    expect(
      fetchMock.mock.calls.some(
        (call) =>
          String(call[0]) === "/api/spots" &&
          (call[1] as RequestInit | undefined)?.method === undefined,
      ),
    ).toBe(true);
  });
});

describe("画面を開いたときの直接の読み込み", () => {
  function installFetch() {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.startsWith("/api/relocation/history")) {
        return jsonResponse({ success: true, data: [] });
      }
      if (url.startsWith("/api/relocation/simulation")) {
        return jsonResponse({ success: true, data: [] });
      }
      if (url.startsWith("/api/relocation/nba-evaluate")) {
        return jsonResponse({ success: true, data: [] });
      }
      if (url.startsWith("/api/profile-presets")) {
        return jsonResponse({
          personal_cloud_opt_in: false,
          presets: [],
        });
      }
      return jsonResponse({});
    });
    vi.stubGlobal("fetch", fetchMock);
    return fetchMock;
  }

  const GUARDED = [
    "/api/user-config",
    "/api/profile-presets",
    "/api/spots",
    "/api/relocation/simulation",
  ];

  function guardedCalls(fetchMock: ReturnType<typeof vi.fn>): string[] {
    return calledUrls(fetchMock).filter((url) =>
      GUARDED.some((path) => url === path || url.startsWith(`${path}?`)),
    );
  }

  it("設定バーは cookie が無いと /api/user-config を読まず、あると読む", async () => {
    const { MetaphysicalConfigBar } =
      await import("@/components/layout/MetaphysicalConfigBar");
    const fetchMock = installFetch();
    render(<MetaphysicalConfigBar />);
    await waitFor(() => {
      expect(guardedCalls(fetchMock)).toEqual([]);
    });

    cleanup();
    setAuthCookie();
    fetchMock.mockClear();
    render(<MetaphysicalConfigBar />);
    await waitFor(() => {
      expect(guardedCalls(fetchMock)).toContain("/api/user-config");
    });
  });

  it("移動履歴は cookie が無いと /api/user-config を読まず、あると読む", async () => {
    const { default: HistoryPage } =
      await import("@/app/relocation/history/page");
    const fetchMock = installFetch();
    render(<HistoryPage />);
    await waitFor(() => {
      expect(
        calledUrls(fetchMock).some((url) =>
          url.startsWith("/api/relocation/history"),
        ),
      ).toBe(true);
    });
    expect(guardedCalls(fetchMock)).toEqual([]);

    cleanup();
    setAuthCookie();
    fetchMock.mockClear();
    render(<HistoryPage />);
    await waitFor(() => {
      expect(guardedCalls(fetchMock)).toContain("/api/user-config");
    });
  });

  it("シミュレータは cookie が無いと設定と保存プランを読まず、あると読む", async () => {
    const { default: SimulatorPage } =
      await import("@/app/relocation/simulator/page");
    const fetchMock = installFetch();
    render(<SimulatorPage />);
    await waitFor(() => {
      expect(screenText()).toContain("引越し先を試算する");
    });
    expect(guardedCalls(fetchMock)).toEqual([]);

    cleanup();
    setAuthCookie();
    fetchMock.mockClear();
    render(<SimulatorPage />);
    await waitFor(() => {
      const urls = guardedCalls(fetchMock);
      expect(urls).toContain("/api/user-config");
      expect(urls).toContain("/api/relocation/simulation");
    });
  });
});

function screenText(): string {
  return document.body.textContent ?? "";
}
