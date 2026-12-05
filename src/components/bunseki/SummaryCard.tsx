import Link from "next/link";
import type {
  BuildDecisionLinesResult,
  DecisionLine,
} from "@/lib/bunseki/decisionLines";
import type {
  CorrelationHighlight,
  UpcomingEventHighlight,
} from "@/lib/bunseki/highlights";
import {
  RANGES,
  type RangeKey,
  type TimelineSeriesId,
} from "@/lib/bunseki/timeline";

interface SummaryCardProps {
  range: RangeKey;
  selected: readonly TimelineSeriesId[];
  correlations: readonly CorrelationHighlight[];
  allSeriesFailed: boolean;
  upcoming: readonly UpcomingEventHighlight[];
  decision: BuildDecisionLinesResult;
}

const RANGE_KEYS: readonly RangeKey[] = ["3m", "1y", "5y"];

function rangeHref(
  range: RangeKey,
  selected: readonly TimelineSeriesId[],
): string {
  return `/bunseki?range=${range}&s=${selected.join(",")}`;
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
  correlations,
  allSeriesFailed,
  upcoming,
  decision,
}: SummaryCardProps) {
  const rangeLabel = RANGES[range].label;
  const visibleCorrelations = correlations.slice(0, 3);
  const visibleUpcoming = upcoming.slice(0, 3);
  const visibleDecisions = decision.lines.slice(0, 7);

  return (
    <section
      id="summary"
      aria-labelledby="summary-heading"
      className="wg-card space-y-2.5 p-3.5 sm:space-y-3 sm:p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1
          id="summary-heading"
          className="text-lg font-bold tracking-tight sm:text-xl"
        >
          いまの要点
        </h1>
        <div className="flex flex-wrap items-center gap-1.5">
          {RANGE_KEYS.map((key) => {
            const active = key === range;
            return (
              <Link
                key={key}
                href={rangeHref(key, selected)}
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
        しるべより：暦・星の動きは占い上の目安、市場の数字は過去の傾向で、投資助言ではありません。相関は因果ではありません。
      </p>

      {/* ② いま目立つ相関 */}
      <div className="space-y-1 border-t border-theme-border/60 pt-2">
        <h2 className="text-xs font-bold text-accent">
          いま目立つ相関（{rangeLabel}）
        </h2>
        {allSeriesFailed ? (
          <p className="text-sm leading-snug text-ink-muted">
            取得できませんでした
          </p>
        ) : visibleCorrelations.length === 0 ? (
          <p className="text-sm leading-snug text-ink-muted">
            目立つ相関はありません
          </p>
        ) : (
          <ul className="space-y-1">
            {visibleCorrelations.map((item) => (
              <li
                key={`${item.a}-${item.b}`}
                className="flex items-baseline justify-between gap-2 text-sm leading-snug"
              >
                <span className="min-w-0">{item.text}</span>
                <a
                  href="#correlation"
                  className="shrink-0 text-xs font-medium text-accent hover:underline"
                >
                  詳細
                </a>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* ③ 次に来るイベント */}
      <div className="space-y-1 border-t border-theme-border/60 pt-2">
        <h2 className="text-xs font-bold text-accent">次に来るイベント</h2>
        {visibleUpcoming.length === 0 ? (
          <p className="text-sm leading-snug text-ink-muted">
            該当するイベントはありません
          </p>
        ) : (
          <ul className="space-y-1">
            {visibleUpcoming.map((ev) => (
              <li
                key={`${ev.eventId}-${ev.start}`}
                className={`flex items-baseline justify-between gap-2 text-sm leading-snug ${upcomingRowTone(ev.past.verdict)}`}
              >
                <span className="min-w-0">{ev.text}</span>
                <a
                  href="#events"
                  className="shrink-0 text-xs font-medium text-accent hover:underline"
                >
                  詳細
                </a>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* ④ 次に決める時期 */}
      <div className="space-y-1 border-t border-theme-border/60 pt-2">
        <h2 className="text-xs font-bold text-accent">次に決める時期</h2>
        {visibleDecisions.length > 0 && (
          <ul className="space-y-1">
            {visibleDecisions.map((line) => (
              <li
                key={line.id}
                className={`flex items-baseline justify-between gap-2 text-sm leading-snug ${decisionRowTone(line)}`}
              >
                <span className="min-w-0">
                  <span className="mr-1.5 inline-block rounded border border-theme-border bg-theme-subtle px-1.5 py-0.5 text-xs font-semibold text-accent">
                    {line.title}
                  </span>
                  <span>{line.short}</span>
                </span>
                <a
                  href={line.detailAnchor}
                  className="shrink-0 text-xs font-medium text-accent hover:underline"
                >
                  詳細
                </a>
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
    </section>
  );
}
