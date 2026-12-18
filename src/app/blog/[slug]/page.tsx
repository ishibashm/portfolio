import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Clock3 } from "lucide-react";
import { BlogArticleBody } from "@/components/blog/BlogArticleBody";
import { BlogHero } from "@/components/blog/BlogHero";
import { ArticleToolCta } from "@/components/blog/ArticleToolCta";
import {
  ArticleJsonLd,
  BreadcrumbJsonLd,
  FaqJsonLd,
} from "@/components/JsonLd";
import { extractFaq, hasEnoughFaq } from "@/lib/articleFaq";
import { AdBanner } from "@/components/ads/AdBanner";
import { AffiliatePlacement } from "@/components/ads/AffiliateLink";
import { offersForPath } from "@/lib/affiliateOffers";
import {
  getBlogPosts as getMarkdownBlogPosts,
  formatBlogDate,
} from "@/lib/blog";
import { loadBlogPageData } from "@/lib/blogStore";
import { pickRelatedPosts } from "@/lib/blogRelated";
import { blogTopic } from "@/lib/comments";
import { DirectionComments } from "@/components/comments/DirectionComments";
import {
  DEFAULT_SOCIAL_IMAGE,
  blogHeroWebp,
  blogImagePath,
} from "@/lib/blogImage";
import { pageOpenGraph } from "@/lib/siteUrl";
import { isAgentLogSlug } from "@/lib/agentLog";
import { isOffThemeBlogSlug } from "@/lib/offThemeBlog";
import { NOINDEX_ROBOTS, SITE_NAME } from "@/lib/siteStructure";
import { extractHeadings } from "@/lib/blogToc";
import { primaryPageFor } from "@/lib/articlePrimaryPage";
import { OperatorByline } from "@/components/OperatorByline";

/**
 * DB に入れた記事は、ビルド時には存在しない。焼き切らずに受ける。
 *
 * dynamicParams を false のままにすると、管理画面から出した記事の URL が
 * 404 になる（generateStaticParams が返した slug 以外を拒むため）。
 */
export const dynamicParams = true;
/**
 * 60 秒。ルートレイアウトの fetch が revalidate: 60 を持っており、Next は
 * ルート内でいちばん小さい値を採るので、ここを大きくしても効かない。
 * 実際に効く値を書く（/blog も同じ）。
 */
export const revalidate = 60;

/**
 * 事前に焼く slug は **Markdown 側だけ**から出す。
 *
 * ここで DB を引くと、ビルドが DB へ繋がることを前提にしてしまう。
 * 繋がらなければビルドごと落ちる。DB にしか無い記事は dynamicParams で
 * 初回アクセス時に組めばよく、事前生成は「確実に手元にあるもの」に
 * 限るのが安全。
 */
export function generateStaticParams() {
  return getMarkdownBlogPosts()
    .filter((post) => !isAgentLogSlug(post.slug))
    .map((post) => ({ slug: post.slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const { post } = await loadBlogPageData(slug);
  if (!post) return {};

  const path = `/blog/${post.slug}`;
  return {
    /*
      title の後ろに付く「 | Cloud Palette」（16 字）まで含めて 45 字を
      超える記事は、サイト名を付けずに記事名だけを出す。検索結果で
      記事名の後ろが切れないようにするため。記事名そのものは変えない。
    */
    title:
      `${post.title} | ${SITE_NAME}`.length > 45
        ? { absolute: post.title }
        : post.title,
    description: post.description,
    alternates: { canonical: path },
    openGraph: pageOpenGraph(path, post.title, post.description, {
      type: "article",
      omitImages: true,
      publishedTime: post.publishedAt,
      modifiedTime: post.updatedAt,
      tags: post.tags,
    }),
    /*
      公開中の記事だけがここへ届く。テーマ外の記事は下書きとして
      getBlogPost から除外し、頁自体を 404 にする。
    */
    ...(isOffThemeBlogSlug(post.slug) ? { robots: NOINDEX_ROBOTS } : {}),
  };
}

export default async function BlogPostPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  // generateMetadata と同じ呼び出し。リクエスト内では 1 回に畳まれる
  // （lib/blogStore の loadBlogPageData）。
  const { post, related: relatedPosts } = await loadBlogPageData(slug);
  if (!post) notFound();

  const path = `/blog/${post.slug}`;
  /* 記事ごとの図。共通の画像に落ちているときは本文に出さない。 */
  const socialImage = blogImagePath(post.slug);
  const heroImage = socialImage === DEFAULT_SOCIAL_IMAGE ? null : socialImage;
  const heroWebp = heroImage ? blogHeroWebp(post.slug) : null;
  // 自分以外を全部出していた。3 本の頃は 2 件で済んでいたが、23 本に
  // なった時点で全記事の脇に 22 件が並んでいた（lib/blogRelated）。
  const related = pickRelatedPosts(post, relatedPosts);
  const headings = extractHeadings(post.body);
  /*
    問いの形の見出しと直後の段落を組にして FAQPage に出す。**本文から
    取るだけ**で、構造化データのために書き足さない（lib/articleFaq）。
    2 組そろわない記事では出さない。

    題も渡す。題が問いの形なら「先に結論」の節をその答えにする。どちらも
    頁に出ている（題は下の h1、結論は本文）。
  */
  const faq = extractFaq(post.body, post.title);
  const affiliate = offersForPath(path)[0];
  const primaryPage = primaryPageFor(post.slug);

  return (
    <div className="min-h-screen bg-background text-ink">
      <ArticleJsonLd
        type="BlogPosting"
        headline={post.title}
        description={post.description}
        path={path}
        keywords={post.tags}
        datePublished={post.publishedAt}
        dateModified={post.updatedAt ?? post.publishedAt}
        image={`/blog/${post.slug}/opengraph-image`}
      />
      <BreadcrumbJsonLd
        items={[
          { name: "ホーム", path: "/" },
          { name: "引越しの読みもの", path: "/blog" },
          { name: post.title, path },
        ]}
      />
      {hasEnoughFaq(faq) && <FaqJsonLd items={faq} />}

      <main className="mx-auto max-w-[1700px] px-5 py-10 md:py-14">
        <nav className="text-xs text-ink-muted">
          <Link href="/blog" className="font-bold hover:text-accent">
            引越しの読みもの
          </Link>
          <span className="mx-2">/</span>
          <span>{post.category}</span>
        </nav>

        {/* スマホでも列は minmax(0,1fr)。grid-cols-1（minmax(auto,1fr)）だと、本文の長い語や
            表の幅に列が引っ張られ、ページ全体が横に広がって画面ごと縮んで見えた。 */}
        <div className="mt-8 grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1fr)_300px] lg:items-start">
          <article className="min-w-0">
            <div className="flex flex-wrap items-center gap-3 text-xs text-ink-muted">
              <span className="rounded-full bg-theme-accent-soft px-3 py-1 font-bold text-accent">
                {post.category}
              </span>
              <time dateTime={post.publishedAt}>
                公開 {formatBlogDate(post.publishedAt)}
              </time>
              {post.updatedAt && post.updatedAt !== post.publishedAt && (
                <time dateTime={post.updatedAt}>
                  更新 {formatBlogDate(post.updatedAt)}
                </time>
              )}
              <span className="inline-flex items-center gap-1">
                <Clock3 className="h-3.5 w-3.5" /> 約{post.readingMinutes}分
              </span>
              <OperatorByline />
            </div>

            <h1 className="mt-5 font-serif text-3xl font-bold leading-tight tracking-tight md:text-4xl md:leading-tight">
              {post.title}
            </h1>
            <p className="mt-5 border-l-4 border-theme-border pl-4 text-sm leading-7 text-ink-muted">
              {post.description}
            </p>

            {primaryPage && (
              <p
                data-testid="primary-page-notice"
                className="mt-5 rounded-2xl border border-theme-border bg-theme-accent-soft p-4 text-sm leading-relaxed"
              >
                {primaryPage.lead}
                <Link
                  href={primaryPage.href}
                  className="inline-flex min-h-11 items-center font-bold text-accent underline"
                >
                  {primaryPage.label}
                </Link>
                へ。この記事は、その表の読み方を説明します。
              </p>
            )}

            {heroImage && (
              <BlogHero
                src={heroImage}
                webp={heroWebp}
                alt={`${post.title} — 記事の要点を図にしたもの`}
              />
            )}

            {affiliate ? (
              <AffiliatePlacement
                offer={affiliate}
                variant="compact"
                className="lg:hidden"
              />
            ) : null}

            <div className="mt-8">
              <BlogArticleBody
                body={post.body}
                video={{
                  youtubeId: post.youtubeId,
                  title: post.videoTitle || post.title,
                  description: post.videoDescription || post.description,
                  uploadDate: post.videoUploadDate,
                  duration: post.videoDuration,
                  cover: socialImage,
                }}
              />
            </div>

            {/*
              本文を読み終えた場所に道具への入口を置く。以前はここから
              「記事一覧へ戻る」しか無く、記事は行き止まりだった。
              広告の上に置く。広告の下だと、本文の終わりで離脱した人に
              は見えない。
            */}
            <ArticleToolCta tags={post.tags} />

            <div className="mt-12">
              <AdBanner />
            </div>

            <div className="mt-10 border-t border-theme-border dark:border-theme-border pt-6">
              <Link
                href="/blog"
                className="text-sm font-bold text-accent hover:underline"
              >
                ← 記事一覧へ戻る
              </Link>
            </div>
          </article>

          <aside className="space-y-5 lg:sticky lg:top-8">
            {affiliate ? (
              <AffiliatePlacement
                offer={affiliate}
                variant="sidebar"
                className="hidden lg:block"
              />
            ) : null}
            <section className="rounded-2xl border border-theme-border dark:border-theme-border bg-theme-surface p-5">
              <h2 className="font-serif text-sm font-bold">この記事のタグ</h2>
              <div className="mt-3 flex flex-wrap gap-2">
                {post.tags.map((tag) => (
                  <span
                    key={tag}
                    className="rounded-full bg-stone-100 dark:bg-theme-subtle px-2.5 py-1 text-[11px] text-ink-muted"
                  >
                    #{tag}
                  </span>
                ))}
              </div>
            </section>

            {related.length > 0 && (
              <section className="rounded-2xl border border-theme-border dark:border-theme-border bg-theme-surface p-5">
                <h2 className="font-serif text-sm font-bold">あわせて読む</h2>
                <div className="mt-3 space-y-3">
                  {related.map((item) => (
                    <Link
                      key={item.slug}
                      href={`/blog/${item.slug}`}
                      className="block text-xs font-semibold leading-5 text-ink hover:text-accent"
                    >
                      {item.title} →
                    </Link>
                  ))}
                </div>
              </section>
            )}

            {/* 目次は「あわせて読む」の下（運営者の指定）。本文の横に
                独立した段として置いていたときは、目次が短いのでその下が
                丸ごと余白になっていた。見出しが 1 つでは目次にならない
                ので 2 つから出す。アンカー id は描画側（BlogArticleBody の
                h2）と同じ headingId で作っているため、必ず飛べる。 */}
            {headings.length >= 2 && (
              <nav
                aria-label="目次"
                className="rounded-2xl border border-theme-border dark:border-theme-border bg-theme-surface p-5"
              >
                <h2 className="font-serif text-sm font-bold">目次</h2>
                <ol className="mt-3 space-y-2.5 text-xs leading-5">
                  {headings.map((h) => (
                    <li key={h.id}>
                      <a
                        href={`#${h.id}`}
                        className="text-ink-muted hover:text-accent"
                      >
                        {h.text}
                      </a>
                    </li>
                  ))}
                </ol>
              </nav>
            )}
          </aside>
        </div>

        {/*
          投稿欄は**記事だけ**に置く（利用者の指示）。道具の画面や
          方位・暦の頁には出さない。

          幅は本文と同じ器の中に入れる。ここだけ別の数字にすると、
          すぐ上の本文と左右の位置がずれる（CLAUDE.md 3 節）。

          鍵は blogTopic で作る。文字列を組み立てて渡すと表記ゆれで
          別の記事の投稿になる。
        */}
        <div className="mt-10">
          <DirectionComments
            topicKey={blogTopic(post.slug)}
            heading="この記事についての投稿"
            prompt="記事の内容について、自分の場合はどうだったかを書いてください。実際に動いたあとどうだったかまで書けると、同じことで迷っている人の判断材料になります。"
          />
        </div>
      </main>
    </div>
  );
}
