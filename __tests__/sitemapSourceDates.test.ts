import { describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";

/**
 * 本番の Docker ビルドには .git が無いので、サイトマップの lastmod は
 * src/data/sitemapSourceDates.json（git の更新日の写し）を使う。
 *
 * 写しは deploy.yml がビルドの直前に scripts/update-sitemap-source-dates.mjs
 * で毎回作り直す。PR の中で作った写しは squash マージでコミット日が変わって
 * 古くなるので、リポジトリに置いた写しが git と一致することは求めない
 * （以前はそれを求めていて、完全な履歴のある手元でだけ毎回落ちていた）。
 * ここでは、デプロイで使う作り方が git の更新日どおりの写しを作ることを見る。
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

describe("サイトマップの更新日の写し", () => {
  it.skipIf(!gitHistoryComplete())(
    "デプロイで使う作り方が、git の更新日どおりの写しを作る",
    () => {
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sitemap-dates-"));
      const out = path.join(dir, "dates.json");
      try {
        execFileSync(
          process.execPath,
          ["scripts/update-sitemap-source-dates.mjs", "--out", out],
          { cwd: ROOT, stdio: "ignore" },
        );
        const made = JSON.parse(fs.readFileSync(out, "utf8")) as Record<
          string,
          string
        >;
        // サイトマップが読む頁の本体が入っていること（空の写しで通さない）
        expect(made["src/app/page.tsx"]).toMatch(/^\d{4}-\d{2}-\d{2}$/);
        expect(made["src/app/houi/[year]/page.tsx"]).toMatch(
          /^\d{4}-\d{2}-\d{2}$/,
        );
        const wrong = Object.entries(made)
          .filter(([file, date]) => gitDate(file) !== date)
          .map(([file]) => file);
        expect(wrong).toEqual([]);
      } finally {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    },
    30_000,
  );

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
