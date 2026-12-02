import Link from "next/link";
import { SITE_AUTHOR } from "@/lib/siteAuthor";

/** 記事の運営者表示。構造化データの Person と同じ名前で /about へつなぐ。 */
export function OperatorByline({ className = "" }: { className?: string }) {
  return (
    <span className={className}>
      運営者：
      <Link
        href="/about"
        rel="author"
        className="font-semibold underline underline-offset-2 hover:text-accent"
      >
        {SITE_AUTHOR.name}
      </Link>
    </span>
  );
}
