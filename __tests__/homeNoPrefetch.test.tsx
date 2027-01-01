import { readFileSync } from "fs";
import { join } from "path";
import { describe, expect, it } from "vitest";

/**
 * ホームとフッターの優先度の低いリンクは先読みしない。
 *
 * 既定のままだと、ホームを下まで送る間に数十件の要求が重なる。ログイン中は
 * 1 件ごとに middleware が認証を確かめるので、画面の API と CPU を取り合う。
 * Link を足すときに省くと黙って戻るため、字面で固定する（sidebarNoPrefetch と同じ）。
 */
const links = (file: string) =>
  readFileSync(join(__dirname, "../src/components", file), "utf8").match(
    /<Link\b[^]*?<\/Link>/g,
  ) ?? [];

describe("ホームのリンクの先読み", () => {
  it.each(["SiteFooter.tsx", "home/TodayLoveOutlook.tsx"])(
    "%s は 1 つも先読みしない",
    (file) => {
      expect(links(file).length).toBeGreaterThan(0);
      for (const link of links(file))
        expect(link).toContain("prefetch={false}");
    },
  );

  it("HomeMain が先読みするのは、見出しの 2 つのボタンだけ", () => {
    const prefetched = links("home/HomeMain.tsx").filter(
      (link) => !link.includes("prefetch={false}"),
    );
    expect(prefetched).toHaveLength(2);
    expect(prefetched[0]).toContain("href={arbitrageHref(origin)}");
    expect(prefetched[1]).toContain('href="/houi/today"');
  });
});
