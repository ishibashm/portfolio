// src/data/sitemapSourceDates.json を git の更新日から作り直す。
// 本番の Docker ビルドには .git が無いので、サイトマップの lastmod はこの写しを使う。
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const files = execFileSync(
  "git",
  [
    "ls-files",
    "src/app",
    "src/components/home/HomeMain.tsx",
    "src/lib/siteStructure.ts",
    "src/lib/areaEditorial.ts",
    "src/lib/areaContent.ts",
    "src/lib/prefEditorial.ts",
    "src/lib/prefContent.ts",
    "src/lib/kigakuContent.ts",
    "src/lib/monthlyCalendar.ts",
    "src/lib/yearlyCalendar.ts",
    "src/lib/calendarMonthNotes.ts",
    "src/lib/guideContent.ts",
    "src/lib/bunseki/methodologyContent.ts",
  ],
  { cwd: root, encoding: "utf8" },
)
  .split("\n")
  .filter(Boolean)
  .sort();
const out = {};
for (const file of files) {
  const date = execFileSync("git", ["log", "-1", "--format=%cs", "--", file], {
    cwd: root,
    encoding: "utf8",
    env: { ...process.env, TZ: "Asia/Tokyo" },
  }).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(date)) out[file] = date;
}
fs.writeFileSync(
  path.join(root, "src/data/sitemapSourceDates.json"),
  `${JSON.stringify(out, null, 1)}\n`,
);
console.log(`${Object.keys(out).length} files`);
