import type { Metadata } from "next";
import Link from "next/link";
import { FormulaBlock } from "@/components/bunseki/FormulaBlock";
import { MethodologyJsonLd } from "@/components/bunseki/MethodologyJsonLd";
import {
  MethodologyToc,
  type TocItem,
} from "@/components/bunseki/MethodologyToc";
import {
  CBOE_VIX_URL,
  METHODOLOGY_BASE,
  METHODOLOGY_POLICY,
  REPRO_PENDING_NOTICE,
  UNREVIEWED_NOTICE,
  VIX_NOTICE,
} from "@/lib/bunseki/methodologyConfig";
import {
  COMMON_ACADEMIC_REFERENCES,
  COMMON_FORMULAS,
  COMMON_RULES,
  ENTRANCE_CARDS,
  ENTRANCE_DATA_SOURCES,
  GLOBAL_CHANGELOG,
} from "@/lib/bunseki/methodologyContent";
import { INDEXED_ROBOTS } from "@/lib/siteStructure";
import { pageOpenGraph, SITE_URL } from "@/lib/siteUrl";

const PAGE_TITLE = "ものさしの作り方（指標の定義と計算方法）";
const PAGE_DESCRIPTION =
  "公開データから作る分析指標（CP-ANX-W・CP-ANX-M 等）の定義式・出典・計算例・限界をブラックボックスにせず公開する技術報告（未査読）です。";

export const metadata: Metadata = {
  title: PAGE_TITLE,
  description: PAGE_DESCRIPTION,
  alternates: { canonical: METHODOLOGY_BASE },
  robots: INDEXED_ROBOTS,
  openGraph: pageOpenGraph(METHODOLOGY_BASE, PAGE_TITLE, PAGE_DESCRIPTION, {
    type: "article",
    publishedTime: "2026-11-29",
    modifiedTime: "2026-11-29",
  }),
};

const TOC_ITEMS: ReadonlyArray<TocItem> = [
  { id: "overview", label: "1. 要旨と位置づけ" },
  { id: "indicators", label: "2. 公開している指標の一覧" },
  { id: "common-rules", label: "3. 全指標に共通するルール" },
  { id: "distinction", label: "4. 暦の目安と実測値の区別" },
  { id: "sources", label: "5. データ源と利用規約" },
  { id: "changelog", label: "6. 全体の変更履歴" },
  { id: "references", label: "7. 参考文献・引用のしかた" },
  { id: "provisional", label: "8. 確認中の項目" },
];

const RELATED_LINKS = [
  { href: "/bunseki", label: "多角的な分析ダッシュボード（/bunseki）" },
  { href: "/kensho", label: "検証計画（/kensho）" },
  {
    href: "/blog/is-there-statistical-evidence-for-houi",
    label: "方位に統計的な裏づけはあるか（ブログ）",
  },
  {
    href: "/blog/why-bad-directions-feel-frightening",
    label: "なぜ凶方位が怖く感じるのか（ブログ）",
  },
  {
    href: "/blog/what-this-tool-can-and-cannot-decide",
    label: "この道具で決められること・決められないこと（ブログ）",
  },
] as const;

export default function MethodologyEntrancePage() {
  const breadcrumbs = [
    { name: "ホーム", path: "/" },
    { name: "多角的な分析", path: "/bunseki" },
    { name: METHODOLOGY_POLICY.pageName, path: METHODOLOGY_BASE },
  ];

  const entranceCitation = `Cloud Palette 運営（2026）.「${PAGE_TITLE}（v1.0）」. ${METHODOLOGY_POLICY.reportType}, ${SITE_URL}${METHODOLOGY_BASE} （参照日: 2026-11-29）.`;

  return (
    <main className="wg-page min-h-screen px-4 py-10">
      <MethodologyJsonLd
        headline={PAGE_TITLE}
        name={METHODOLOGY_POLICY.pageName}
        description={PAGE_DESCRIPTION}
        path={METHODOLOGY_BASE}
        version="1.0"
        datePublished="2026-11-29"
        dateModified="2026-11-29"
        citations={COMMON_ACADEMIC_REFERENCES.map((r) =>
          r.url ? `${r.text} ${r.url}` : r.text,
        )}
        isBasedOn={ENTRANCE_DATA_SOURCES.map((s) => s.url)}
        breadcrumbs={breadcrumbs}
      />

      <div className="mx-auto max-w-[1700px] min-w-0 space-y-6">
        <nav aria-label="パンくずリスト" className="text-xs text-ink-muted">
          <ol className="flex flex-wrap items-center gap-1.5">
            {breadcrumbs.map((b, idx) => (
              <li key={b.path} className="flex items-center gap-1.5">
                {idx > 0 ? <span aria-hidden="true">›</span> : null}
                {idx === breadcrumbs.length - 1 ? (
                  <span className="font-medium text-slate-900 dark:text-slate-100">
                    {b.name}
                  </span>
                ) : (
                  <Link
                    href={b.path}
                    className="hover:text-accent hover:underline"
                  >
                    {b.name}
                  </Link>
                )}
              </li>
            ))}
          </ol>
        </nav>

        <header className="wg-card space-y-4 p-6">
          <div className="flex flex-wrap items-center gap-2">
            <span className="wg-chip">版 v1.0</span>
            <span className="wg-chip">公開 2026-11-29</span>
            <span className="wg-chip">{METHODOLOGY_POLICY.reportType}</span>
          </div>

          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
            {PAGE_TITLE}
          </h1>

          <div className="space-y-2 rounded-xl border border-accent/40 bg-theme-accent-soft p-4 text-sm leading-relaxed">
            <p>{UNREVIEWED_NOTICE}</p>
            <p>
              {VIX_NOTICE}{" "}
              <a
                href={CBOE_VIX_URL}
                rel="noopener"
                className="font-medium text-accent underline"
              >
                Cboe VIX 公式ページ
              </a>
            </p>
          </div>
        </header>

        <details className="wg-card p-4 lg:hidden">
          <summary className="cursor-pointer text-sm font-semibold text-accent">
            目次を開く
          </summary>
          <div className="mt-3">
            <MethodologyToc items={TOC_ITEMS} />
          </div>
        </details>

        <div className="grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_300px]">
          <article className="min-w-0 space-y-6">
            <section
              aria-labelledby="overview"
              className="wg-card min-w-0 space-y-3 p-6"
            >
              <h2 id="overview" className="scroll-mt-6 text-xl font-bold">
                1. 要旨と位置づけ
              </h2>
              <p className="text-sm leading-relaxed text-ink-muted">
                このページ群は、公開データをどのように加工して各指標を算出しているかを数式と言葉の両方で公開し、ブラックボックスをなくすための定義書です。
              </p>
              <ul className="list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-ink-muted">
                <li>
                  計算の透明化:
                  使用する公開データ・変換・比較窓・丸め規則をすべて明示します。
                </li>
                <li>
                  限界の明示:
                  何を測っているかと同じ重みで、将来の予想や売買の判断には使えないことを明記します。
                </li>
                <li>
                  非因果の原則:
                  相関は因果ではありません。公開統計と伝統暦のあいだに因果関係や裏づけを主張しません。
                </li>
              </ul>
            </section>

            <section
              aria-labelledby="indicators"
              className="wg-card min-w-0 space-y-4 p-6"
            >
              <h2 id="indicators" className="scroll-mt-6 text-xl font-bold">
                2. 公開している指標の一覧
              </h2>
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {ENTRANCE_CARDS.map((card) => (
                  <div
                    key={card.code}
                    className="flex min-w-0 flex-col justify-between rounded-xl border border-theme-border bg-theme-subtle/40 p-5"
                  >
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="wg-chip font-mono">{card.code}</span>
                        <span className="wg-chip">{card.frequency}</span>
                        <span className="wg-chip">{card.version}</span>
                      </div>
                      <h3 className="text-base font-bold">{card.name}</h3>
                      <p className="text-sm leading-relaxed text-ink-muted">
                        {card.oneLine}
                      </p>
                    </div>
                    <div className="mt-4 pt-2">
                      {card.href ? (
                        <Link
                          href={card.href}
                          className="inline-block text-sm font-semibold text-accent hover:underline"
                        >
                          定義と計算例を見る（{card.version}）→
                        </Link>
                      ) : (
                        <span className="inline-block text-xs font-medium text-ink-muted">
                          定義ページは準備中
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </section>

            <section
              aria-labelledby="common-rules"
              className="wg-card min-w-0 space-y-4 p-6"
            >
              <h2 id="common-rules" className="scroll-mt-6 text-xl font-bold">
                3. 全指標に共通するルール
              </h2>
              <dl className="space-y-3 text-sm leading-relaxed">
                <div>
                  <dt className="font-semibold">頻度を混ぜない原則</dt>
                  <dd className="text-ink-muted">
                    {COMMON_RULES.frequencySeparation}
                  </dd>
                </div>
                <div>
                  <dt className="font-semibold">等重みの事前固定</dt>
                  <dd className="text-ink-muted">{COMMON_RULES.equalWeight}</dd>
                </div>
                <div>
                  <dt className="font-semibold">丸め・精度・保存</dt>
                  <dd className="text-ink-muted">{COMMON_RULES.rounding}</dd>
                </div>
                <div>
                  <dt className="font-semibold">欠損と遡及改訂の扱い</dt>
                  <dd className="text-ink-muted">
                    {COMMON_RULES.missingAndRevision}
                  </dd>
                </div>
                <div>
                  <dt className="font-semibold">版管理</dt>
                  <dd className="text-ink-muted">{COMMON_RULES.versioning}</dd>
                </div>
              </dl>

              {COMMON_FORMULAS.map((f) => (
                <FormulaBlock key={f.id} formula={f} />
              ))}
            </section>

            <section
              aria-labelledby="distinction"
              className="wg-card min-w-0 space-y-4 p-6"
            >
              <h2 id="distinction" className="scroll-mt-6 text-xl font-bold">
                4. 暦の目安と実測値の区別
              </h2>
              <p className="text-sm leading-relaxed text-ink-muted">
                ここで定義している指標（CP-ANX-W・CP-ANX-M
                等）はすべて「公開データの実測」から算出しており、占い・伝統暦の要素は入力に一切含まれていません。相関は因果ではありません。
              </p>
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div className="rounded-xl border-2 border-dashed border-theme-gold bg-theme-gold-soft p-5">
                  <p className="text-xs font-bold text-theme-gold">
                    暦の目安（伝統暦・占い）
                  </p>
                  <p className="mt-2 text-sm leading-relaxed text-ink-muted">
                    九星気学・六曜・選日など、伝統的な暦の区分に基づく目安です。実測の統計指標とは枠を分け、入力に混ぜません。
                  </p>
                </div>
                <div className="rounded-xl border border-accent bg-theme-accent-soft p-5">
                  <p className="text-xs font-bold text-accent">
                    公開データの実測
                  </p>
                  <p className="mt-2 text-sm leading-relaxed text-ink-muted">
                    米 CFTC
                    建玉明細や内閣府の公的統計など、規約上利用できる公開データのみを一定の式で集計した実測値です。
                  </p>
                </div>
              </div>
            </section>

            <section
              aria-labelledby="sources"
              className="wg-card min-w-0 space-y-4 p-6"
            >
              <h2 id="sources" className="scroll-mt-6 text-xl font-bold">
                5. データ源と利用規約
              </h2>
              <p className="text-sm leading-relaxed text-ink-muted">
                第 1 段で詳細を公開している CP-ANX-W・CP-ANX-M
                が使用する一次データ源の一覧です。無償で保存・加工・表示できる公開データのみを採用しています。
              </p>
              <div className="max-w-full overflow-x-auto">
                <table className="w-full min-w-[640px] border-collapse text-left text-sm">
                  <caption className="mb-2 text-left text-xs font-semibold text-ink-muted">
                    CP-ANX-W・CP-ANX-M の一次データ源一覧
                  </caption>
                  <thead>
                    <tr className="border-b border-theme-border bg-theme-subtle">
                      <th scope="col" className="px-3 py-2 font-semibold">
                        出典名
                      </th>
                      <th scope="col" className="px-3 py-2 font-semibold">
                        URL
                      </th>
                      <th scope="col" className="px-3 py-2 font-semibold">
                        規約
                      </th>
                      <th scope="col" className="px-3 py-2 font-semibold">
                        頻度
                      </th>
                      <th scope="col" className="px-3 py-2 font-semibold">
                        公表の目安
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {ENTRANCE_DATA_SOURCES.map((row) => (
                      <tr
                        key={row.url}
                        className="border-b border-theme-border/60 align-top"
                      >
                        <th scope="row" className="px-3 py-2 font-medium">
                          {row.name}
                        </th>
                        <td className="px-3 py-2 text-xs">
                          <a
                            href={row.url}
                            rel="noopener"
                            className="break-all text-accent underline"
                          >
                            {row.url}
                          </a>
                        </td>
                        <td className="px-3 py-2 text-xs text-ink-muted">
                          {row.license}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2 text-xs text-ink-muted">
                          {row.frequency}
                        </td>
                        <td className="px-3 py-2 text-xs text-ink-muted">
                          {row.releaseSchedule}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            <section
              aria-labelledby="changelog"
              className="wg-card min-w-0 space-y-4 p-6"
            >
              <h2 id="changelog" className="scroll-mt-6 text-xl font-bold">
                6. 全体の変更履歴
              </h2>
              <div className="max-w-full overflow-x-auto">
                <table className="w-full min-w-[680px] border-collapse text-left text-xs sm:text-sm">
                  <caption className="mb-1.5 text-left text-xs font-semibold text-ink-muted">
                    方法論ページの全体変更履歴
                  </caption>
                  <thead>
                    <tr className="border-b border-theme-border bg-theme-subtle">
                      <th scope="col" className="px-3 py-2 font-semibold">
                        版
                      </th>
                      <th scope="col" className="px-3 py-2 font-semibold">
                        適用開始日
                      </th>
                      <th scope="col" className="px-3 py-2 font-semibold">
                        区分
                      </th>
                      <th scope="col" className="px-3 py-2 font-semibold">
                        変更内容
                      </th>
                      <th scope="col" className="px-3 py-2 font-semibold">
                        変更理由
                      </th>
                      <th scope="col" className="px-3 py-2 font-semibold">
                        旧版との差の目安
                      </th>
                      <th scope="col" className="px-3 py-2 font-semibold">
                        固定 URL
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {GLOBAL_CHANGELOG.map((row) => (
                      <tr
                        key={`${row.version}-${row.effectiveDate}`}
                        className="border-b border-theme-border/60 align-top"
                      >
                        <th
                          scope="row"
                          className="whitespace-nowrap px-3 py-2 font-mono"
                        >
                          {row.version}
                        </th>
                        <td className="whitespace-nowrap px-3 py-2 text-ink-muted">
                          {row.effectiveDate}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2 text-ink-muted">
                          {row.category}
                        </td>
                        <td className="px-3 py-2 text-ink-muted">
                          {row.summary}
                        </td>
                        <td className="px-3 py-2 text-ink-muted">
                          {row.reason}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2 text-ink-muted">
                          {row.diffFromPrevious}
                        </td>
                        <td className="px-3 py-2 font-mono text-xs">
                          <Link
                            href={row.permalink}
                            className="text-accent underline"
                          >
                            {row.permalink}
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            <section
              aria-labelledby="references"
              className="wg-card min-w-0 space-y-4 p-6"
            >
              <h2 id="references" className="scroll-mt-6 text-xl font-bold">
                7. 参考文献・引用のしかた
              </h2>
              <ul className="list-disc space-y-1.5 pl-5 text-sm text-ink-muted">
                {COMMON_ACADEMIC_REFERENCES.map((ref) => (
                  <li key={ref.text}>
                    {ref.text}{" "}
                    {ref.url ? (
                      <a
                        href={ref.url}
                        rel="noopener"
                        className="break-all text-accent underline"
                      >
                        {ref.url}
                      </a>
                    ) : null}
                  </li>
                ))}
              </ul>

              <div className="space-y-2">
                <h3 className="text-sm font-semibold">引用例</h3>
                <pre className="max-w-full overflow-x-auto whitespace-pre-wrap rounded-lg border border-theme-border bg-theme-subtle p-3 font-mono text-xs leading-relaxed">
                  <code>{entranceCitation}</code>
                </pre>
              </div>

              <div className="rounded-xl border border-theme-border bg-theme-subtle/70 p-4 text-sm text-ink-muted">
                <p className="font-semibold text-slate-900 dark:text-slate-100">
                  再現用ファイルについて
                </p>
                <p className="mt-1">{REPRO_PENDING_NOTICE}</p>
              </div>
            </section>

            <section
              aria-labelledby="provisional"
              className="wg-card min-w-0 space-y-3 p-6"
            >
              <h2 id="provisional" className="scroll-mt-6 text-lg font-bold">
                8. 確認中の項目
              </h2>
              <p className="text-xs leading-relaxed text-ink-muted">
                以下の運用方針は仮置きであり、確定次第更新します。
              </p>
              <ul className="list-disc space-y-1 pl-5 text-xs text-ink-muted">
                {METHODOLOGY_POLICY.provisional.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </section>

            <section
              aria-labelledby="related"
              className="wg-card min-w-0 space-y-3 p-6 lg:hidden"
            >
              <h2 id="related" className="scroll-mt-6 text-lg font-bold">
                関連ページ
              </h2>
              <ul className="space-y-1.5 text-sm">
                {RELATED_LINKS.map((link) => (
                  <li key={link.href}>
                    <Link
                      href={link.href}
                      className="text-accent hover:underline"
                    >
                      {link.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          </article>

          <aside className="hidden min-w-0 lg:block">
            <div className="sticky top-8 space-y-4">
              <div className="wg-card p-5">
                <MethodologyToc items={TOC_ITEMS} />
              </div>

              <div className="wg-card space-y-2 p-5 text-sm">
                <p className="text-xs font-semibold text-ink-muted">
                  関連ページ
                </p>
                <ul className="space-y-1.5">
                  {RELATED_LINKS.map((link) => (
                    <li key={link.href}>
                      <Link
                        href={link.href}
                        className="text-accent hover:underline"
                      >
                        {link.label}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </aside>
        </div>
      </div>
    </main>
  );
}
