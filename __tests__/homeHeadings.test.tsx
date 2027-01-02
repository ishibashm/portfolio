import { readFileSync, readdirSync } from "node:fs";
import { expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { HonmeiStarLinks } from "@/components/houi/HonmeiStarLinks";
import { HOME_H2 } from "@/components/home/headings";

/**
 * ホームの見出しは、階層ごとに書体と大きさを 1 つにする。札ごとに書いていた
 * ときは、h2 に明朝とゴシックが混ざり、大きさも 12〜20px だった（2027-01-03）。
 */
const DIR = "src/components/home";

it.each(["2", "3"])("ホームの h%s は共通の見た目を使う", (level) => {
  const loose: string[] = [];
  let found = 0;
  for (const file of readdirSync(DIR).filter((f) => f.endsWith(".tsx"))) {
    const source = readFileSync(`${DIR}/${file}`, "utf8");
    for (const [tag] of source.matchAll(
      new RegExp(`<h${level}\\b[^>]*>`, "g"),
    )) {
      found += 1;
      // 恋愛の目安だけは色が紺なので、書体と大きさを直に書いてある
      if (
        !tag.includes(`HOME_H${level}`) &&
        !tag.includes("font-serif text-base font-bold leading-snug")
      )
        loose.push(`${file}: ${tag}`);
    }
  }
  expect(found).toBeGreaterThan(3);
  expect(loose).toEqual([]);
});

it("本命星の入口の見出しは、ホームでだけそろえ、/houi では変えない", () => {
  expect(renderToStaticMarkup(<HonmeiStarLinks year={2027} />)).toContain(
    '<h2 class="font-bold">',
  );
  expect(
    renderToStaticMarkup(
      <HonmeiStarLinks year={2027} withNextYear headingClassName={HOME_H2} />,
    ).match(new RegExp(`<h2 class="${HOME_H2}">`, "g")),
  ).toHaveLength(2);
});

it("文字を大きくするのはホームの範囲のスマホ幅だけ", () => {
  const css = readFileSync("src/app/globals.css", "utf8");
  expect(css).toMatch(
    /@media \(max-width: 767\.98px\) \{\s*\.home-mobile-text \{\s*--text-xs: 0\.875rem;/,
  );
  expect(readFileSync(`${DIR}/HomeMain.tsx`, "utf8")).toContain(
    "home-mobile-text",
  );
});
