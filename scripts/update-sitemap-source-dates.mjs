// src/data/sitemapSourceDates.json を git の更新日から作り直す。
// 本番の Docker ビルドには .git が無いので、サイトマップの lastmod はこの写しを使う。
//
// deploy.yml がビルドの直前に毎回これを実行する（全履歴を取った checkout で）。
// PR の中で作った写しは squash マージでコミット日が変わって古くなるため、
// マージ後の master から作り直さないと正しい日付にならない。
// リポジトリに置いてある写しは、手元のビルドと、作り直せなかったときの控え。
//
// 浅い clone では境目のコミットが全ファイルを足したように見え、日付が全部
// そのコミットの日になる。黙って間違った写しを書かないよう、ここで止める。
//
//   node scripts/update-sitemap-source-dates.mjs [--out <path>]
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const outIndex = process.argv.indexOf("--out");
const outPath =
  outIndex > -1
    ? path.resolve(process.argv[outIndex + 1])
    : path.join(root, "src/data/sitemapSourceDates.json");

const shallow = execFileSync("git", ["rev-parse", "--is-shallow-repository"], {
  cwd: root,
  encoding: "utf8",
}).trim();
if (shallow !== "false") {
  console.error(
    "浅い clone なので作れない（日付が境目のコミットに揃ってしまう）",
  );
  process.exit(1);
}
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
fs.writeFileSync(outPath, `${JSON.stringify(out, null, 1)}\n`);
console.log(`${Object.keys(out).length} files`);
