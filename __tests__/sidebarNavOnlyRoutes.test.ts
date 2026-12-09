import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  CORE_ROUTES,
  isListedInNav,
  NAV_ONLY_ROUTES,
  navRoutesForGroup,
  ROUTE_GROUPS,
} from "@/lib/siteStructure";

/*
  /bunseki はナビにもどの頁本文にも入口が無く、URL を知っている人しか
  開けなかった（2026-12-09）。索引しない頁なので中核（サイトマップ・
  robots・広告）には入れず、ナビの行だけを与える。
*/

describe("ナビにだけ載せる道具（NAV_ONLY_ROUTES）", () => {
  it("/bunseki は「たしかめる」群の /kensho の直後に並ぶ", () => {
    const hrefs = navRoutesForGroup("verify", ["/annai"]).map((r) => r.href);
    expect(hrefs).toEqual(["/kensho", "/bunseki", "/mcp"]);
  });

  it("中核（CORE_ROUTES）には入れない。入れるとサイトマップと広告まで開く", () => {
    for (const r of NAV_ONLY_ROUTES) {
      expect(
        CORE_ROUTES.some((c) => c.href === r.href),
        r.href,
      ).toBe(false);
    }
  });

  it("ナビにだけ載せる頁は、実際に索引しない宣言を持っている", () => {
    for (const r of NAV_ONLY_ROUTES) {
      const src = readFileSync(
        join(
          process.cwd(),
          "src",
          "app",
          ...r.href.split("/").filter(Boolean),
          "page.tsx",
        ),
        "utf8",
      );
      expect(src, r.href).toMatch(/robots:\s*NOINDEX_ROBOTS/);
    }
  });

  it("他の群の並びは中核の定義のまま変わらない", () => {
    for (const g of ROUTE_GROUPS) {
      if (g.key === "verify") continue;
      expect(navRoutesForGroup(g.key).map((r) => r.href)).toEqual(
        CORE_ROUTES.filter((r) => r.group === g.key && isListedInNav(r)).map(
          (r) => r.href,
        ),
      );
    }
  });

  it("サイドバーはこの関数で群を組んでいる（写しを作っていない）", () => {
    const src = readFileSync(
      join(process.cwd(), "src", "components", "GlobalSidebar.tsx"),
      "utf8",
    );
    expect(src).toContain("navRoutesForGroup(");
    expect(src).not.toMatch(/CORE_ROUTES\.filter/);
  });

  it("after が見つからなければ群の末尾に足す", () => {
    // /kensho を除くと置き場の目印が無くなる
    const hrefs = navRoutesForGroup("verify", ["/annai", "/kensho"]).map(
      (r) => r.href,
    );
    expect(hrefs).toEqual(["/mcp", "/bunseki"]);
  });
});
