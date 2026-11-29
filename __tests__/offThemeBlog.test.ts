import { describe, expect, it } from "vitest";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { createRequire } from "node:module";
import { OFF_THEME_BLOG_SLUGS, isOffThemeBlogSlug } from "@/lib/offThemeBlog";
import { getBlogPost, getBlogPosts } from "@/lib/blog";
import { GONE_PATHS } from "@/lib/gonePaths";
import nextConfig from "../next.config";

const require_ = createRequire(import.meta.url);

describe("テーマ外の記事", () => {
  it("指定した slug をコード側の一覧で持つ", () => {
    expect(OFF_THEME_BLOG_SLUGS).toContain("action-speed-and-completion-time");
    expect(OFF_THEME_BLOG_SLUGS).toContain(
      "prediction-journal-before-and-after",
    );
    expect(isOffThemeBlogSlug("can-you-recover-from-honmei-teki")).toBe(false);
    expect(new Set(OFF_THEME_BLOG_SLUGS).size).toBe(
      OFF_THEME_BLOG_SLUGS.length,
    );
  });

  // 2026-11-19: テーマ外 21 本は下書き（draft: true）に戻し、頁は 404 にした。
  // 原稿ファイルは残すが getBlogPost では返らない。
  const DRAFTED = new Set(OFF_THEME_BLOG_SLUGS);

  it("原稿ファイルは残し、下書きにした記事は getBlogPost では返らない", () => {
    expect(DRAFTED.size).toBe(21);
    for (const slug of OFF_THEME_BLOG_SLUGS) {
      expect(existsSync(join("content", "blog", `${slug}.md`)), slug).toBe(
        true,
      );
      expect(getBlogPost(slug), slug).toBeUndefined();
    }
  });

  it("サイトマップの除外と lastmod から外す", () => {
    const config = require_("../next-sitemap.config.js");
    const exclude: string[] = config.exclude;
    for (const slug of OFF_THEME_BLOG_SLUGS) {
      expect(exclude, slug).toContain(`/blog/${slug}`);
      expect(config.blogLastmod[`/blog/${slug}`], slug).toBeUndefined();
    }
    expect(exclude).toContain("/blog/sort/date");
    const indexed = getBlogPosts().filter(
      (post) => !isOffThemeBlogSlug(post.slug),
    );
    expect(config.blogLastmod["/blog"]).toBe(
      indexed
        .map((post) => post.updatedAt ?? post.publishedAt)
        .sort()
        .at(-1),
    );
  });

  it("年干支と中庸の記事は下書きのまま、個別の301を持ち410にしない", async () => {
    const removed = [
      ["year-stems-and-business-start-dates", "/blog/sixty-kanshi-and-history"],
      ["chuyo-and-workload-allocation", "/blog/ten-stems-yin-yang-metaphors"],
    ];
    const redirects = (await nextConfig.redirects?.()) ?? [];
    for (const [slug, destination] of removed) {
      expect(getBlogPost(slug), slug).toBeUndefined();
      expect(redirects).toContainEqual({
        source: `/blog/${slug}`,
        destination,
        statusCode: 301,
      });
      expect(GONE_PATHS).not.toContain(`/blog/${slug}`);
    }
  });

  it("公開中の原稿・src・FAQ は削除済み記事や /extract にリンクしない", () => {
    const forbidden = [
      "/blog/year-stems-and-business-start-dates",
      "/blog/chuyo-and-workload-allocation",
      "/blog/when-you-cannot-avoid-a-bad-direction",
      "/blog/taikyoku-where-to-measure-from",
      "/extract",
    ];
    const offTheme = new Set(OFF_THEME_BLOG_SLUGS);
    const markdown = readdirSync("content/blog")
      .filter((name) => name.endsWith(".md"))
      .filter((name) => !offTheme.has(name.slice(0, -3)))
      .filter((name) => !name.startsWith("agent-"));
    const publicContent = markdown.map((name) =>
      readFileSync(join("content/blog", name), "utf8"),
    );
    const publicSrc = ["src/app", "src/components"].flatMap((root) =>
      readdirSync(root, { recursive: true })
        .filter((name): name is string => typeof name === "string")
        .filter((name) => /\.(?:ts|tsx|js|jsx)$/.test(name))
        .map((name) => readFileSync(join(root, name), "utf8")),
    );
    const publicSources = [
      ...publicContent,
      ...publicSrc,
      readFileSync("src/data/faq.json", "utf8"),
    ];
    for (const source of publicSources) {
      for (const path of forbidden) expect(source).not.toContain(path);
    }
  });
});
