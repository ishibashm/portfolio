import Link from "next/link";
import type {
  CabinetWatcherData,
  WatcherSeries,
} from "@/lib/bunseki/cabinetWatcher";
import type { CpiItemSummary, CpiItemsData } from "@/lib/bunseki/cpiItems";
import { DEADLINES_CHECKED_AT } from "@/lib/bunseki/deadlines";
import type { BuildDecisionLinesResult } from "@/lib/bunseki/decisionLines";
import {
  UNUSED_DECISION_SOURCES,
  type MonthlyPoint,
} from "@/lib/bunseki/decisionSources";
import type { LandPriceData } from "@/lib/bunseki/landPrice";
import type { FetchResult } from "@/lib/bunseki/marketTypes";
import type {
  MlitHousingData,
  MlitHousingSeries,
} from "@/lib/bunseki/mlitHousing";

interface DecisionDetailsSectionsProps {
  decision: BuildDecisionLinesResult;
  mlitHousing: FetchResult<MlitHousingData>;
  landPrice: FetchResult<LandPriceData>;
  cabinetWatcher: FetchResult<CabinetWatcherData>;
  cpiItems: FetchResult<CpiItemsData>;
}

function formatSigned(v: number | null, digits: number, suffix = ""): string {
  if (v === null || !Number.isFinite(v)) return "—";
  const rounded = Number(v.toFixed(digits));
  const abs = Math.abs(rounded).toFixed(digits);
  if (rounded > 0) return `+${abs}${suffix}`;
  if (rounded < 0) return `−${abs}${suffix}`;
  return `${abs}${suffix}`;
}

function formatPercentilePosition(percentile: number | null): string {
  if (percentile === null || !Number.isFinite(percentile)) return "—";
  if (percentile >= 50) {
    return `上位${Math.max(1, Math.round(100 - percentile))}%`;
  }
  return `下位${Math.max(1, Math.round(percentile))}%`;
}

function MiniDualLineSvg({
  primary,
  secondary,
  primaryLabel,
  secondaryLabel,
  referenceY,
  unit,
  caption,
  ariaLabel,
}: {
  primary: readonly MonthlyPoint[];
  secondary?: readonly MonthlyPoint[];
  primaryLabel: string;
  secondaryLabel?: string;
  referenceY?: number;
  unit: string;
  caption: string;
  ariaLabel: string;
}) {
  const prim = primary.slice(-36);
  const sec = secondary ? secondary.slice(-36) : [];
  const allDates = Array.from(
    new Set([...prim.map((p) => p.date), ...sec.map((p) => p.date)]),
  ).sort((a, b) => a.localeCompare(b));

  if (allDates.length < 2) return null;

  const allVals = [
    ...prim.map((p) => p.value),
    ...sec.map((p) => p.value),
    ...(referenceY !== undefined ? [referenceY] : []),
  ];
  let minVal = Math.min(...allVals);
  let maxVal = Math.max(...allVals);
  if (maxVal - minVal < 0.01) {
    minVal -= 1;
    maxVal += 1;
  }

  const width = 520;
  const height = 132;
  const left = 46;
  const right = 508;
  const top = 12;
  const bottom = 108;
  const plotW = right - left;
  const plotH = bottom - top;

  const dateIdx = new Map(allDates.map((d, i) => [d, i]));
  const maxIdx = Math.max(1, allDates.length - 1);
  const toX = (date: string) =>
    left + ((dateIdx.get(date) ?? 0) / maxIdx) * plotW;
  const toY = (v: number) =>
    top + (1 - (v - minVal) / (maxVal - minVal)) * plotH;

  const toPolyline = (pts: readonly MonthlyPoint[]) =>
    pts
      .map((p) => `${toX(p.date).toFixed(1)},${toY(p.value).toFixed(1)}`)
      .join(" ");

  const firstYm = allDates[0].slice(0, 7);
  const lastYm = allDates[allDates.length - 1].slice(0, 7);

  return (
    <div className="space-y-1.5">
      <div className="overflow-x-auto rounded-lg border border-theme-border bg-theme-subtle/30 p-2">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          role="img"
          aria-label={ariaLabel}
          className="h-auto w-full min-w-[340px]"
        >
          <title>{ariaLabel}</title>
          <rect
            x={left}
            y={top}
            width={plotW}
            height={plotH}
            fill="none"
            stroke="currentColor"
            strokeOpacity={0.2}
            className="text-ink-muted"
          />
          {referenceY !== undefined && (
            <g>
              <line
                x1={left}
                x2={right}
                y1={toY(referenceY)}
                y2={toY(referenceY)}
                stroke="currentColor"
                strokeOpacity={0.45}
                strokeDasharray="4 3"
                className="text-ink-muted"
              />
              <text
                x={left - 4}
                y={toY(referenceY) + 3}
                textAnchor="end"
                fontSize={9}
                fill="currentColor"
                className="text-ink-muted"
              >
                {referenceY}
              </text>
            </g>
          )}
          <text
            x={left - 4}
            y={top + 8}
            textAnchor="end"
            fontSize={9}
            fill="currentColor"
            className="text-ink-muted"
          >
            {maxVal.toFixed(1)}
          </text>
          <text
            x={left - 4}
            y={bottom}
            textAnchor="end"
            fontSize={9}
            fill="currentColor"
            className="text-ink-muted"
          >
            {minVal.toFixed(1)}
          </text>
          <text
            x={left}
            y={height - 6}
            textAnchor="start"
            fontSize={9}
            fill="currentColor"
            className="text-ink-muted"
          >
            {firstYm}
          </text>
          <text
            x={right}
            y={height - 6}
            textAnchor="end"
            fontSize={9}
            fill="currentColor"
            className="text-ink-muted"
          >
            {lastYm}（単位：{unit}）
          </text>
          {sec.length >= 2 && (
            <polyline
              points={toPolyline(sec)}
              fill="none"
              stroke="currentColor"
              strokeWidth={1.6}
              strokeDasharray="5 3"
              className="text-theme-gold"
            />
          )}
          {prim.length >= 2 && (
            <polyline
              points={toPolyline(prim)}
              fill="none"
              stroke="currentColor"
              strokeWidth={2}
              className="text-accent"
            />
          )}
        </svg>
      </div>
      <p className="text-xs text-ink-muted">
        <span className="font-semibold text-accent">
          紺・実線＝{primaryLabel}
        </span>
        {secondaryLabel ? (
          <>
            {" ／ "}
            <span className="font-semibold text-theme-gold">
              金・破線＝{secondaryLabel}
            </span>
          </>
        ) : null}
        {"（"}
        {caption}
        {"）"}
      </p>
    </div>
  );
}

function housingRowCells(s: MlitHousingSeries) {
  return (
    <tr key={`${s.region}-${s.kind}`}>
      <th scope="row" className="whitespace-nowrap p-2 text-left font-semibold">
        {s.regionLabel}・{s.kindLabel}
      </th>
      <td className="whitespace-nowrap p-2 tabular-nums">
        {s.latest.date.slice(0, 7)}
      </td>
      <td className="whitespace-nowrap p-2 text-right font-semibold tabular-nums">
        {s.latest.value.toFixed(1)}
      </td>
      <td className="whitespace-nowrap p-2 text-right tabular-nums">
        {formatSigned(s.latestYoyPct, 1, "%")}
      </td>
      <td className="whitespace-nowrap p-2 text-right tabular-nums text-ink-muted">
        {s.yoy.sampleCount > 0
          ? `${formatPercentilePosition(s.yoy.percentile)}（n=${s.yoy.sampleCount}）`
          : "件数不足"}
      </td>
    </tr>
  );
}

function watcherRowCells(
  s: WatcherSeries,
  pct5y: { percentile: number; n: number } | null,
) {
  return (
    <tr key={`${s.kind}-${s.region}`}>
      <th scope="row" className="whitespace-nowrap p-2 text-left font-semibold">
        {s.regionLabel}・{s.kindLabel}
      </th>
      <td className="whitespace-nowrap p-2 tabular-nums">
        {s.latest.date.slice(0, 7)}
      </td>
      <td className="whitespace-nowrap p-2 text-right font-semibold tabular-nums">
        {s.latest.value.toFixed(1)}
      </td>
      <td className="whitespace-nowrap p-2 text-right tabular-nums">
        {formatSigned(s.prevMonthDiff, 1)}
      </td>
      <td className="whitespace-nowrap p-2 text-right tabular-nums text-ink-muted">
        {pct5y
          ? `${formatPercentilePosition(pct5y.percentile)}（n=${pct5y.n}）`
          : `n=${s.n}`}
      </td>
    </tr>
  );
}

function CpiTable({ items }: { items: readonly CpiItemSummary[] }) {
  return (
    <div className="space-y-3">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[620px] border-collapse text-xs">
          <thead>
            <tr className="border-b border-theme-border text-left text-ink-muted">
              <th scope="col" className="p-2 font-semibold">
                品目
              </th>
              <th scope="col" className="p-2 font-semibold">
                最新月（基準年）
              </th>
              <th scope="col" className="p-2 text-right font-semibold">
                前年同月比
              </th>
              <th scope="col" className="p-2 text-right font-semibold">
                過去分布の位置
              </th>
              <th scope="col" className="p-2 font-semibold">
                前月比平均が最小の暦月
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-theme-border/60">
            {items.map((item) => (
              <tr key={item.id}>
                <th
                  scope="row"
                  className="whitespace-nowrap p-2 text-left font-semibold"
                >
                  {item.name}
                </th>
                <td className="whitespace-nowrap p-2 tabular-nums">
                  {item.yoyDistribution.latestDate
                    ? `${item.yoyDistribution.latestDate.slice(0, 7)}（${item.yoyDistribution.latestBaseYear}年基準）`
                    : "—"}
                </td>
                <td className="whitespace-nowrap p-2 text-right font-semibold tabular-nums">
                  {formatSigned(item.yoyDistribution.latestYoyPct, 1, "%")}
                </td>
                <td className="whitespace-nowrap p-2 text-right tabular-nums text-ink-muted">
                  {item.yoyDistribution.sampleCount > 0
                    ? `${formatPercentilePosition(item.yoyDistribution.percentile)}（n=${item.yoyDistribution.sampleCount}）`
                    : "件数不足"}
                </td>
                <td className="whitespace-nowrap p-2 tabular-nums">
                  {item.lowestMomMonthStatus === "ok" && item.lowestMomMonth
                    ? `${item.lowestMomMonth.month}月（平均${formatSigned(item.lowestMomMonth.meanMomPct, 2, "%")}・n=${item.lowestMomMonth.n}）`
                    : "件数不足"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[700px] border-collapse text-xs">
          <caption className="mb-1 text-left text-xs font-semibold text-ink-muted">
            暦月別の前月比平均（各月 n≥3 のみ表示、未満は「件数不足」）
          </caption>
          <thead>
            <tr className="border-b border-theme-border text-ink-muted">
              <th scope="col" className="p-1.5 text-left font-semibold">
                品目
              </th>
              {Array.from({ length: 12 }, (_, idx) => (
                <th
                  key={`m-${idx + 1}`}
                  scope="col"
                  className="p-1.5 text-right font-semibold"
                >
                  {idx + 1}月
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-theme-border/60">
            {items.map((item) => (
              <tr key={`cal-${item.id}`}>
                <th
                  scope="row"
                  className="whitespace-nowrap p-1.5 text-left font-semibold"
                >
                  {item.name}
                </th>
                {item.calendarMonths.map((cm) => (
                  <td
                    key={`${item.id}-m${cm.month}`}
                    className="whitespace-nowrap p-1.5 text-right tabular-nums"
                  >
                    {cm.status === "ok" && cm.meanMomPct !== null ? (
                      <span>{formatSigned(cm.meanMomPct, 2, "%")}</span>
                    ) : (
                      <span className="text-ink-muted">件数不足</span>
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function DecisionDetailsSections({
  decision,
  mlitHousing,
  landPrice,
  cabinetWatcher,
  cpiItems,
}: DecisionDetailsSectionsProps) {
  const lineByGroup = new Map(decision.lines.map((l) => [l.group, l]));
  const { move, asset, loan, deadline, business, estate } = decision.details;

  return (
    <>
      {/* 移動のタイミング */}
      <details id="move" className="wg-card p-4 sm:p-5">
        <summary className="cursor-pointer text-sm font-bold hover:text-accent sm:text-base">
          移動のタイミング
          <span className="ml-2 text-xs font-normal text-ink-muted">
            次の吉日候補2件と天文の事実（占い上の目安）
          </span>
        </summary>
        <div className="mt-4 space-y-3 text-sm">
          {move.candidates.length === 0 ? (
            <p className="text-ink-muted">取得できませんでした</p>
          ) : (
            <ul className="space-y-2">
              {move.candidates.map((cand) => (
                <li
                  key={cand.date}
                  className="rounded-lg border border-theme-border bg-theme-subtle/40 p-3 text-xs leading-relaxed"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-ink">
                      {cand.date}（{cand.weekdayLabel}）
                    </span>
                    <span className="wg-chip">
                      {[cand.rokuyo, ...cand.luckyLabels]
                        .filter(Boolean)
                        .join("・")}
                    </span>
                    <span className="font-semibold text-accent">
                      あと{cand.daysUntil}日
                    </span>
                    <span className="wg-chip">占い上の目安</span>
                  </div>
                  <p className="mt-1 text-ink-muted">{cand.astro.summary}</p>
                </li>
              ))}
            </ul>
          )}

          <div className="flex flex-wrap gap-2">
            {move.links.map((lk) => (
              <Link
                key={lk.href}
                href={lk.href}
                className="rounded-full border border-accent/40 bg-accent/5 px-3 py-1 text-xs font-semibold text-accent hover:bg-accent/15"
              >
                {lk.label} →
              </Link>
            ))}
          </div>

          <div className="space-y-1 text-xs leading-relaxed text-ink-muted">
            <p>
              方位は本命星（生年月日）で変わるため、上の方位盤・プランナーのリンク先で確認してください。
            </p>
            <p>先の日の天気は取得できないため載せていません。</p>
          </div>
        </div>
      </details>

      {/* 資産の見直しの目安 */}
      <details id="asset" className="wg-card p-4 sm:p-5">
        <summary className="cursor-pointer text-sm font-bold hover:text-accent sm:text-base">
          資産の見直しの目安
          <span className="ml-2 text-xs font-normal text-ink-muted">
            区切りの日付・直近の動きの大きさ・アノマリーの節目
          </span>
        </summary>
        <div className="mt-4 space-y-4 text-xs">
          {lineByGroup.get("asset") ? (
            <p className="text-sm leading-relaxed">
              {lineByGroup.get("asset")!.text}
            </p>
          ) : (
            <p className="text-sm text-ink-muted">
              直近の市場データ：取得できませんでした
            </p>
          )}

          <div className="space-y-1.5">
            <h3 className="text-sm font-bold">見直し区切りの日付</h3>
            <ul className="space-y-1 text-ink-muted">
              <li>
                {asset.reviewDates.nextHalfYear.label}：
                {asset.reviewDates.nextHalfYear.date}（あと
                {asset.reviewDates.nextHalfYear.daysUntil}日）
              </li>
              <li>
                {asset.reviewDates.nextYearEnd.label}：
                {asset.reviewDates.nextYearEnd.date}（あと
                {asset.reviewDates.nextYearEnd.daysUntil}日）
              </li>
            </ul>
            <p className="text-ink-muted">{asset.reviewDates.note}</p>
          </div>

          <div className="space-y-1.5">
            <h3 className="text-sm font-bold">
              直近20観測の動きの大きさ（過去5年との比較）
            </h3>
            {asset.moveHints.all.length === 0 ? (
              <p className="text-ink-muted">取得できませんでした</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[540px] border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-theme-border text-left text-ink-muted">
                      <th scope="col" className="p-2 font-semibold">
                        指標
                      </th>
                      <th scope="col" className="p-2 text-right font-semibold">
                        直近20観測の変化
                      </th>
                      <th scope="col" className="p-2 text-right font-semibold">
                        過去5年の位置（大きさ）
                      </th>
                      <th scope="col" className="p-2 text-right font-semibold">
                        件数 n
                      </th>
                      <th scope="col" className="p-2 font-semibold">
                        区分
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-theme-border/60">
                    {asset.moveHints.all.map((item) => (
                      <tr key={item.id}>
                        <th
                          scope="row"
                          className="whitespace-nowrap p-2 text-left font-semibold"
                        >
                          {item.label}（{item.stats.windowObs}
                          {item.obsUnit}）
                        </th>
                        <td className="whitespace-nowrap p-2 text-right tabular-nums">
                          {formatSigned(
                            item.stats.latestChange,
                            2,
                            item.stats.kind === "pct" ? "%" : "pt",
                          )}
                        </td>
                        <td className="whitespace-nowrap p-2 text-right tabular-nums font-semibold">
                          上位{item.topPercentRounded}%
                        </td>
                        <td className="whitespace-nowrap p-2 text-right tabular-nums text-ink-muted">
                          n={item.stats.n}
                        </td>
                        <td className="whitespace-nowrap p-2">
                          {item.notable ? (
                            <span className="font-semibold text-theme-gold">
                              大きめの動き（上位25%以内）
                            </span>
                          ) : (
                            <span className="text-ink-muted">通常の範囲</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="space-y-1.5">
            <h3 className="text-sm font-bold">近いアノマリーの節目</h3>
            <ul className="list-disc space-y-1 pl-5 text-ink-muted">
              {asset.milestones.map((m) => (
                <li key={`${m.id}-${m.date}`}>{m.text}</li>
              ))}
            </ul>
          </div>

          <p className="text-ink-muted">
            個別の銘柄や資産配分の提案は行いません。過去の振れ幅の位置のみを示しています。
          </p>
        </div>
      </details>

      {/* マンション相場・地価 */}
      <details id="estate" className="wg-card p-4 sm:p-5">
        <summary className="cursor-pointer text-sm font-bold hover:text-accent sm:text-base">
          マンション相場・地価
          <span className="ml-2 text-xs font-normal text-ink-muted">
            全国・{estate.housingLabel ?? estate.prefName}の不動産価格指数と
            {estate.prefName}の住宅地地価
          </span>
        </summary>
        <div className="mt-4 space-y-5 text-xs">
          {lineByGroup.get("estate") && (
            <p className="text-sm leading-relaxed">
              {lineByGroup.get("estate")!.text}
            </p>
          )}

          {/* 不動産価格指数（住宅） */}
          <div className="space-y-2.5">
            <h3 className="text-sm font-bold">
              不動産価格指数（住宅・季節調整済み）
            </h3>
            {!mlitHousing.ok || !estate.housing ? (
              <p className="text-ink-muted">取得できませんでした</p>
            ) : (
              <>
                <p className="text-ink-muted">
                  基準：{mlitHousing.data.baseLabel}（最新月：
                  {mlitHousing.data.to.slice(0, 7)}）
                  {estate.housingScope !== "pref" && estate.housingLabel
                    ? `（${estate.housingLabel}の値。この県の系列は公表されていません）`
                    : ""}
                </p>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[540px] border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-theme-border text-left text-ink-muted">
                        <th scope="col" className="p-2 font-semibold">
                          地域・種別
                        </th>
                        <th scope="col" className="p-2 font-semibold">
                          最新月
                        </th>
                        <th
                          scope="col"
                          className="p-2 text-right font-semibold"
                        >
                          指数
                        </th>
                        <th
                          scope="col"
                          className="p-2 text-right font-semibold"
                        >
                          前年同月比
                        </th>
                        <th
                          scope="col"
                          className="p-2 text-right font-semibold"
                        >
                          過去分布の位置
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-theme-border/60">
                      {housingRowCells(mlitHousing.data.series.national.total)}
                      {housingRowCells(mlitHousing.data.series.national.condo)}
                      {estate.housingScope !== "national" && (
                        <>
                          {housingRowCells(estate.housing.total)}
                          {housingRowCells(estate.housing.condo)}
                        </>
                      )}
                    </tbody>
                  </table>
                </div>

                <MiniDualLineSvg
                  primary={estate.housing.condo.points}
                  secondary={mlitHousing.data.series.national.condo.points}
                  primaryLabel={`${estate.housingLabel ?? estate.prefName}マンション`}
                  secondaryLabel="全国マンション"
                  unit="指数"
                  caption={mlitHousing.data.baseLabel}
                  ariaLabel={`${estate.housingLabel ?? estate.prefName}と全国のマンション価格指数の推移（${mlitHousing.data.baseLabel}）`}
                />

                <p className="text-ink-muted">
                  {mlitHousing.data.source.note}{" "}
                  <a
                    href={mlitHousing.data.source.url}
                    rel="noopener"
                    className="font-medium text-accent hover:underline"
                  >
                    国土交通省ページ →
                  </a>
                </p>
              </>
            )}
          </div>

          {/* 住宅地地価 */}
          <div className="space-y-2.5 border-t border-theme-border/60 pt-4">
            <h3 className="text-sm font-bold">
              {estate.prefName}の住宅地の地価（都道府県地価調査）
            </h3>
            {!landPrice.ok || landPrice.data.years.length === 0 ? (
              <p className="text-ink-muted">
                この県の地価は取得できませんでした
              </p>
            ) : (
              <>
                <p className="text-ink-muted">
                  調査基準日：毎年7月1日（掲載年：{landPrice.data.fromYear}〜
                  {landPrice.data.toYear}
                  年）。用途区分「住宅地」、前年変動率は継続基準地のみ集計。
                </p>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[540px] border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-theme-border text-left text-ink-muted">
                        <th scope="col" className="p-2 font-semibold">
                          年（調査基準日）
                        </th>
                        <th
                          scope="col"
                          className="p-2 text-right font-semibold"
                        >
                          {estate.prefName} 中央値
                        </th>
                        <th
                          scope="col"
                          className="p-2 text-right font-semibold"
                        >
                          {estate.prefName} 前年比（平均 / 中央値 / n）
                        </th>
                        {landPrice.data.nagoya && (
                          <>
                            <th
                              scope="col"
                              className="p-2 text-right font-semibold"
                            >
                              名古屋 中央値
                            </th>
                            <th
                              scope="col"
                              className="p-2 text-right font-semibold"
                            >
                              名古屋 前年比（平均 / 中央値 / n）
                            </th>
                          </>
                        )}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-theme-border/60">
                      {landPrice.data.years.map((y) => (
                        <tr key={y.year}>
                          <th
                            scope="row"
                            className="whitespace-nowrap p-2 text-left font-semibold tabular-nums"
                          >
                            {y.year}年（{y.surveyDate}）
                          </th>
                          <td className="whitespace-nowrap p-2 text-right tabular-nums">
                            {y.pref.medianPriceYenPerSqm.toLocaleString(
                              "ja-JP",
                            )}
                            円/㎡（n={y.pref.n}）
                          </td>
                          <td className="whitespace-nowrap p-2 text-right tabular-nums">
                            {formatSigned(y.pref.meanYoyPct, 1, "%")} /{" "}
                            {formatSigned(y.pref.medianYoyPct, 1, "%")}（n=
                            {y.pref.yoyCount}）
                          </td>
                          {landPrice.data.nagoya && (
                            <>
                              <td className="whitespace-nowrap p-2 text-right tabular-nums">
                                {y.nagoya
                                  ? `${y.nagoya.medianPriceYenPerSqm.toLocaleString("ja-JP")}円/㎡（n=${y.nagoya.n}）`
                                  : "—"}
                              </td>
                              <td className="whitespace-nowrap p-2 text-right tabular-nums">
                                {y.nagoya
                                  ? `${formatSigned(y.nagoya.meanYoyPct, 1, "%")} / ${formatSigned(y.nagoya.medianYoyPct, 1, "%")}（n=${y.nagoya.yoyCount}）`
                                  : "—"}
                              </td>
                            </>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="text-ink-muted">
                  出典：国土交通省「国土数値情報（都道府県地価調査データ）」を加工して作成。{" "}
                  <a
                    href={landPrice.data.source.url}
                    rel="noopener"
                    className="font-medium text-accent hover:underline"
                  >
                    国土数値情報ページ →
                  </a>
                </p>
              </>
            )}
          </div>
        </div>
      </details>

      {/* ローン・景況感・物価 */}
      <details id="economy" className="wg-card p-4 sm:p-5">
        <summary className="cursor-pointer text-sm font-bold hover:text-accent sm:text-base">
          ローン・景況感・物価
          <span className="ml-2 text-xs font-normal text-ink-muted">
            日本10年債の位置・景気ウォッチャーDI・CPI品目別推移
          </span>
        </summary>
        <div className="mt-4 space-y-5 text-xs">
          {/* 住宅ローン（長期金利） */}
          <div className="space-y-1.5">
            <h3 className="text-sm font-bold">
              住宅ローン（長期金利の目安：日本10年国債利回り）
            </h3>
            {!loan.latest ? (
              <p className="text-ink-muted">取得できませんでした</p>
            ) : (
              <>
                <p className="text-sm leading-relaxed">
                  {lineByGroup.get("loan")?.text}
                </p>
                <p className="text-ink-muted">
                  比較期間：{loan.periodFrom}〜{loan.periodTo}。{loan.note}
                </p>
              </>
            )}
            <div className="flex flex-wrap gap-3">
              {loan.unusedSources.map((src) => (
                <a
                  key={src.url}
                  href={src.url}
                  rel="noopener"
                  className="font-medium text-accent hover:underline"
                >
                  {src.name}（{src.provider}・公式）→
                </a>
              ))}
            </div>
          </div>

          {/* 景気ウォッチャー */}
          <div className="space-y-2.5 border-t border-theme-border/60 pt-4">
            <h3 className="text-sm font-bold">
              景気ウォッチャー調査（全国・{business.regionLabel}{" "}
              現状・先行きDI）
            </h3>
            {!cabinetWatcher.ok ||
            !business.currentRegion ||
            !business.outlookRegion ? (
              <p className="text-ink-muted">取得できませんでした</p>
            ) : (
              <>
                {lineByGroup.get("business") && (
                  <p className="text-sm leading-relaxed">
                    {lineByGroup.get("business")!.text}
                  </p>
                )}
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[540px] border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-theme-border text-left text-ink-muted">
                        <th scope="col" className="p-2 font-semibold">
                          地域・種別
                        </th>
                        <th scope="col" className="p-2 font-semibold">
                          最新月
                        </th>
                        <th
                          scope="col"
                          className="p-2 text-right font-semibold"
                        >
                          最新DI
                        </th>
                        <th
                          scope="col"
                          className="p-2 text-right font-semibold"
                        >
                          前月差
                        </th>
                        <th
                          scope="col"
                          className="p-2 text-right font-semibold"
                        >
                          過去5年の位置 / 件数
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-theme-border/60">
                      {watcherRowCells(
                        cabinetWatcher.data.current.national,
                        null,
                      )}
                      {watcherRowCells(
                        business.currentRegion,
                        business.currentRegionPercentile5y,
                      )}
                      {watcherRowCells(
                        cabinetWatcher.data.outlook.national,
                        null,
                      )}
                      {watcherRowCells(
                        business.outlookRegion,
                        business.outlookRegionPercentile5y,
                      )}
                    </tbody>
                  </table>
                </div>

                <MiniDualLineSvg
                  primary={business.currentRegion.points}
                  secondary={business.outlookRegion.points}
                  primaryLabel={`${business.regionLabel}・現状判断DI`}
                  secondaryLabel={`${business.regionLabel}・先行き判断DI`}
                  referenceY={50}
                  unit="DI"
                  caption="季節調整値・横ばい目安50"
                  ariaLabel={`景気ウォッチャー調査 ${business.regionLabel}の現状判断DIと先行き判断DIの推移`}
                />

                <p className="text-ink-muted">
                  {cabinetWatcher.data.source.note}{" "}
                  <a
                    href={cabinetWatcher.data.source.url}
                    rel="noopener"
                    className="font-medium text-accent hover:underline"
                  >
                    内閣府ページ →
                  </a>
                </p>
              </>
            )}
          </div>

          {/* CPI 品目 */}
          <div className="space-y-2.5 border-t border-theme-border/60 pt-4">
            <h3 className="text-sm font-bold">
              消費者物価指数（CPI・大きな買い物の関連品目）
            </h3>
            {!cpiItems.ok ? (
              <p className="text-ink-muted">取得できませんでした</p>
            ) : (
              <>
                {lineByGroup.get("purchase") && (
                  <p className="text-sm leading-relaxed">
                    {lineByGroup.get("purchase")!.text}
                  </p>
                )}
                <CpiTable items={cpiItems.data.items} />
                <p className="text-ink-muted">
                  {cpiItems.data.source.note}{" "}
                  <a
                    href={cpiItems.data.source.url}
                    rel="noopener"
                    className="font-medium text-accent hover:underline"
                  >
                    総務省統計局ページ →
                  </a>
                </p>
              </>
            )}
          </div>
        </div>
      </details>

      {/* 税と制度の期限 */}
      <details id="deadline" className="wg-card p-4 sm:p-5">
        <summary className="cursor-pointer text-sm font-bold hover:text-accent sm:text-base">
          税と制度の期限
          <span className="ml-2 text-xs font-normal text-ink-muted">
            確定申告の日付と、日付を載せていない制度（確認日：
            {DEADLINES_CHECKED_AT}）
          </span>
        </summary>
        <div className="mt-4 space-y-4 text-xs">
          <div className="space-y-2">
            <h3 className="text-sm font-bold">公式で確認できた期限</h3>
            {deadline.verified.map((item) => (
              <div
                key={item.id}
                className="space-y-1.5 rounded-lg border border-theme-border bg-theme-subtle/40 p-3"
              >
                <p className="text-sm font-semibold">{deadline.status.text}</p>
                <p className="text-ink-muted">
                  {item.summary}（確認日：{item.checkedAt}）
                </p>
                <div className="flex flex-wrap gap-3">
                  {item.sources.map((s) => (
                    <a
                      key={s.url}
                      href={s.url}
                      rel="noopener"
                      className="font-medium text-accent hover:underline"
                    >
                      {s.label} →
                    </a>
                  ))}
                </div>
              </div>
            ))}
          </div>

          <div className="space-y-1.5">
            <h3 className="text-sm font-bold">
              日付を載せていない制度（公式の入口リンク）
            </h3>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] border-collapse text-xs">
                <thead>
                  <tr className="border-b border-theme-border text-left text-ink-muted">
                    <th scope="col" className="p-2 font-semibold">
                      項目
                    </th>
                    <th scope="col" className="p-2 font-semibold">
                      載せない理由
                    </th>
                    <th scope="col" className="p-2 font-semibold">
                      公式の入口
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-theme-border/60">
                  {deadline.notShown.map((ns) => (
                    <tr key={ns.id}>
                      <th
                        scope="row"
                        className="whitespace-nowrap p-2 text-left font-semibold align-top"
                      >
                        {ns.name}
                      </th>
                      <td className="p-2 leading-relaxed text-ink-muted align-top">
                        <div>{ns.reasonNotShown}</div>
                        <div className="mt-0.5">{ns.officialFact}</div>
                      </td>
                      <td className="whitespace-nowrap p-2 align-top">
                        {ns.sources.map((s) => (
                          <div key={s.url}>
                            <a
                              href={s.url}
                              rel="noopener"
                              className="font-medium text-accent hover:underline"
                            >
                              {s.label} →
                            </a>
                          </div>
                        ))}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </details>

      {/* 使っていない情報源 */}
      <details id="unused" className="wg-card p-4 sm:p-5">
        <summary className="cursor-pointer text-sm font-bold hover:text-accent sm:text-base">
          使っていない情報源
          <span className="ml-2 text-xs font-normal text-ink-muted">
            自動取得の対象外とした公的・準公的データと公式リンク
          </span>
        </summary>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[640px] border-collapse text-xs">
            <thead>
              <tr className="border-b border-theme-border text-left text-ink-muted">
                <th scope="col" className="p-2 font-semibold">
                  項目
                </th>
                <th scope="col" className="p-2 font-semibold">
                  提供元
                </th>
                <th scope="col" className="p-2 font-semibold">
                  載せていない理由
                </th>
                <th scope="col" className="p-2 font-semibold">
                  公式URL
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-theme-border/60">
              {UNUSED_DECISION_SOURCES.map((src) => (
                <tr key={src.url}>
                  <th
                    scope="row"
                    className="whitespace-nowrap p-2 text-left font-semibold align-top"
                  >
                    {src.name}
                  </th>
                  <td className="whitespace-nowrap p-2 text-ink-muted align-top">
                    {src.provider}
                  </td>
                  <td className="p-2 leading-relaxed text-ink-muted align-top">
                    {src.reason}
                  </td>
                  <td className="whitespace-nowrap p-2 align-top">
                    <a
                      href={src.url}
                      rel="noopener"
                      className="font-medium text-accent hover:underline"
                    >
                      公式ページ →
                    </a>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </>
  );
}
