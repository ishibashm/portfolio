import { NextRequest, NextResponse } from "next/server";
import { describe, expect, it, vi } from "vitest";
import { canonicalizePlannerQuery } from "@/lib/plannerQuery";

vi.mock("@/utils/supabase/middleware", () => ({
  updateSession: vi.fn(async () => NextResponse.next()),
}));

import { middleware } from "@/middleware";

describe("canonicalizePlannerQuery", () => {
  it.each([
    "",
    "star=3&purpose=daytrip&weeks=8&from=tokyo",
    "star=6&purpose=long_stay&months=6&from=22138",
    "from=13101",
    "star=1&purpose=short_stay&weeks=12&from=osaka",
  ])("keeps valid canonical query unchanged: %s", (qs) => {
    const res = canonicalizePlannerQuery(new URLSearchParams(qs));
    expect(res.changed).toBe(false);
    expect(res.search).toBe(qs);
  });

  it.each([
    ["foo=bar", ""],
    ["star=0&purpose=invalid&weeks=99&from=99999", ""],
    [
      "star=3&purpose=long_stay&weeks=8&from=tokyo",
      "star=3&purpose=long_stay&from=tokyo",
    ],
    [
      "star=3&purpose=daytrip&months=6&from=tokyo",
      "star=3&purpose=daytrip&from=tokyo",
    ],
    ["from=tokyo&star=3", "star=3&from=tokyo"],
    ["star=3&star=4&from=tokyo", "star=3&from=tokyo"],
    ["from=%E6%9D%B1%E4%BA%AC&star=3", "star=3&from=tokyo"],
  ])("canonicalizes %s -> %s", (raw, expected) => {
    const res = canonicalizePlannerQuery(new URLSearchParams(raw));
    expect(res.changed).toBe(true);
    expect(res.search).toBe(expected);
  });
});

describe("/houi/planner middleware canonical redirects", () => {
  it.each([
    ["?foo=bar", "https://example.com/houi/planner"],
    [
      "?from=tokyo&star=3&purpose=daytrip&weeks=8",
      "https://example.com/houi/planner?star=3&purpose=daytrip&weeks=8&from=tokyo",
    ],
    [
      "?star=6&purpose=long_stay&weeks=8&months=6&from=22138",
      "https://example.com/houi/planner?star=6&purpose=long_stay&months=6&from=22138",
    ],
  ])("redirects %s before rendering", async (search, expected) => {
    const response = await middleware(
      new NextRequest(`https://example.com/houi/planner${search}`),
    );
    expect(response.status).toBe(301);
    expect(response.headers.get("location")).toBe(expected);
    expect(response.headers.get("cache-control")).toBe("public, max-age=86400");
  });

  it("does not 301-redirect canonical share URLs or _rsc client transitions", async () => {
    for (const url of [
      "https://example.com/houi/planner",
      "https://example.com/houi/planner?star=3&purpose=daytrip&weeks=8&from=tokyo",
      "https://example.com/houi/planner?star=6&purpose=long_stay&months=6&from=22138",
      "https://example.com/houi/planner?star=3&from=tokyo&_rsc=abc12",
    ]) {
      const response = await middleware(new NextRequest(url));
      expect(response.status).not.toBe(301);
    }
  });
});
