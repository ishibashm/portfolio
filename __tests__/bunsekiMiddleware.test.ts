import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { middleware } from "@/middleware";

describe("/bunseki middleware canonical redirects", () => {
  it.each([
    ["?range=garbage&s=bad&tf=1h", "https://example.com/bunseki"],
    ["?foo=bar", "https://example.com/bunseki"],
    [
      "?range=3m&s=usdjpy,us10y,jp10y,cpanxw,temp&tf=m",
      "https://example.com/bunseki?tf=m",
    ],
  ])("redirects %s before rendering", async (search, expected) => {
    const response = await middleware(
      new NextRequest(`https://example.com/bunseki${search}`),
    );

    expect(response.status).toBe(301);
    expect(response.headers.get("location")).toBe(expected);
    expect(response.headers.get("cache-control")).toBe("public, max-age=86400");
  });
});
