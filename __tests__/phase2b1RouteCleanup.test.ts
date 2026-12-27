import { describe, expect, it } from "vitest";
import nextConfig from "../next.config";
import { GONE_PATHS, isGonePath } from "@/lib/gonePaths";
import { CORE_ROUTES } from "@/lib/siteStructure";

const EXPECTED_301: Record<string, string> = {
  "/relocation/timing": "/calendar",
  "/relocation/wealth": "/relocation/arbitrage",
  "/relocation/simulator": "/relocation/arbitrage",
  "/relocation/market": "/relocation/arbitrage",
  "/relocation/purchase": "/bunseki#life-calculators",
  "/relocation/total-cost": "/bunseki#life-calculators",
  "/houi/relocation-calendar": "/houi/planner",
  "/houi/bad-direction-breakdown": "/calendar",
  "/houi/fortune-compare": "/houi",
  "/rekishi": "/blog",
  "/koyomi-jijitsu": "/calendar",
};

const EXPECTED_410 = [
  "/relocation/appraisal",
  "/relocation/history",
  "/relocation/yield",
  "/kensho",
] as const;

describe("Phase 2-B-1 週0PVルート整理のリダイレクト・410整合", () => {
  it("整理対象ルートがすべて 301 で現役先へ直結し、リダイレクト連鎖が 0 件である", async () => {
    const redirects = (await nextConfig.redirects?.()) ?? [];
    const bySource = new Map(redirects.map((r) => [r.source, r]));

    for (const [source, destination] of Object.entries(EXPECTED_301)) {
      const entry = bySource.get(source);
      expect(entry, `${source} の 301 設定が無い`).toBeDefined();
      expect(entry?.destination, source).toBe(destination);
      expect(entry?.statusCode, source).toBe(301);

      // 転送先のパス自身が別のリダイレクト元や 410 に当たらない（連鎖 0）
      const destPath = destination.split("#")[0];
      expect(
        bySource.has(destPath),
        `${source} -> ${destPath} が連鎖している`,
      ).toBe(false);
      expect(isGonePath(destPath), `${source} -> ${destPath} が 410`).toBe(
        false,
      );
    }
  });

  it("後継のない廃止ルートが 410 Gone になり、301 や CORE_ROUTES と重複しない", async () => {
    const redirects = (await nextConfig.redirects?.()) ?? [];
    const redirectSources = new Set(redirects.map((r) => r.source));
    const coreHrefs = new Set(CORE_ROUTES.map((r) => r.href));

    for (const path of EXPECTED_410) {
      expect(GONE_PATHS, path).toContain(path);
      expect(isGonePath(path), path).toBe(true);
      expect(isGonePath(`${path}/`), `${path}/`).toBe(true);
      expect(redirectSources.has(path), `${path} が 301 と衝突`).toBe(false);
      expect(coreHrefs.has(path), `${path} が CORE_ROUTES に残存`).toBe(false);
    }
  });

  it("CORE_ROUTES に整理済みルートが 1 件も残っていない", () => {
    const coreHrefs = new Set(CORE_ROUTES.map((r) => r.href));
    for (const source of Object.keys(EXPECTED_301)) {
      expect(coreHrefs.has(source), `${source} が CORE_ROUTES に残存`).toBe(
        false,
      );
    }
  });
});
