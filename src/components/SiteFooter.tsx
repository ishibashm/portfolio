import Link from "next/link";
import { JapanYear } from "@/components/JapanToday";
import { LineFriendLink } from "@/components/LineFriendLink";
import { YouTubeChannelLinks } from "@/components/YouTubeChannelLinks";
import { currentYearInJapan } from "@/lib/kigakuContent";
import { SITE_NAME, SITE_TAGLINE } from "@/lib/siteStructure";

/**
 * 全ページ共通のフッター。
 *
 * 以前はトップにだけ「このサイトについて」「プライバシーポリシー」
 * 「お問い合わせ」「利用規約」が並び、ほかの頁の共通フッターには
 * LINE と YouTube しか無かった。AdSense の審査と再審査では、広告を
 * 出すどの頁からもプライバシーポリシーと運営者情報へ辿れることが
 * 求められる。導線はここに 1 か所だけ置く。
 *
 * 鑑定士・オーナーの入口も、記事側の導線が無い（鑑定士は掲載 0 件の
 * あいだ PractitionerStrip が何も描かない）ため、ここに置かないと
 * 辿り着けない。
 *
 * 先読みはしない。下まで送るだけで全頁から 9 件の要求が飛び、ログイン中は
 * 1 件ごとに認証の確認が走る。移動は押した時に読む。
 */
export const SITE_FOOTER_LINKS = [
  /* 記事一覧と吉方位の入口。どの頁からも辿れるようにフッターに置く。 */
  { href: "/blog", label: "記事一覧" },
  { href: "/houi", label: "引越しの吉方位" },
  { href: "/guide", label: "使い方ガイド" },
  { href: "/about", label: "このサイトについて" },
  { href: "/editorial", label: "編集方針" },
  { href: "/contact", label: "お問い合わせ" },
  { href: "/privacy", label: "プライバシーポリシー" },
  { href: "/terms", label: "利用規約" },
] as const;

export function SiteFooter() {
  return (
    <footer className="border-t border-theme-border/80 dark:border-theme-border px-4 py-6 text-sm">
      <p className="text-center text-xs font-semibold text-slate-600 dark:text-ink-muted">
        © <JapanYear renderedYear={currentYearInJapan()} /> {SITE_NAME}.{" "}
        {SITE_TAGLINE}ためのサービスです。
      </p>
      <nav
        aria-label="サイト情報"
        className="mx-auto mt-4 flex max-w-[1700px] flex-wrap items-center justify-center gap-x-4 gap-y-2 text-xs text-ink-muted"
      >
        {SITE_FOOTER_LINKS.map((item) => (
          <Link
            key={item.href}
            href={item.href}
            prefetch={false}
            className="hover:text-accent transition-colors"
          >
            {item.label}
          </Link>
        ))}
        <Link
          href="/llms.txt"
          prefetch={false}
          target="_blank"
          className="hover:text-accent transition-colors font-mono text-[11px]"
        >
          AI Agent Spec (/llms.txt)
        </Link>
      </nav>
      <div className="mt-4 text-center">
        <LineFriendLink />
      </div>
      <nav
        aria-label="YouTube チャンネル"
        className="mx-auto mt-4 flex max-w-[1700px] flex-wrap items-center justify-center gap-x-4 gap-y-2 text-xs text-slate-600 dark:text-ink-muted"
      >
        <span className="font-bold text-ink-muted">YouTube</span>
        <YouTubeChannelLinks className="flex flex-wrap gap-x-4 gap-y-2" />
      </nav>
    </footer>
  );
}
