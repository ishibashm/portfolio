import Link from "next/link";
import { FACT_FRAME_CLASS } from "@/lib/timing/factLabels";
import {
  DISASTER_INTERNAL_LINK,
  DISASTER_LINKS,
  DISASTER_PANEL_INTRO,
  SOCIAL_LINK_ROWS,
  SOCIAL_PANEL_INTRO,
  CPI_RULE_NOTE,
  socialDatedRowsAround,
  type SocialDatedRow,
} from "@/lib/timing/socialCalendar";
import { FactLabelBadge } from "@/components/timing/FactLabelBadge";

export function formatSocialDate(date: string): string {
  const month = Number(date.slice(5, 7));
  if (date.length >= 10) {
    const day = Number(date.slice(8, 10));
    return `${month}月${day}日`;
  }
  return `${month}月（公表月）`;
}

export function SocialDatedListItem({
  row,
  isSelectedMonth = false,
}: {
  row: SocialDatedRow;
  isSelectedMonth?: boolean;
}) {
  return (
    <li
      className={`space-y-1 border-b border-theme-border/60 pb-2.5 last:border-b-0 last:pb-0 ${
        isSelectedMonth ? "border-l-4 border-theme-gold pl-3" : ""
      }`}
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-bold text-ink">
          {formatSocialDate(row.date)}
        </span>
        {isSelectedMonth && (
          <span className="rounded-full bg-theme-gold-soft px-2 py-0.5 text-[10px] font-bold text-theme-gold">
            選んだ月
          </span>
        )}
        <span className="text-sm font-bold text-ink">{row.title}</span>
      </div>
      <p className="text-xs leading-relaxed text-ink-muted">{row.detail}</p>
      <p className="text-xs">
        {row.caveat && (
          <span className="mr-2 text-ink-muted">※{row.caveat}</span>
        )}
        <a
          href={row.source.url}
          target="_blank"
          rel="noopener noreferrer"
          className="text-accent underline hover:opacity-80"
        >
          {row.source.label}
        </a>
      </p>
    </li>
  );
}

/** 目安日の注記。一覧の下に1回だけ置く。 */
export function CpiRuleNote() {
  return (
    <p className="max-w-[70ch] text-xs leading-relaxed text-ink-muted">
      ※{CPI_RULE_NOTE}
    </p>
  );
}

export function SocialLinkRowsBlock() {
  return (
    <div className="space-y-3 border-t border-theme-border/60 pt-3">
      <h4 className="text-xs font-bold text-ink">公式ページで確かめるもの</h4>
      <ul className="space-y-3">
        {SOCIAL_LINK_ROWS.map((row) => (
          <li key={row.id} className="space-y-1">
            <p className="text-sm font-bold text-ink">{row.title}</p>
            <p className="max-w-[70ch] text-xs leading-relaxed text-ink-muted">
              {row.note}
            </p>
            {row.quote && (
              <blockquote className="max-w-[70ch] border-l-2 border-theme-border pl-3 text-xs leading-relaxed text-ink-muted">
                {row.quote}
              </blockquote>
            )}
            <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
              {row.links.map((link) => (
                <li key={link.url}>
                  <a
                    href={link.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-accent underline hover:opacity-80"
                  >
                    {link.label}
                  </a>
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function DisasterPrimaryInfoCard() {
  return (
    <div className={`rounded-xl p-4 space-y-3 ${FACT_FRAME_CLASS.official}`}>
      <h4 className="text-sm font-bold text-ink">災害の備えの一次情報</h4>
      <p className="max-w-[70ch] text-xs leading-relaxed text-ink">
        {DISASTER_PANEL_INTRO}
      </p>
      <p className="text-xs">
        <Link
          href={DISASTER_INTERNAL_LINK.href}
          prefetch={false}
          className="font-bold text-accent underline hover:opacity-80"
        >
          {DISASTER_INTERNAL_LINK.label}
        </Link>
      </p>
      <ul className="space-y-2 text-xs">
        {DISASTER_LINKS.map((link) => (
          <li key={link.url} className="space-y-0.5">
            <a
              href={link.url}
              target="_blank"
              rel="noopener noreferrer"
              className="font-bold text-accent underline hover:opacity-80"
            >
              {link.label}
            </a>
            <p className="max-w-[70ch] text-ink-muted">{link.note}</p>
          </li>
        ))}
      </ul>
      <p className="text-xs text-ink-muted">
        データの取得や再掲はしていません。
      </p>
    </div>
  );
}

export function SocialCalendarPanel({
  year,
  month,
  headingLevel = 2,
}: {
  year: number;
  month: number;
  headingLevel?: 2 | 3;
}) {
  const Heading = headingLevel === 2 ? "h2" : "h3";
  const rows = socialDatedRowsAround(year, month);
  const selectedPrefix = `${year}-${String(month).padStart(2, "0")}`;

  return (
    <section className="rounded-2xl border border-theme-border bg-theme-surface p-5 space-y-4">
      <header className="space-y-1.5">
        <Heading className="text-lg font-bold font-serif text-ink">
          社会・住宅の公表カレンダーと記録
        </Heading>
        <p className="max-w-[70ch] text-xs leading-relaxed text-ink">
          {SOCIAL_PANEL_INTRO}
        </p>
      </header>

      <div className={`rounded-xl p-4 space-y-3 ${FACT_FRAME_CLASS.official}`}>
        <FactLabelBadge label="official" />
        <ul className="space-y-2.5">
          {rows.map((row) => (
            <SocialDatedListItem
              key={row.id}
              row={row}
              isSelectedMonth={row.date.startsWith(selectedPrefix)}
            />
          ))}
        </ul>
        <CpiRuleNote />
        <SocialLinkRowsBlock />
      </div>

      <DisasterPrimaryInfoCard />

      <p className="text-xs text-ink-muted">
        測った値（消費者物価指数・人口移動などの月次の記録）は、次の段階で追加する予定です。
      </p>
    </section>
  );
}
