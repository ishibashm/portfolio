import { NextRequest, NextResponse } from "next/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/utils/supabase/middleware", () => ({
  updateSession: vi.fn(async () => NextResponse.next()),
}));

import { middleware } from "@/middleware";

describe("/bunseki middleware canonical redirects", () => {
  it.each([
    ["?range=garbage&s=bad&tf=1h", "https://example.com/bunseki"],
    ["?foo=bar", "https://example.com/bunseki"],
    [
      "?range=3m&s=usdjpy,us10y,jp10y,cpanxw,temp&tf=m",
      "https://example.com/bunseki",
    ],
    ["?pref=23", "https://example.com/bunseki"],
  ])("redirects %s before rendering", async (search, expected) => {
    const response = await middleware(
      new NextRequest(`https://example.com/bunseki${search}`),
    );

    expect(response.status).toBe(301);
    expect(response.headers.get("location")).toBe(expected);
    expect(response.headers.get("cache-control")).toBe("public, max-age=86400");
  });

  it("does not redirect _rsc client transitions", async () => {
    const response = await middleware(
      new NextRequest("https://example.com/bunseki?_rsc=abc123"),
    );

    expect(response.status).toBe(200);
  });
});
