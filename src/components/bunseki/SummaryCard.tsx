import Link from "next/link";
import type {
  BuildDecisionLinesResult,
  DecisionLine,
} from "@/lib/bunseki/decisionLines";
import type {
  CorrelationHighlight,
  UpcomingEventHighlight,
} from "@/lib/bunseki/highlights";
import type { ResolvedRegion } from "@/lib/bunseki/region";
import {
  RANGES,
  type RangeKey,
  type TimelineSeriesId,
} from "@/lib/bunseki/timeline";
import type { TodaySpotlight } from "@/lib/bunseki/todaySpotlight";
import { PREFECTURES } from "@/lib/todayWeather/prefectures";

interface SummaryCardProps {
  range: RangeKey;
  selected: readonly TimelineSeriesId[];
  region: ResolvedRegion;
  today: TodaySpotlight;
  correlations: readonly CorrelationHighlight[];
  allSeriesFailed: boolean;
  upcoming: readonly UpcomingEventHighlight[];
  decision: BuildDecisionLinesResult;
}

const RANGE_KEYS: readonly RangeKey[] = ["3m", "1y", "5y"];

function rangeHref(
  range: RangeKey,
  selected: readonly TimelineSeriesId[],
  queryPref?: number,
): string {
  const prefPart = queryPref !== undefined ? `&pref=${queryPref}` : "";
  return `/bunseki?range=${range}&s=${selected.join(",")}${prefPart}`;
}

function regionHeadingText(region: ResolvedRegion): string {
  if (region.source === "registered")
    return `地域：${region.prefName}（登録地）`;
  if (region.source === "query") return `地域：${region.prefName}（?pref）`;
  return `地域：${region.prefName}（既定）`;
}

function upcomingRowTone(
  verdict: UpcomingEventHighlight["past"]["verdict"],
): string {
  if (verdict === "補正後も差あり") {
    return "font-semibold text-theme-gold";
  }
  if (verdict === "差ははっきりしない" || verdict === "件数不足") {
    return "text-ink-muted";
  }
  return "text-ink";
}

function decisionRowTone(line: DecisionLine): string {
  return line.muted ? "text-ink-muted" : "text-ink";
}

export function SummaryCard({
  range,
  selected,
  region,
  today,
  correlations,
  allSeriesFailed,
  upcoming,
  decision,
}: SummaryCardProps) {
  const rangeLabel = RANGES[range].label;
  const queryPref = region.source === "query" ? region.prefCode : undefined;
  const visibleCorrelations = correlations.slice(0, 3);
  const visibleUpcoming = upcoming.slice(0, 3);
  const visibleDecisions = decision.lines.slice(0, 7);

  return (
    <section
      id="summary"
      aria-labelledby="summary-heading"
      className="wg-card space-y-2 p-3 sm:space-y-3 sm:p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1
          id="summary-heading"
          className="text-base font-bold tracking-tight sm:text-xl"
        >
          いまの要点
        </h1>
        <div className="flex flex-wrap items-center gap-1.5">
          {RANGE_KEYS.map((key) => {
            const active = key === range;
            return (
              <Link
                key={key}
                href={rangeHref(key, selected, queryPref)}
                aria-current={active ? "page" : undefined}
                className={
                  active
                    ? "rounded-full border border-accent bg-accent px-2.5 py-0.5 text-xs font-semibold text-white"
                    : "rounded-full border border-theme-border bg-theme-subtle px-2.5 py-0.5 text-xs font-medium text-accent hover:border-accent"
                }
              >
                {RANGES[key].label}
              </Link>
            );
          })}
        </div>
      </div>

      {/* ① 注記（1か所のみ） */}
      <p className="text-xs leading-snug text-ink-muted">
        暦・方位・占星術は占い上の目安／市場・統計は投資助言ではありません／相関は因果ではありません
      </p>

      {/* ② 今日 */}
      <div className="space-y-1 border-t border-theme-border/60 pt-1.5 sm:pt-2">
        <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <h2 className="text-xs font-bold text-accent">今日</h2>
            <span className="text-xs font-medium text-ink">
              {regionHeadingText(region)}
            </span>
          </div>
          {region.source === "registered" ? (
            <span className="text-xs text-ink-muted">
              プロフィールの登録地を使っています{" "}
              <Link
                href="/profile"
                className="font-medium text-accent hover:underline"
              >
                生年月日と場所を登録
              </Link>
            </span>
          ) : (
            <form
              method="get"
              action="/bunseki"
              className="flex flex-wrap items-center gap-1.5 text-xs"
            >
              <select
                name="pref"
                aria-label="地域を選ぶ"
                defaultValue={String(region.prefCode)}
                className="max-w-[8.5rem] rounded border border-theme-border bg-theme-subtle px-1.5 py-0.5 text-xs text-ink"
              >
                {PREFECTURES.map((p) => (
                  <option key={p.code} value={String(p.code)}>
                    {p.name}
                  </option>
                ))}
              </select>
              <input type="hidden" name="range" value={range} />
              <input type="hidden" name="s" value={selected.join(",")} />
              <button
                type="submit"
                className="rounded border border-accent bg-accent/10 px-2 py-0.5 text-xs font-medium text-accent hover:bg-accent/20"
              >
                切り替える
              </button>
            </form>
          )}
        </div>
        <ul className="space-y-0.5 sm:space-y-1">
          <li
            className={`grid grid-cols-[4rem_minmax(0,1fr)_auto] items-baseline gap-x-2 ${today.weatherFailed ? "text-ink-muted" : "text-ink"}`}
          >
            <span className="whitespace-nowrap text-xs font-semibold text-accent">
              天気
            </span>
            <span className="text-[13px] leading-snug">
              {today.weatherText}
            </span>
            <a
              href="#weather"
              className="shrink-0 text-xs font-medium text-accent hover:underline"
            >
              詳細↓
            </a>
          </li>
          <li
            className={`grid grid-cols-[4rem_minmax(0,1fr)_auto] items-baseline gap-x-2 ${today.directionFailed ? "text-ink-muted" : "text-ink"}`}
          >
            <span className="whitespace-nowrap text-xs font-semibold text-accent">
              方位
            </span>
            <span className="text-[13px] leading-snug">
              {today.directionText}
              {today.needsProfileForDirection && (
                <>
                  {" "}
                  <Link
                    href="/profile"
                    className="font-medium text-accent hover:underline"
                  >
                    登録
                  </Link>
                </>
              )}
            </span>
            <a
              href="#calendar"
              className="shrink-0 text-xs font-medium text-accent hover:underline"
            >
              詳細↓
            </a>
          </li>
        </ul>
      </div>

      {/* ③ 次に決める時期 */}
      <div className="space-y-1 border-t border-theme-border/60 pt-1.5 sm:pt-2">
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="text-xs font-bold text-accent">次に決める時期</h2>
          <a
            href="#move"
            className="shrink-0 text-xs font-medium text-accent hover:underline"
          >
            詳細↓
          </a>
        </div>
        {visibleDecisions.length > 0 && (
          <ul className="space-y-0.5 sm:space-y-1">
            {visibleDecisions.map((line) => (
              <li
                key={line.id}
                className={`grid grid-cols-[4rem_minmax(0,1fr)] items-baseline gap-x-2 ${decisionRowTone(line)}`}
              >
                <span className="whitespace-nowrap text-xs font-semibold text-accent">
                  {line.cardLabel}
                </span>
                <span className="text-[13px] leading-snug">{line.short}</span>
              </li>
            ))}
          </ul>
        )}
        {decision.failed.length > 0 && (
          <p className="text-xs leading-snug text-ink-muted">
            {decision.failed.map((f) => f.label).join("・")}
            ：取得できませんでした
          </p>
        )}
      </div>

      {/* ④ いま目立つ関係 */}
      <div className="space-y-1 border-t border-theme-border/60 pt-1.5 sm:pt-2">
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="text-xs font-bold text-accent">
            いま目立つ関係（過去の傾向・{rangeLabel}）
          </h2>
          <a
            href="#correlation"
            className="shrink-0 text-xs font-medium text-accent hover:underline"
          >
            詳細↓
          </a>
        </div>
        {allSeriesFailed ? (
          <p className="text-[13px] leading-snug text-ink-muted">
            取得できませんでした
          </p>
        ) : visibleCorrelations.length === 0 ? (
          <p className="text-[13px] leading-snug text-ink-muted">
            目立つ関係はありません
          </p>
        ) : (
          <ul className="space-y-1 sm:space-y-1.5">
            {visibleCorrelations.map((item) => (
              <li
                key={`${item.a}-${item.b}`}
                className="text-[13px] leading-snug"
              >
                <p>
                  {item.pairLabel}：{item.relation}
                </p>
                <p className="text-xs text-ink-muted">{item.life}</p>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* ⑤ 次に来るイベント */}
      <div className="space-y-1 border-t border-theme-border/60 pt-1.5 sm:pt-2">
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="text-xs font-bold text-accent">
            次に来るイベント（ドル円の過去5年）
          </h2>
          <a
            href="#events"
            className="shrink-0 text-xs font-medium text-accent hover:underline"
          >
            詳細↓
          </a>
        </div>
        {visibleUpcoming.length === 0 ? (
          <p className="text-[13px] leading-snug text-ink-muted">
            該当するイベントはありません
          </p>
        ) : (
          <ul className="space-y-0.5 sm:space-y-1">
            {visibleUpcoming.map((ev) => (
              <li
                key={`${ev.eventId}-${ev.start}`}
                className={`text-[13px] leading-snug ${upcomingRowTone(ev.past.verdict)}`}
              >
                {ev.short}
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
