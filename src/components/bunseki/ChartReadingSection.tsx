import {
  BACKTEST_SECTION_HEADING,
  CHART_READING_METHOD_LINE,
  type ChartReadingData,
} from "@/lib/bunseki/chart";

interface ChartReadingSectionProps {
  readonly data: ChartReadingData;
}

export function ChartReadingSection({ data }: ChartReadingSectionProps) {
  return (
    <details id="chart-reading" className="wg-card min-w-0 p-4 sm:p-5">
      <summary className="cursor-pointer text-sm font-bold hover:text-accent sm:text-base">
        チャートの読み方（足と手法）
        <span className="ml-2 text-xs font-normal text-ink-muted">
          現在の足：{data.selectedTfLabel}
        </span>
      </summary>

      <div className="mt-4 min-w-0 space-y-6">
        {/* 1. 足について */}
        <section
          aria-labelledby="chart-reading-tf-heading"
          className="space-y-2"
        >
          <h2
            id="chart-reading-tf-heading"
            className="text-sm font-bold text-accent"
          >
            1. 足について
          </h2>
          <ul className="list-disc space-y-1 pl-5 text-xs leading-relaxed text-ink">
            <li>
              <span className="font-semibold">日足</span>
              ：1営業日（気温は1日）ごとの終値・日平均を並べた足です。
            </li>
            <li>
              <span className="font-semibold">週足</span>
              ：月曜から日曜の1週間を1本にまとめた足です。
            </li>
            <li>
              <span className="font-semibold">月足</span>
              ：1か月を1本にまとめた足です（足の本数を保つため自動で5年表示になります）。
            </li>
            <li>
              <span className="font-semibold">年足</span>
              ：1年を1本にまとめた足です（自動で5年表示になります）。
            </li>
          </ul>
          <p className="text-xs leading-relaxed text-ink-muted">
            データ頻度の制約：市場（ドル円・米10年・日10年）と気温は日次、CFTC円は週次、統計（景況感・物価・マンション）は月次のため、元の観測頻度より細かい足には分けません。分足・時間足は市場では作らず、時間単位の表示は気象（アメダス毎時）と時盤（2時間ごと）だけです。また、ローソク足は終値から作成しており、実際の始値・高値・安値ではありません。
          </p>
        </section>

        {/* 2. 系列ごとの手法の表 */}
        <section
          aria-labelledby="chart-reading-indicators-heading"
          className="min-w-0 space-y-2"
        >
          <h2
            id="chart-reading-indicators-heading"
            className="text-sm font-bold text-accent"
          >
            2. 系列ごとの手法の表
          </h2>
          <table
            data-chart-reading-table="indicators"
            className="block w-full min-w-0 border-collapse text-xs md:table"
          >
            <thead className="hidden md:table-header-group">
              <tr className="border-b border-theme-border text-left text-ink-muted">
                <th scope="col" className="p-2 font-semibold">
                  系列
                </th>
                <th scope="col" className="p-2 font-semibold">
                  移動平均（局面・最後の交差）
                </th>
                <th scope="col" className="p-2 font-semibold">
                  ボリンジャー（普段の幅）
                </th>
                <th scope="col" className="p-2 font-semibold">
                  RSI
                </th>
                <th scope="col" className="p-2 font-semibold">
                  よく止まった水準（上位2つ）
                </th>
              </tr>
            </thead>
            <tbody className="block space-y-2 md:table-row-group md:space-y-0 md:divide-y md:divide-theme-border/60">
              {data.series.map((s) => (
                <tr
                  key={`ind-${s.id}`}
                  data-reading-series={s.id}
                  className="block rounded-lg border border-theme-border bg-theme-subtle/30 p-2.5 md:table-row md:rounded-none md:border-0 md:bg-transparent md:p-0"
                >
                  <th
                    scope="row"
                    className="block pb-1.5 text-left font-bold text-ink md:table-cell md:p-2 md:align-top"
                  >
                    <span>{s.label}</span>
                    <span className="ml-1.5 text-[11px] font-normal text-ink-muted">
                      （{s.effectiveTfLabel}）
                    </span>
                  </th>
                  <td className="block py-0.5 break-words text-ink md:table-cell md:p-2 md:align-top">
                    <span className="font-semibold text-ink-muted md:hidden">
                      移動平均：
                    </span>
                    <span>{s.maText}</span>
                    {s.lastCrossText && !s.maText.includes("切り替わった") && (
                      <span className="block text-[11px] text-ink-muted">
                        {s.lastCrossText}
                      </span>
                    )}
                  </td>
                  <td className="block py-0.5 break-words text-ink md:table-cell md:p-2 md:align-top">
                    <span className="font-semibold text-ink-muted md:hidden">
                      ボリンジャー：
                    </span>
                    <span>{s.bbText}</span>
                  </td>
                  <td className="block py-0.5 break-words text-ink md:table-cell md:p-2 md:align-top">
                    <span className="font-semibold text-ink-muted md:hidden">
                      RSI：
                    </span>
                    <span>{s.rsiText}</span>
                  </td>
                  <td className="block py-0.5 break-words text-ink md:table-cell md:p-2 md:align-top">
                    <span className="font-semibold text-ink-muted md:hidden">
                      よく止まった水準：
                    </span>
                    <span>{s.levelsText}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        {/* 3. 複数の足の一致 */}
        <section
          aria-labelledby="chart-reading-mtf-heading"
          className="min-w-0 space-y-2"
        >
          <h2
            id="chart-reading-mtf-heading"
            className="text-sm font-bold text-accent"
          >
            3. 複数の足の一致
          </h2>
          <table
            data-chart-reading-table="mtf"
            className="block w-full min-w-0 border-collapse text-xs md:table"
          >
            <thead className="hidden md:table-header-group">
              <tr className="border-b border-theme-border text-left text-ink-muted">
                <th scope="col" className="p-2 font-semibold">
                  系列
                </th>
                <th scope="col" className="p-2 font-semibold">
                  日・週・月の向き（取れる足だけ）
                </th>
                <th scope="col" className="p-2 font-semibold">
                  一致の状態
                </th>
              </tr>
            </thead>
            <tbody className="block space-y-2 md:table-row-group md:space-y-0 md:divide-y md:divide-theme-border/60">
              {data.series.map((s) => (
                <tr
                  key={`mtf-${s.id}`}
                  data-reading-mtf={s.id}
                  className="block rounded-lg border border-theme-border bg-theme-subtle/30 p-2.5 md:table-row md:rounded-none md:border-0 md:bg-transparent md:p-0"
                >
                  <th
                    scope="row"
                    className="block pb-1 text-left font-bold text-ink md:table-cell md:p-2 md:align-top"
                  >
                    {s.label}
                  </th>
                  <td className="block py-0.5 break-words text-ink md:table-cell md:p-2 md:align-top">
                    <span className="font-semibold text-ink-muted md:hidden">
                      各足の向き：
                    </span>
                    {s.mtfEntries.length > 0 ? (
                      <span>
                        {s.mtfEntries
                          .map((e) => `${e.label}：${e.direction}`)
                          .join(" ／ ")}
                      </span>
                    ) : (
                      <span className="text-ink-muted">—</span>
                    )}
                  </td>
                  <td className="block py-0.5 break-words font-medium text-accent md:table-cell md:p-2 md:align-top">
                    <span className="font-semibold text-ink-muted md:hidden">
                      一致の状態：
                    </span>
                    <span>{s.mtfText}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        {/* 4. 答え合わせ */}
        <section
          aria-labelledby="chart-reading-backtest-heading"
          className="min-w-0 space-y-3"
        >
          <div className="space-y-1">
            <h2
              id="chart-reading-backtest-heading"
              className="text-sm font-bold text-accent"
            >
              4. 答え合わせ
            </h2>
            <p className="text-xs leading-relaxed text-ink-muted">
              {BACKTEST_SECTION_HEADING}
            </p>
          </div>

          <div className="grid min-w-0 grid-cols-1 gap-3 lg:grid-cols-2">
            {data.series.map((s) => (
              <div
                key={`bt-${s.id}`}
                data-reading-backtest={s.id}
                className="min-w-0 space-y-1.5 rounded-lg border border-theme-border bg-theme-subtle/20 p-3"
              >
                <h3 className="text-xs font-bold text-ink">
                  {s.label}
                  <span className="ml-1.5 font-normal text-ink-muted">
                    （{s.effectiveTfLabel}・20本後）
                  </span>
                </h3>
                {!s.available ? (
                  <p className="text-xs text-ink-muted">取得できませんでした</p>
                ) : (
                  <table className="block w-full min-w-0 border-collapse text-xs sm:table">
                    <thead className="hidden sm:table-header-group">
                      <tr className="border-b border-theme-border text-left text-ink-muted">
                        <th scope="col" className="py-1.5 pr-2 font-semibold">
                          形
                        </th>
                        <th
                          scope="col"
                          className="px-1.5 py-1.5 text-right font-semibold"
                        >
                          n
                        </th>
                        <th scope="col" className="px-1.5 py-1.5 font-semibold">
                          過去の割合（n件）
                        </th>
                        <th
                          scope="col"
                          className="py-1.5 pl-1.5 text-right font-semibold"
                        >
                          中央値
                        </th>
                      </tr>
                    </thead>
                    <tbody className="block space-y-1.5 sm:table-row-group sm:space-y-0 sm:divide-y sm:divide-theme-border/50">
                      {s.backtest.map((row) => (
                        <tr
                          key={`bt-${s.id}-${row.shape}`}
                          data-backtest-shape={row.shape}
                          data-backtest-ok={row.ok ? "true" : "false"}
                          className="block rounded border border-theme-border/60 bg-theme-surface/60 p-2 sm:table-row sm:rounded-none sm:border-0 sm:bg-transparent sm:p-0"
                        >
                          <th
                            scope="row"
                            className="block pb-0.5 text-left font-medium text-ink sm:table-cell sm:py-1.5 sm:pr-2"
                          >
                            {row.label}
                          </th>
                          {row.ok ? (
                            <>
                              <td className="block py-0.5 tabular-nums text-ink sm:table-cell sm:px-1.5 sm:py-1.5 sm:text-right">
                                <span className="font-semibold text-ink-muted sm:hidden">
                                  n：
                                </span>
                                {row.n}
                              </td>
                              <td className="block py-0.5 tabular-nums text-ink sm:table-cell sm:px-1.5 sm:py-1.5">
                                <span className="font-semibold text-ink-muted sm:hidden">
                                  過去の割合（n件）：
                                </span>
                                {row.pastRateText}
                              </td>
                              <td className="block py-0.5 tabular-nums font-medium text-accent sm:table-cell sm:py-1.5 sm:pl-1.5 sm:text-right">
                                <span className="font-semibold text-ink-muted sm:hidden">
                                  中央値：
                                </span>
                                {row.medianText}
                              </td>
                            </>
                          ) : (
                            <td
                              colSpan={3}
                              data-backtest-insufficient="true"
                              className="block py-0.5 text-ink-muted sm:table-cell sm:px-1.5 sm:py-1.5 sm:text-right"
                            >
                              例が少ない
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            ))}
          </div>
        </section>

        {/* 5. 方法の1行説明 */}
        <p
          data-chart-reading-method="true"
          className="border-t border-theme-border/60 pt-2.5 text-xs leading-relaxed text-ink-muted"
        >
          {CHART_READING_METHOD_LINE}
        </p>
      </div>
    </details>
  );
}
