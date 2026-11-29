import slugs from "./offThemeBlogSlugs.json";

/**
 * 引越しの方位・住まいから外れた記事。
 *
 * 作業ログ（agent-）と同じく、コード側の slug 一覧で公開面から落とす。
 * 記事は下書きとして扱い、URL を直接開いても 404 にする。原稿と DB の行は
 * 残し、公開面の一覧・RSS・サイトマップから外す。
 *
 * 一覧・RSS・サイトマップはここを見る。頁そのもの（loadBlogPost）は見ない。
 */
export const OFF_THEME_BLOG_SLUGS: readonly string[] = slugs;

const OFF_THEME = new Set<string>(slugs);

export function isOffThemeBlogSlug(slug: string): boolean {
  return OFF_THEME.has(slug);
}
