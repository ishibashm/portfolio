import type { Metadata } from "next";
import Link from "next/link";
import { pageOpenGraph } from "@/lib/siteUrl";
import {
  REKISHI_INTRO,
  REKISHI_KIND_LABEL,
  REKISHI_NATURE_LABEL,
  REKISHI_OUTRO,
  groupRekishiItems,
  parseRekishiFilter,
  parseRekishiOrder,
  type RekishiFilter,
  type RekishiNature,
  type RekishiOrder,
} from "@/lib/timing/rekishi";
import { FactLabelBadge } from "@/components/timing/FactLabelBadge";

const PAGE_TITLE = "意思決定の歴史観点（参考ライブラリ）";
const PAGE_DESCRIPTION =
  "古代の占卜や暦から、共同体の手続き、近代の確率・統計まで、人が決断に使ってきた19の手がかりを出典つきで並べた参考ライブラリです。優劣や判定は設けず、時代順や種類別に読み比べられます。";

export const metadata: Metadata = {
  title: PAGE_TITLE,
  description: PAGE_DESCRIPTION,
  alternates: { canonical: "/rekishi" },
  openGraph: pageOpenGraph("/rekishi", PAGE_TITLE, PAGE_DESCRIPTION),
};

function firstParam(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function buildRekishiHref(order: RekishiOrder, filter: RekishiFilter): string {
  const params = new URLSearchParams();
  if (order !== "era") params.set("order", order);
  if (filter !== "all") params.set("nature", filter);
  const qs = params.toString();
  return qs ? `/rekishi?${qs}` : "/rekishi";
}

const ORDER_OPTIONS: readonly { value: RekishiOrder; label: string }[] = [
  { value: "era", label: "時代順" },
  { value: "kind", label: "種類別" },
];

const FILTER_OPTIONS: readonly { value: RekishiFilter; label: string }[] = [
  { value: "all", label: "すべて" },
  ...(Object.keys(REKISHI_NATURE_LABEL) as RekishiNature[]).map((key) => ({
    value: key,
    label: REKISHI_NATURE_LABEL[key],
  })),
];

export default async function RekishiPage({
  searchParams,
}: {
  searchParams: Promise<{
    order?: string | string[];
    nature?: string | string[];
  }>;
}) {
  const sp = await searchParams;
  const order = parseRekishiOrder(firstParam(sp.order));
  const filter = parseRekishiFilter(firstParam(sp.nature));
  const groups = groupRekishiItems(order, filter);

  return (
    <main className="min-h-screen bg-background text-ink">
      <article className="mx-auto max-w-[1700px] px-5 py-12 space-y-10">
        <nav aria-label="パンくず" className="text-sm text-ink-muted">
          <Link href="/" prefetch={false} className="hover:underline">
            ホーム
          </Link>
          <span aria-hidden="true"> / </span>
          <span aria-current="page">意思決定の歴史観点</span>
        </nav>

        <header className="space-y-4">
          <h1 className="text-2xl font-bold font-serif sm:text-3xl">
            {PAGE_TITLE}
          </h1>
          <div className="rounded-2xl border border-theme-border bg-theme-surface p-5 space-y-2">
            <span className="inline-block rounded-full bg-theme-gold-soft px-2.5 py-0.5 text-[11px] font-bold text-theme-gold">
              しるべ
            </span>
            <p className="max-w-[70ch] text-sm leading-relaxed text-ink">
              {REKISHI_INTRO}
            </p>
          </div>
        </header>

        <section
          aria-label="並び順と性質の切り替え"
          className="rounded-2xl border border-theme-border bg-theme-surface p-5 space-y-4"
        >
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold text-ink-muted mr-1">
              並び順
            </span>
            {ORDER_OPTIONS.map((opt) => {
              const active = order === opt.value;
              return (
                <Link
                  key={opt.value}
                  href={buildRekishiHref(opt.value, filter)}
                  prefetch={false}
                  aria-current={active ? "page" : undefined}
                  className={`rounded-full border px-3.5 py-1.5 text-xs font-bold ${
                    active
                      ? "border-accent bg-theme-gold-soft text-accent"
                      : "border-theme-border bg-theme-surface text-ink hover:border-accent"
                  }`}
                >
                  {opt.label}
                </Link>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold text-ink-muted mr-1">性質</span>
            {FILTER_OPTIONS.map((opt) => {
              const active = filter === opt.value;
              return (
                <Link
                  key={opt.value}
                  href={buildRekishiHref(order, opt.value)}
                  prefetch={false}
                  aria-current={active ? "page" : undefined}
                  className={`rounded-full border px-3.5 py-1.5 text-xs font-bold ${
                    active
                      ? "border-accent bg-theme-gold-soft text-accent"
                      : "border-theme-border bg-theme-surface text-ink hover:border-accent"
                  }`}
                >
                  {opt.label}
                </Link>
              );
            })}
          </div>
        </section>

        {groups.length === 0 ? (
          <p className="text-sm text-ink-muted">この条件の項目はありません。</p>
        ) : (
          <div className="space-y-10">
            {groups.map((group) => (
              <section key={group.key} className="space-y-4">
                <h2 className="border-b border-theme-border pb-2 text-xl font-bold font-serif text-ink">
                  {group.label}
                </h2>
                <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                  {group.items.map((item) => (
                    <article
                      key={item.id}
                      className="rounded-2xl border border-theme-border bg-theme-surface p-5 space-y-3"
                    >
                      <div className="flex flex-wrap gap-1.5">
                        {item.labels.map((label) => (
                          <FactLabelBadge key={label} label={label} />
                        ))}
                      </div>

                      <div className="space-y-1">
                        <h3 className="text-base font-bold font-serif text-ink">
                          {item.no}. {item.name}
                        </h3>
                        <p className="text-xs text-ink-muted">
                          {item.eraLabel} / {REKISHI_KIND_LABEL[item.kind]}
                        </p>
                      </div>

                      <dl className="space-y-2.5 text-xs leading-relaxed">
                        <div>
                          <dt className="font-bold text-ink-muted">
                            何に依拠したか
                          </dt>
                          <dd className="mt-0.5 max-w-[70ch] text-ink">
                            {item.basis}
                          </dd>
                        </div>
                        <div>
                          <dt className="font-bold text-ink-muted">
                            事実か言い伝え（参考）か
                          </dt>
                          <dd className="mt-0.5 max-w-[70ch] text-ink">
                            {item.factOrLore}
                          </dd>
                        </div>
                        <div>
                          <dt className="font-bold text-ink-muted">
                            このサイトでどう並べるか
                          </dt>
                          <dd className="mt-0.5 max-w-[70ch] text-ink">
                            {item.placement}
                          </dd>
                        </div>
                      </dl>

                      {item.links.length > 0 && (
                        <div className="border-t border-theme-border/60 pt-2.5 space-y-1">
                          <p className="text-xs font-bold text-ink-muted">
                            サイト内の関連ページ
                          </p>
                          <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
                            {item.links.map((link) => (
                              <li key={link.href}>
                                <Link
                                  href={link.href}
                                  prefetch={false}
                                  className="text-accent underline hover:opacity-80"
                                >
                                  {link.label}
                                </Link>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}

                      <div className="border-t border-theme-border/60 pt-2.5 space-y-1">
                        <p className="text-xs font-bold text-ink-muted">出典</p>
                        <ul className="space-y-1 text-xs">
                          {item.sources.map((src) => (
                            <li key={src.url}>
                              <a
                                href={src.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-accent underline hover:opacity-80"
                              >
                                {src.label}
                              </a>
                            </li>
                          ))}
                        </ul>
                      </div>
                    </article>
                  ))}
                </div>
              </section>
            ))}
          </div>
        )}

        <footer className="rounded-2xl border border-theme-border bg-theme-surface p-5 space-y-3">
          <span className="inline-block rounded-full bg-theme-gold-soft px-2.5 py-0.5 text-[11px] font-bold text-theme-gold">
            しるべ
          </span>
          <p className="max-w-[70ch] text-sm leading-relaxed text-ink">
            {REKISHI_OUTRO}
          </p>
          <p className="max-w-[70ch] text-xs leading-relaxed text-ink-muted">
            各カードの説明文は、出典をもとにこのページ用に要約したものであり、原文の転載ではありません。
          </p>
        </footer>
      </article>
    </main>
  );
}
