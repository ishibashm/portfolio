import { describe, expect, it } from "vitest";
import { createRequire } from "module";
import path from "path";
import { getBlogPosts } from "@/lib/blog";
import { isOffThemeBlogSlug } from "@/lib/offThemeBlog";

/**
 * サイトマップの lastmod が、本当に変わった日だけを名乗ること。
 *
 * 以前は next-sitemap の既定（autoLastmod）で、**ビルド時刻が全 URL に
 * 入っていた。**master へのマージ＝デプロイなので、ほぼ毎日、全頁が
 * 「今日更新」を名乗る。Google は実際の更新と合わない lastmod を読まない。
 * Search Console（2026-10-02）では「検出 - インデックス未登録」が 361 件
 * あり、どれから読みに来るかの手がかりを自分で潰していた。
 *
 * 設定の transform を直接呼んで、出る値を見る。
 */

const require_ = createRequire(import.meta.url);
const config = require_(path.resolve(process.cwd(), "next-sitemap.config.js"));

const transform = (loc: string) => config.transform(config, loc);

describe("サイトマップの lastmod", () => {
  it("ビルド時刻を全 URL に入れない（autoLastmod を切っている）", async () => {
    expect(config.autoLastmod).toBe(false);
    for (const loc of [
      "/",
      "/houi",
      "/calendar",
      "/houi/area/13101",
      "/about",
      "/guide",
    ]) {
      expect((await transform(loc)).lastmod, loc).toMatch(
        /^\d{4}-\d{2}-\d{2}$/,
      );
    }
  });

  it("市区町村ページの lastmod は住宅統計の生成日以降", async () => {
    const housing = require_(
      path.resolve(process.cwd(), "src/data/housingStats.json"),
    ) as { generatedAt: string };
    const day = new Date(Date.parse(housing.generatedAt) + 9 * 60 * 60 * 1000)
      .toISOString()
      .slice(0, 10);
    const lastmod = (await transform("/houi/area/13101")).lastmod as string;
    expect(lastmod >= day).toBe(true);
  });

  const posts = getBlogPosts().filter((post) => !isOffThemeBlogSlug(post.slug));

  it.each(posts.map((p) => [p.slug, p.updatedAt ?? p.publishedAt] as const))(
    "/blog/%s は記事の更新日（無ければ公開日）",
    async (slug, want) => {
      expect((await transform(`/blog/${slug}`)).lastmod).toBe(want);
    },
  );

  it("/blog は記事の中で最も新しい日", async () => {
    const latest = posts
      .map((p) => p.updatedAt ?? p.publishedAt)
      .sort()
      .at(-1);
    expect((await transform("/blog")).lastmod).toBe(latest);
  });

  it("changefreq と priority は出さない", async () => {
    const field = await transform("/blog");
    expect(field.loc).toBe("/blog");
    expect(field.changefreq).toBeUndefined();
    expect(field.priority).toBeUndefined();
    expect(field.alternateRefs).toEqual([]);
    expect("changefreq" in field).toBe(false);
    expect("priority" in field).toBe(false);
  });
});
