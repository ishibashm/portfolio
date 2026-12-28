import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import nextConfig from "../next.config";

/*
  Cloud Run の書き込み先はメモリ上にある。ISR の控えをディスクへ書くと
  頁の数だけメモリが減り、1GiB のインスタンスが停止した（2026-12-28）。
*/
describe("ISR の控えでメモリを使い切らない", () => {
  it("ディスクへ書かず、メモリ内の控えには上限がある", () => {
    expect(nextConfig.experimental?.isrFlushToDisk).toBe(false);
    expect(nextConfig.cacheMaxMemorySize).toBeGreaterThan(0);
    expect(nextConfig.cacheMaxMemorySize).toBeLessThanOrEqual(
      128 * 1024 * 1024,
    );
  });

  it("next/image は変換を使わない（控えが無く、毎回変換になるため）", () => {
    const root = path.join(process.cwd(), "src");
    const optimized = readdirSync(root, { recursive: true, encoding: "utf8" })
      .filter((file) => file.endsWith(".tsx"))
      .filter((file) => {
        const code = readFileSync(path.join(root, file), "utf8");
        if (!/^import Image\b.*from "next\/image"/m.test(code)) return false;
        return code
          .split(/<Image\b/)
          .slice(1)
          .some((tag) => !/^\s*unoptimized$/m.test(tag.split("/>")[0]));
      });
    expect(optimized).toEqual([]);
  });
});
