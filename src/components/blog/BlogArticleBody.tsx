import { BlogVideo, type BlogVideoProps } from "./BlogVideo";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import type { Components } from "react-markdown";
import type { ReactNode } from "react";
import { headingId } from "@/lib/blogToc";
import { blogInlineWebp } from "@/lib/blogImage";

/**
 * React の子から文字だけを集める。h2 のアンカー id の元。
 *
 * 見出しに強調（**）が入ると children は要素の配列になるので、
 * 文字列連結では拾えない。id の作り方そのものは lib/blogToc の
 * headingId に寄せてあり、目次側と必ず同じ値になる。
 */
function textOf(node: ReactNode): string {
  if (typeof node === "string" || typeof node === "number") {
    return String(node);
  }
  if (Array.isArray(node)) return node.map(textOf).join("");
  if (node && typeof node === "object" && "props" in node) {
    return textOf((node as { props: { children?: ReactNode } }).props.children);
  }
  return "";
}

/**
 * 本文の幅。**上限を掛けない**（カラムいっぱいに広げる）。
 *
 * 経緯が 2 段ある。最初は段落だけに max-w-[70ch] が付いていて、表と
 * 罫線が倍近くまで伸び、同じ記事の中に列が 2 本あるように見えた。
 * そこで全要素を 70ch に揃えたが、今度はカラムの右半分が丸ごと余白に
 * なり、運営者の判断で「本文を広げる」に決まった（#250〜#252 で全画面を
 * 幅いっぱいに揃えた方針とも揃う）。
 *
 * ここを 1 か所にしてあるのは、要素ごとに書くと必ず付け忘れて
 * 「表だけ幅が違う」に戻るため。変えるときはこの定数だけを変える。
 */
const MEASURE = "max-w-none";

const components: Components = {
  h2: ({ children, ...props }) => (
    <h2
      id={headingId(textOf(children))}
      className={`mt-12 ${MEASURE} scroll-mt-6 border-b border-theme-border dark:border-theme-border pb-2 font-serif text-2xl font-bold text-ink dark:text-ink`}
      {...props}
    >
      {children}
    </h2>
  ),
  h3: ({ children, ...props }) => (
    <h3
      className={`mt-8 ${MEASURE} font-serif text-lg font-bold text-ink dark:text-ink`}
      {...props}
    >
      {children}
    </h3>
  ),
  ul: ({ children, ...props }) => (
    <ul
      className={`mt-4 ${MEASURE} list-disc space-y-2 pl-6 text-[15px] leading-7 text-ink dark:text-ink`}
      {...props}
    >
      {children}
    </ul>
  ),
  ol: ({ children, ...props }) => (
    <ol
      className={`mt-4 ${MEASURE} list-decimal space-y-2 pl-6 text-[15px] leading-7 text-ink dark:text-ink`}
      {...props}
    >
      {children}
    </ol>
  ),
  strong: ({ children, ...props }) => (
    <strong className="font-bold text-slate-950 dark:text-ink" {...props}>
      {children}
    </strong>
  ),
  a: ({ children, href, ...props }) => {
    const external = href?.startsWith("http");
    return (
      <a
        href={href}
        className="font-semibold text-accent underline decoration-accent underline-offset-4 hover:text-accent"
        {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
        {...props}
      >
        {children}
      </a>
    );
  },
  blockquote: ({ children, ...props }) => (
    <blockquote
      className={`mt-6 ${MEASURE} rounded-r-2xl border-l-4 border-accent bg-theme-accent-soft px-5 py-1 text-ink`}
      {...props}
    >
      {children}
    </blockquote>
  ),
  // 読み幅に収まらない表は、器を広げずに中で横スクロールさせる。
  // 表のためだけに読み幅を広げると、本文の行長がその表に引きずられる。
  table: ({ children, ...props }) => (
    <div
      className={`mt-6 ${MEASURE} max-w-full overflow-x-auto overscroll-x-contain rounded-2xl border border-theme-border dark:border-theme-border bg-theme-surface dark:bg-theme-surface [-webkit-overflow-scrolling:touch] [overflow-wrap:normal]`}
    >
      <table className="min-w-full border-collapse text-sm" {...props}>
        {children}
      </table>
    </div>
  ),
  thead: ({ children, ...props }) => (
    <thead className="bg-stone-100/80 dark:bg-theme-subtle" {...props}>
      {children}
    </thead>
  ),
  tr: ({ children, ...props }) => (
    <tr
      className="border-b border-theme-border dark:border-theme-border last:border-0"
      {...props}
    >
      {children}
    </tr>
  ),
  th: ({ children, ...props }) => (
    <th
      className="min-w-[5em] px-3 py-3 text-left text-xs font-bold text-ink dark:text-ink sm:px-4"
      {...props}
    >
      {children}
    </th>
  ),
  td: ({ children, ...props }) => (
    <td
      className="px-4 py-3 align-top leading-6 text-ink dark:text-ink"
      {...props}
    >
      {children}
    </td>
  ),
  // 長いファイル名や英数字の続く `code` は、本文の中では折り返す（折り返さないと
  // スマホでページ全体が横に広がり、画面ごと縮んで見える）。
  code: ({ children, ...props }) => (
    <code
      className="rounded bg-stone-200/70 dark:bg-theme-subtle px-1.5 py-0.5 font-mono text-[0.9em] text-ink"
      {...props}
    >
      {children}
    </code>
  ),
  // コードの塊は折り返さず、塊の中だけで横スクロールさせる。
  pre: ({ children, ...props }) => (
    <pre
      className={`mt-6 ${MEASURE} max-w-full overflow-x-auto rounded-2xl border border-theme-border dark:border-theme-border bg-theme-subtle p-4 text-[13px] leading-6 text-ink [-webkit-overflow-scrolling:touch] [overflow-wrap:normal] [&_code]:bg-transparent [&_code]:p-0`}
      {...props}
    >
      {children}
    </pre>
  ),
  hr: ({ ...props }) => (
    <hr
      className={`my-10 ${MEASURE} border-theme-border dark:border-theme-border`}
      {...props}
    />
  ),
  /*
    React 19 は、サーバーで描いた `<img>` のうち loading="lazy" でも
    fetchPriority="low" でもなく、`<picture>` の外にあるものに
    `<link rel="preload" as="image">` を足す。

    スライドは本文の途中にある。先に読むと、先頭の図（WebP）と帯域を
    取り合う。priority は付けない。lazy にすると先読みも止まる。
  */
  img: ({ node, alt, src, ...props }) => {
    // node は DOM に載せない。載せると属性が [object Object] になる。
    // next/image の priority は先読みを足すので、スライドには使わない。
    void node;
    const webp = typeof src === "string" ? blogInlineWebp(src) : null;
    const image = (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        {...props}
        src={src}
        alt={alt ?? ""}
        loading="lazy"
        width={webp ? 1800 : props.width}
        height={webp ? 945 : props.height}
        className="h-auto max-w-full"
      />
    );
    if (!webp) return image;
    return (
      <picture>
        <source
          type="image/webp"
          srcSet={`${webp.small} 900w, ${webp.full} 1800w`}
          sizes="(max-width: 900px) 100vw, 1800px"
        />
        {image}
      </picture>
    );
  },
};

export function BlogArticleBody({
  body,
  video,
  insertBeforeHeading,
}: {
  body: string;
  video?: BlogVideoProps;
  /** 指定した h2 の直前（直前の節の終わり）に差し込む。 */
  insertBeforeHeading?: { heading: string; content: ReactNode };
}) {
  const articleComponents: Components = {
    ...components,
    h2: ({ children, ...props }) => {
      const heading = textOf(children);
      const inject =
        insertBeforeHeading &&
        headingId(heading) === headingId(insertBeforeHeading.heading)
          ? insertBeforeHeading.content
          : null;
      return (
        <>
          {inject}
          <h2
            id={headingId(heading)}
            className={`mt-12 ${MEASURE} scroll-mt-6 border-b border-theme-border dark:border-theme-border pb-2 font-serif text-2xl font-bold text-ink dark:text-ink`}
            {...props}
          >
            {children}
          </h2>
        </>
      );
    },
    p: ({ node, children, ...props }) => {
      // Only a literal standalone paragraph is a directive; code/HTML are never executed.
      if (
        node?.children.length === 1 &&
        node.children[0].type === "text" &&
        node.children[0].value === "::youtube"
      ) {
        return video ? <BlogVideo {...video} /> : null;
      }
      return (
        <p
          className={`mt-4 ${MEASURE} text-[15px] leading-8 text-ink`}
          {...props}
        >
          {children}
        </p>
      );
    },
  };
  /*
    本文の器。スマホで本文がはみ出してページ全体が横に広がらないよう、
    - min-w-0: 親が flex / grid でも、長い語に引っ張られて列が広がらない
    - overflow-wrap:anywhere: 長い URL・英数字・`code` は、入りきらないときだけ途中で折り返す
      （表とコードの塊は、それぞれの器の中で横スクロールさせるので normal に戻す）
  */
  return (
    <div className="min-w-0 max-w-full [overflow-wrap:anywhere]">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        skipHtml
        components={articleComponents}
      >
        {body}
      </ReactMarkdown>
    </div>
  );
}
