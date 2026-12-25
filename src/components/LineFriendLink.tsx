import { LINE_OFFICIAL_ID, LINE_OFFICIAL_URL } from "@/lib/lineOfficial";

export function LineFriendLink() {
  return (
    <a
      href={LINE_OFFICIAL_URL}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex min-h-11 max-w-full items-center gap-3 rounded-xl border border-theme-border bg-theme-surface px-4 py-2.5 text-left text-ink transition-colors hover:border-theme-gold hover:bg-theme-gold-soft/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
    >
      <span
        aria-hidden="true"
        className="grid size-9 shrink-0 place-items-center rounded-full bg-accent text-on-accent"
      >
        <svg viewBox="0 0 24 24" className="size-5" fill="none">
          <path
            d="M5.5 5.5h13v9h-6.8L8 18v-3.5H5.5z"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
        </svg>
      </span>
      <span className="min-w-0">
        <span className="block text-sm font-bold underline decoration-theme-gold underline-offset-4">
          更新のお知らせを公式LINEで受け取る
        </span>
        {/* スマホは LINE のプロフィール、PC は QR コードの画面が開く。 */}
        <span className="mt-1 block text-xs text-ink-muted">
          友だち追加は無料・{LINE_OFFICIAL_ID}
          <span className="hidden sm:inline">（PCではQRコードが開きます）</span>
        </span>
        <span className="sr-only">（新しいタブで開きます）</span>
      </span>
    </a>
  );
}
