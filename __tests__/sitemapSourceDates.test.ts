import { describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

/**
 * 本番の Docker ビルドには .git が無いので、サイトマップの lastmod は
 * src/data/sitemapSourceDates.json（git の更新日の写し）を使う。
 * 写しが実際の git の更新日とずれていないかを、git のある所で確かめる。
 * ずれたら `node scripts/update-sitemap-source-dates.mjs` で作り直す。
 */

const ROOT = path.resolve(__dirname, "..");
const require_ = createRequire(import.meta.url);

function gitAvailable(): boolean {
  try {
    execFileSync("git", ["rev-parse", "--git-dir"], {
      cwd: ROOT,
      stdio: "ignore",
    });
    return true;
  } catch {
    return false;
  }
}

/**
 * 浅い clone（CI の actions/checkout は fetch-depth: 2）では、境目の commit が
 * すべてのファイルを足したように見え、git log の日付が本当の更新日にならない。
 * そこでは比べても意味が無いので飛ばす。
 */
function gitHistoryComplete(): boolean {
  if (!gitAvailable()) return false;
  try {
    const out = execFileSync("git", ["rev-parse", "--is-shallow-repository"], {
      cwd: ROOT,
      encoding: "utf8",
    }).trim();
    return out === "false";
  } catch {
    return false;
  }
}

function gitDate(rel: string): string | undefined {
  const out = execFileSync("git", ["log", "-1", "--format=%cs", "--", rel], {
    cwd: ROOT,
    encoding: "utf8",
    env: { ...process.env, TZ: "Asia/Tokyo" },
  }).trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(out) ? out : undefined;
}

const saved = JSON.parse(
  fs.readFileSync(path.join(ROOT, "src/data/sitemapSourceDates.json"), "utf8"),
) as Record<string, string>;

describe("サイトマップの更新日の写し", () => {
  it.skipIf(!gitHistoryComplete())("git の更新日と一致する", () => {
    const stale = Object.entries(saved)
      .filter(
        ([file, date]) =>
          fs.existsSync(path.join(ROOT, file)) && gitDate(file) !== date,
      )
      .map(([file]) => file);
    expect(stale, "scripts/update-sitemap-source-dates.mjs で作り直す").toEqual(
      [],
    );
  });

  it("git が無くても、サイトマップの頁に lastmod が付く", async () => {
    const config = require_(path.join(ROOT, "next-sitemap.config.js"));
    for (const loc of ["/", "/about", "/houi/2027", "/guide", "/privacy"]) {
      const { lastmod } = await config.transform(config, loc);
      const day =
        typeof lastmod === "string"
          ? lastmod.slice(0, 10)
          : lastmod instanceof Date
            ? lastmod.toISOString().slice(0, 10)
            : undefined;
      expect(day, loc).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
  });
});
