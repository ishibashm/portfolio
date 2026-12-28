import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";
import { unstable_doesMiddlewareMatch } from "next/experimental/testing/server";

const { updateSession } = vi.hoisted(() => ({ updateSession: vi.fn() }));
vi.mock("@/utils/supabase/middleware", () => ({ updateSession }));

import { config, middleware } from "@/middleware";
import nextConfig from "../next.config";

const ORIGIN = "https://cloud-palette.com";
const BLOCKED_UA =
  "Mozilla/5.0 (compatible; SERankingBacklinksBot/1.0; +https://seranking.com/backlinks-crawler)";

const PAGES = [
  "/",
  "/houi/planner?from=13101&star=1&purpose=move&weeks=4",
  "/houi/area/13101",
  // 410・301 を返す経路でも、先に 403 で終える。
  "/extract",
  "/houi/2026/01",
];

/** 従来どおり通す相手。名前が似ているものと、収益・検索に関わるものを挙げる。 */
const ALLOWED_UAS: [string, string | null][] = [
  [
    "Googlebot",
    "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
  ],
  ["AdSense", "Mediapartners-Google"],
  ["AdsBot", "AdsBot-Google (+http://www.google.com/adsbot.html)"],
  [
    "Bingbot",
    "Mozilla/5.0 (compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm)",
  ],
  [
    "GPTBot",
    "Mozilla/5.0 (compatible; GPTBot/1.2; +https://openai.com/gptbot)",
  ],
  ["ClaudeBot", "Mozilla/5.0 (compatible; ClaudeBot/1.0)"],
  ["PerplexityBot", "Mozilla/5.0 (compatible; PerplexityBot/1.0)"],
  ["A8.net を名乗るもの", "Mozilla/5.0 (compatible; A8.net)"],
  [
    "ほかの SE Ranking 系",
    "Mozilla/5.0 (compatible; SERankingBot/1.0; +https://seranking.com/)",
  ],
  ["ほかの被リンク調査", "Mozilla/5.0 (compatible; AhrefsBot/7.0)"],
  [
    "Chrome",
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36",
  ],
  [
    "iPhone の Safari",
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1",
  ],
  ["User-Agent なし", null],
];

function visit(path: string, userAgent: string | null) {
  return middleware(
    new NextRequest(`${ORIGIN}${path}`, {
      headers: userAgent === null ? {} : { "user-agent": userAgent },
    }),
  );
}

describe("SERankingBacklinksBot だけに短い 403 を返す", () => {
  beforeEach(() => {
    updateSession.mockReset();
    updateSession.mockImplementation(async () => NextResponse.next());
  });

  it.each(PAGES)("%s は認証・描画の前に 403 で終える", async (path) => {
    const response = await visit(path, BLOCKED_UA);
    expect(response.status).toBe(403);
    expect(await response.text()).toBe("Forbidden\n");
    // 控えに残ると、ほかの訪問者へ 403 が渡る。
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    // 続きの処理（頁の描画）へ進ませる印が付いていないこと。
    expect(response.headers.get("x-middleware-next")).toBeNull();
    expect(response.headers.get("x-middleware-rewrite")).toBeNull();
    expect(updateSession).not.toHaveBeenCalled();
  });

  it.each(["serankingbacklinksbot/1.0", "SERANKINGBACKLINKSBOT"])(
    "大文字小文字を区別しない（%s）",
    async (ua) => {
      expect((await visit("/", ua)).status).toBe(403);
    },
  );

  it.each(ALLOWED_UAS)("%s は従来どおり通す", async (_name, ua) => {
    for (const path of ["/", "/houi/area/13101", "/houi/planner"]) {
      const response = await visit(path, ua);
      expect(response.status, path).toBe(200);
      expect(response.headers.get("x-middleware-next"), path).toBe("1");
    }
  });

  it("対象の直後に普通のブラウザが同じ URL を開いても通る", async () => {
    const chrome = ALLOWED_UAS.find(([name]) => name === "Chrome")![1];
    for (const path of ["/", "/houi/area/13101"]) {
      expect((await visit(path, BLOCKED_UA)).status).toBe(403);
      expect((await visit(path, chrome)).status).toBe(200);
    }
  });

  it("robots.txt・サイトマップ・画像は対象のロボットにも従来どおり返す", () => {
    const matched = (path: string) =>
      unstable_doesMiddlewareMatch({
        config,
        nextConfig,
        url: `${ORIGIN}${path}`,
        headers: { "user-agent": BLOCKED_UA },
      });
    for (const path of ["/robots.txt", "/sitemap.xml", "/ogp.png"]) {
      expect(matched(path), path).toBe(false);
    }
    // 空回りの確認：止めたい頁は middleware を通る。
    for (const path of ["/", "/houi/planner?from=13101", "/houi/area/13101"]) {
      expect(matched(path), path).toBe(true);
    }
  });
});
