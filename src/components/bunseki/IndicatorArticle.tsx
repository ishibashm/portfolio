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
import type { IndicatorDoc } from "@/lib/bunseki/methodologyTypes";
import { SITE_URL } from "@/lib/siteUrl";

const CHAPTERS: ReadonlyArray<TocItem> = [
  { id: "abstract", label: "1. 要旨" },
  { id: "background", label: "2. 背景と目的" },
  { id: "data", label: "3. 使用するデータ" },
  { id: "method", label: "4. 計算の方法" },
  { id: "example", label: "5. 計算例" },
  { id: "reading", label: "6. 数値の読み方" },
  { id: "limits", label: "7. 限界（意味しないこと）" },
  { id: "changelog", label: "8. 変更履歴" },
  { id: "references", label: "9. 参考文献" },
  { id: "citation", label: "10. 引用と再現" },
];

export function IndicatorArticle({
  doc,
  version,
  isVersionedUrl,
}: {
  doc: IndicatorDoc;
  version: string;
  isVersionedUrl: boolean;
}) {
  const versionEntry =
    doc.versions.find((v) => `v${v.version}` === version) ?? doc.versions[0];
  const publishedOn = versionEntry.publishedOn;
  const isSuperseded = version !== doc.latestVersion;
  const latestPath = `${METHODOLOGY_BASE}/${doc.id}`;
  const versionedPath = `${METHODOLOGY_BASE}/${doc.id}/${version}`;
  const currentPath = isVersionedUrl ? versionedPath : latestPath;
  const versionedUrl = `${SITE_URL}${versionedPath}`;

  const bibtexKey = `cloudpalette_${doc.id.replace(/-/g, "_")}_${version.replace(/\./g, "_")}`;
  const [pubYear, pubMonth] = publishedOn.split("-");

  const japaneseCitation = `Cloud Palette 運営（${pubYear}）.「${doc.name}（${doc.code}）定義と計算方法（${version}）」. ${METHODOLOGY_POLICY.reportType}, ${versionedUrl} （参照日: ${publishedOn}）.`;

  const bibtexCitation = `@techreport{${bibtexKey},
  author      = {{Cloud Palette}},
  title       = {${doc.name}（${doc.code}）定義と計算方法},
  institution = {Cloud Palette},
  type        = {${METHODOLOGY_POLICY.reportType}},
  number      = {${doc.code} ${version}},
  year        = {${pubYear}},
  month       = {${pubMonth}},
  url         = {${versionedUrl}},
  note        = {参照日: ${publishedOn}}
}`;

  const breadcrumbs = [
    { name: "ホーム", path: "/" },
    { name: "多角的な分析", path: "/bunseki" },
    { name: METHODOLOGY_POLICY.pageName, path: METHODOLOGY_BASE },
    { name: doc.code, path: latestPath },
    ...(isVersionedUrl ? [{ name: version, path: versionedPath }] : []),
  ];

  const dataSourceUrls = doc.data.map((d) => d.url);
  const citationList = [
    ...doc.references.academic.map((r) =>
      r.url ? `${r.text} ${r.url}` : r.text,
    ),
    ...doc.references.dataSources.map((r) => (r.url ? r.url : r.text)),
  ];

  return (
    <main className="wg-page min-h-screen px-4 py-10">
      <MethodologyJsonLd
        headline={`${doc.name}（${doc.code}）定義と計算方法`}
        name={`${doc.name}（${doc.code}）`}
        description={doc.abstract[0]}
        path={currentPath}
        version={versionEntry.version}
        datePublished={publishedOn}
        dateModified={publishedOn}
        citations={citationList}
        isBasedOn={dataSourceUrls}
        breadcrumbs={breadcrumbs}
        dataset={{
          alternateName: doc.code,
          identifier: `${doc.code}-${version}`,
          measurementTechnique: doc.measurementTechnique,
          variableMeasured: doc.variableMeasured,
          temporalCoverage: doc.temporalCoverage,
          citations: dataSourceUrls,
        }}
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

        {isSuperseded ? (
          <div
            role="note"
            className="rounded-xl border border-accent bg-theme-accent-soft p-4 text-sm"
          >
            このページは旧版（{version}）の固定記録です。現在の最新版（
            {doc.latestVersion}）は{" "}
            <Link
              href={latestPath}
              className="font-semibold text-accent underline"
            >
              {latestPath}
            </Link>{" "}
            をご覧ください。
          </div>
        ) : null}

        <header className="wg-card space-y-4 p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="wg-chip">版 {version}</span>
              <span className="wg-chip">頻度: {doc.frequency}</span>
              <span className="wg-chip">公開 {publishedOn}</span>
              <span className="wg-chip">{METHODOLOGY_POLICY.reportType}</span>
            </div>
            <Link
              href="/bunseki"
              className="text-sm font-medium text-accent hover:underline"
            >
              ダッシュボード（/bunseki）へ →
            </Link>
          </div>

          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
            {doc.name}（{doc.code}）定義と計算方法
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
            目次を開く（10 章）
          </summary>
          <div className="mt-3">
            <MethodologyToc items={CHAPTERS} title="章の一覧" />
          </div>
        </details>

        <div className="grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_300px]">
          <article className="min-w-0 space-y-6">
            <section
              aria-labelledby="abstract"
              className="wg-card min-w-0 space-y-3 p-6"
            >
              <h2 id="abstract" className="scroll-mt-6 text-xl font-bold">
                1. 要旨（この指標の要点）
              </h2>
              {doc.abstract.map((p) => (
                <p key={p} className="text-sm leading-relaxed text-ink-muted">
                  {p}
                </p>
              ))}
            </section>

            <section
              aria-labelledby="background"
              className="wg-card min-w-0 space-y-3 p-6"
            >
              <h2 id="background" className="scroll-mt-6 text-xl font-bold">
                2. 背景と目的（なぜこの定義にしたか）
              </h2>
              {doc.background.map((p) => (
                <p key={p} className="text-sm leading-relaxed text-ink-muted">
                  {p}
                </p>
              ))}
            </section>

            <section
              aria-labelledby="data"
              className="wg-card min-w-0 space-y-4 p-6"
            >
              <h2 id="data" className="scroll-mt-6 text-xl font-bold">
                3. 使用するデータ（出典・規約・頻度）
              </h2>
              {doc.dataIntro.map((p) => (
                <p key={p} className="text-sm leading-relaxed text-ink-muted">
                  {p}
                </p>
              ))}
              <div className="max-w-full overflow-x-auto">
                <table className="w-full min-w-[640px] border-collapse text-left text-sm">
                  <caption className="mb-2 text-left text-xs font-semibold text-ink-muted">
                    {doc.code} が使用する一次データ源（公開データの実測）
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
                    {doc.data.map((row) => (
                      <tr
                        key={row.url}
                        className="border-b border-theme-border/60 align-top"
                      >
                        <th scope="row" className="px-3 py-2 font-medium">
                          {row.name}
                          {row.note ? (
                            <p className="mt-1 text-xs font-normal text-ink-muted">
                              {row.note}
                            </p>
                          ) : null}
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
              aria-labelledby="method"
              className="wg-card min-w-0 space-y-4 p-6"
            >
              <h2 id="method" className="scroll-mt-6 text-xl font-bold">
                4. 計算の方法（定義式と言葉の説明）
              </h2>
              {doc.method.paragraphs.map((p) => (
                <p key={p} className="text-sm leading-relaxed text-ink-muted">
                  {p}
                </p>
              ))}
              {doc.method.formulas.map((f) => (
                <FormulaBlock key={f.id} formula={f} />
              ))}
            </section>

            <section
              aria-labelledby="example"
              className="wg-card min-w-0 space-y-6 p-6"
            >
              <h2 id="example" className="scroll-mt-6 text-xl font-bold">
                5. 実データによる計算例（手計算の検算）
              </h2>
              {doc.examples.map((ex) => {
                const boxClass = ex.isPlaceholder
                  ? "min-w-0 space-y-3 rounded-xl border-2 border-dashed border-theme-gold bg-theme-gold-soft p-5"
                  : "min-w-0 space-y-3 rounded-xl border border-theme-border bg-theme-subtle/40 p-5";
                return (
                  <div key={ex.title} className={boxClass}>
                    {ex.isPlaceholder ? (
                      <p className="inline-block rounded bg-white/80 px-2.5 py-1 text-xs font-bold text-theme-gold dark:bg-slate-900/80">
                        {ex.placeholderLabel ??
                          "仮値を使った手順の例（実データではありません）"}
                      </p>
                    ) : null}
                    <h3 className="text-base font-bold">{ex.title}</h3>
                    {ex.referenceDate ? (
                      <p className="text-xs font-medium text-accent">
                        基準: {ex.referenceDate}
                      </p>
                    ) : null}
                    {ex.intro.map((p) => (
                      <p
                        key={p}
                        className="text-sm leading-relaxed text-ink-muted"
                      >
                        {p}
                      </p>
                    ))}
                    {ex.table ? (
                      <div className="max-w-full overflow-x-auto">
                        <table className="w-full min-w-[520px] border-collapse text-left text-xs sm:text-sm">
                          <caption className="mb-1.5 text-left text-xs font-semibold text-ink-muted">
                            {ex.table.caption}
                          </caption>
                          <thead>
                            <tr className="border-b border-theme-border bg-theme-subtle">
                              {ex.table.headers.map((h) => (
                                <th
                                  key={h}
                                  scope="col"
                                  className="px-3 py-2 font-semibold"
                                >
                                  {h}
                                </th>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            {ex.table.rows.map((r) => (
                              <tr
                                key={r.join("|")}
                                className="border-b border-theme-border/60"
                              >
                                {r.map((cell, cIdx) =>
                                  cIdx === 0 ? (
                                    <th
                                      key={cell}
                                      scope="row"
                                      className="whitespace-nowrap px-3 py-2 font-medium"
                                    >
                                      {cell}
                                    </th>
                                  ) : (
                                    <td
                                      key={`${cIdx}-${cell}`}
                                      className="whitespace-nowrap px-3 py-2 tabular-nums text-ink-muted"
                                    >
                                      {cell}
                                    </td>
                                  ),
                                )}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    ) : null}
                    {ex.formulas?.map((f) => (
                      <FormulaBlock key={f.id} formula={f} />
                    ))}
                    {ex.notes?.map((n) => (
                      <p
                        key={n}
                        className="text-xs font-medium text-theme-gold"
                      >
                        ※ {n}
                      </p>
                    ))}
                  </div>
                );
              })}
            </section>

            <section
              aria-labelledby="reading"
              className="wg-card min-w-0 space-y-3 p-6"
            >
              <h2 id="reading" className="scroll-mt-6 text-xl font-bold">
                6. 数値の読み方（範囲と基準）
              </h2>
              <ul className="list-disc space-y-2 pl-5 text-sm leading-relaxed text-ink-muted">
                {doc.reading.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </section>

            <section
              aria-labelledby="limits"
              className="wg-card min-w-0 space-y-3 p-6"
            >
              <h2 id="limits" className="scroll-mt-6 text-xl font-bold">
                7. 限界（この指標が意味しないこと）
              </h2>
              <ul className="list-disc space-y-2 pl-5 text-sm leading-relaxed text-ink-muted">
                {doc.limits.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </section>

            <section
              aria-labelledby="changelog"
              className="wg-card min-w-0 space-y-4 p-6"
            >
              <h2 id="changelog" className="scroll-mt-6 text-xl font-bold">
                8. 定義の変更履歴と改訂の扱い
              </h2>
              <p className="text-sm leading-relaxed text-ink-muted">
                公的統計の年次改訂や CFTC の直近 4
                週訂正が発生した場合でも、確定済みの月次レポートの数値は黙って書き換えず、改訂後の値を別列で併記し改訂履歴を残します。
              </p>
              <div className="max-w-full overflow-x-auto">
                <table className="w-full min-w-[680px] border-collapse text-left text-xs sm:text-sm">
                  <caption className="mb-1.5 text-left text-xs font-semibold text-ink-muted">
                    {doc.code} の定義変更履歴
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
                    {versionEntry.changelog.map((row) => (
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
                9. 参考文献
              </h2>
              <div className="space-y-2">
                <h3 className="text-sm font-semibold">学術文献</h3>
                <ul className="list-disc space-y-1.5 pl-5 text-sm text-ink-muted">
                  {doc.references.academic.map((ref) => (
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
              </div>
              <div className="space-y-2">
                <h3 className="text-sm font-semibold">
                  データ出典・公式ページ
                </h3>
                <ul className="list-disc space-y-1.5 pl-5 text-sm text-ink-muted">
                  {doc.references.dataSources.map((ref) => (
                    <li key={ref.text}>
                      {ref.text}
                      {ref.url ? (
                        <>
                          :{" "}
                          <a
                            href={ref.url}
                            rel="noopener"
                            className="break-all text-accent underline"
                          >
                            {ref.url}
                          </a>
                        </>
                      ) : null}
                    </li>
                  ))}
                </ul>
              </div>
            </section>

            <section
              aria-labelledby="citation"
              className="wg-card min-w-0 space-y-4 p-6"
            >
              <h2 id="citation" className="scroll-mt-6 text-xl font-bold">
                10. 引用と再現
              </h2>
              <p className="text-sm leading-relaxed text-ink-muted">
                DOI は未取得のため、運営者・題名・版番号・版つき固定
                URL・参照日の 5
                点を揃えて引用してください。下の枠内はそのまま選択できます。
              </p>

              <div className="space-y-2">
                <h3 className="text-sm font-semibold">日本語の引用例</h3>
                <pre className="max-w-full overflow-x-auto whitespace-pre-wrap rounded-lg border border-theme-border bg-theme-subtle p-3 font-mono text-xs leading-relaxed">
                  <code>{japaneseCitation}</code>
                </pre>
              </div>

              <div className="space-y-2">
                <h3 className="text-sm font-semibold">
                  BibTeX（査読誌ではないため @techreport を使用）
                </h3>
                <pre className="max-w-full overflow-x-auto rounded-lg border border-theme-border bg-theme-subtle p-3 font-mono text-xs leading-relaxed">
                  <code>{bibtexCitation}</code>
                </pre>
              </div>

              <div className="rounded-xl border border-theme-border bg-theme-subtle/70 p-4 text-sm text-ink-muted">
                <p className="font-semibold text-slate-900 dark:text-slate-100">
                  再現用ファイルについて
                </p>
                <p className="mt-1">{REPRO_PENDING_NOTICE}</p>
              </div>
            </section>
          </article>

          <aside className="hidden min-w-0 lg:block">
            <div className="sticky top-8 space-y-4">
              <div className="wg-card space-y-2 p-5 text-xs">
                <p className="font-semibold text-accent">この定義の固定情報</p>
                <dl className="space-y-1 text-ink-muted">
                  <div>
                    <dt className="inline font-medium">指標コード: </dt>
                    <dd className="inline font-mono">{doc.code}</dd>
                  </div>
                  <div>
                    <dt className="inline font-medium">版: </dt>
                    <dd className="inline font-mono">{version}</dd>
                  </div>
                  <div>
                    <dt className="inline font-medium">公開日: </dt>
                    <dd className="inline">{publishedOn}</dd>
                  </div>
                  <div>
                    <dt className="inline font-medium">固定 URL: </dt>
                    <dd className="inline break-all font-mono">
                      <Link
                        href={versionedPath}
                        className="text-accent underline"
                      >
                        {versionedPath}
                      </Link>
                    </dd>
                  </div>
                </dl>
              </div>

              <div className="wg-card p-5">
                <MethodologyToc items={CHAPTERS} />
              </div>

              <div className="wg-card space-y-2 p-5 text-sm">
                <p className="text-xs font-semibold text-ink-muted">
                  関連ページ
                </p>
                <ul className="space-y-1.5">
                  <li>
                    <Link
                      href={METHODOLOGY_BASE}
                      className="text-accent hover:underline"
                    >
                      ものさしの作り方（一覧へ戻る）
                    </Link>
                  </li>
                  <li>
                    <Link
                      href="/bunseki"
                      className="text-accent hover:underline"
                    >
                      多角的な分析（/bunseki）
                    </Link>
                  </li>
                </ul>
              </div>
            </div>
          </aside>
        </div>
      </div>
    </main>
  );
}
