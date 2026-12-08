import Link from "next/link";
import type { ReactNode } from "react";

export interface InfoTileRow {
  label: string;
  value: string;
}

export interface InfoTileSource {
  text: string;
  url: string;
}

export interface InfoTileLink {
  text: string;
  href: string;
}

export interface InfoTileProps {
  label: string;
  chips?: string[];
  headline: string;
  headlineTone?: "neutral" | "up" | "down" | "flat";
  sub?: string;
  rows?: InfoTileRow[];
  body?: string;
  baseDate?: string;
  source?: InfoTileSource;
  sources?: InfoTileSource[];
  links?: InfoTileLink[];
  note?: string;
  failed?: boolean;
  extra?: ReactNode;
  footerExtra?: ReactNode;
}

const HEADLINE_TONE_CLASS: Record<
  NonNullable<InfoTileProps["headlineTone"]>,
  string
> = {
  neutral: "text-ink",
  up: "text-accent",
  down: "text-theme-gold",
  flat: "text-ink-muted",
};

export function InfoTile({
  label,
  chips,
  headline,
  headlineTone = "neutral",
  sub,
  rows,
  body,
  baseDate,
  source,
  sources,
  links,
  note,
  failed = false,
  extra,
  footerExtra,
}: InfoTileProps) {
  const allSources: InfoTileSource[] = [
    ...(source ? [source] : []),
    ...(sources ?? []),
  ];

  const header = (
    <div className="space-y-2">
      {chips && chips.length > 0 ? (
        <div className="flex flex-wrap items-center gap-1.5">
          {chips.map((chip) => (
            <span key={chip} className="wg-chip">
              {chip}
            </span>
          ))}
        </div>
      ) : null}
      <h3 className="text-base font-bold leading-snug">{label}</h3>
    </div>
  );

  const hasFooter =
    Boolean(baseDate) ||
    allSources.length > 0 ||
    (links && links.length > 0) ||
    Boolean(note) ||
    Boolean(footerExtra);

  const footer = hasFooter ? (
    <footer className="space-y-2 border-t border-theme-border/60 pt-3 text-xs text-ink-muted">
      {baseDate ? (
        <p className="font-mono tabular-nums">基準日: {baseDate}</p>
      ) : null}
      {links && links.length > 0 ? (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          {links.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className="font-medium text-accent hover:underline"
            >
              {link.text} →
            </Link>
          ))}
        </div>
      ) : null}
      {allSources.length > 0 ? (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          {allSources.map((src) => (
            <a
              key={`${src.url}-${src.text}`}
              href={src.url}
              rel="noopener"
              className="font-medium text-accent hover:underline"
            >
              {src.text}
            </a>
          ))}
        </div>
      ) : null}
      {note ? <p className="leading-relaxed">{note}</p> : null}
      {footerExtra}
    </footer>
  ) : null;

  if (failed) {
    return (
      <article className="wg-card flex min-w-0 flex-col justify-between gap-4 p-5">
        <div className="space-y-3">
          {header}
          <p className="rounded-lg border border-theme-border bg-theme-subtle p-4 text-sm text-ink-muted">
            取得できませんでした
          </p>
          <p className="text-xs text-ink-muted">基準日なし</p>
        </div>
        {footer}
      </article>
    );
  }

  return (
    <article className="wg-card flex min-w-0 flex-col justify-between gap-4 p-5">
      <div className="min-w-0 space-y-3">
        {header}

        <div className="space-y-1">
          <p
            className={`text-xl font-bold tracking-tight sm:text-2xl ${HEADLINE_TONE_CLASS[headlineTone]}`}
          >
            {headline}
          </p>
          {sub ? <p className="text-xs text-ink-muted">{sub}</p> : null}
        </div>

        {extra}

        {rows && rows.length > 0 ? (
          <dl className="grid grid-cols-1 gap-2 rounded-lg border border-theme-border bg-theme-subtle/60 p-3 text-xs sm:grid-cols-2">
            {rows.map((row) => (
              <div key={row.label} className="min-w-0">
                <dt className="text-ink-muted">{row.label}</dt>
                <dd className="mt-0.5 font-semibold">{row.value}</dd>
              </div>
            ))}
          </dl>
        ) : null}

        {body ? (
          <p className="text-xs leading-relaxed text-ink-muted">{body}</p>
        ) : null}
      </div>

      {footer}
    </article>
  );
}
