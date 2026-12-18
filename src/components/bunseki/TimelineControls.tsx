import { BunsekiQueryButton } from "@/components/bunseki/BunsekiQueryButton";
import type { Tf } from "@/lib/bunseki/chart";
import {
  buildQueryHref,
  RANGES,
  TIMELINE_SERIES,
  toggleSeriesHref,
  type RangeKey,
  type TimelineSeriesDef,
  type TimelineSeriesId,
} from "@/lib/bunseki/timeline";

interface TimelineControlsProps {
  range: RangeKey;
  tf?: Tf;
  stl?: boolean;
  selected: readonly TimelineSeriesId[];
  series?: readonly TimelineSeriesDef[];
  queryPref?: number;
}

const RANGE_KEYS: readonly RangeKey[] = ["3m", "1y", "5y"];

export function TimelineControls({
  range,
  tf,
  stl,
  selected,
  series = TIMELINE_SERIES,
  queryPref,
}: TimelineControlsProps) {
  const selectedSet = new Set<TimelineSeriesId>(selected);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-semibold text-ink-muted">表示期間：</span>
        {RANGE_KEYS.map((key) => {
          const active = key === range;
          return (
            <BunsekiQueryButton
              key={key}
              href={buildQueryHref(key, selected, queryPref, tf, stl)}
              aria-current={active ? "page" : undefined}
              className={
                active
                  ? "rounded-full border border-accent bg-accent px-3 py-1 text-xs font-semibold text-on-accent"
                  : "rounded-full border border-theme-border bg-theme-subtle px-3 py-1 text-xs font-medium text-accent hover:border-accent"
              }
            >
              {RANGES[key].label}
            </BunsekiQueryButton>
          );
        })}
      </div>

      <div className="space-y-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold text-ink-muted">
            表示する系列：
          </span>
          {series.map((def) => {
            const active = selectedSet.has(def.id);
            return (
              <BunsekiQueryButton
                key={def.id}
                href={toggleSeriesHref(
                  { range, selected, pref: queryPref, tf, stl },
                  def.id,
                )}
                aria-pressed={active}
                className={
                  active
                    ? "rounded-full border border-accent bg-accent/15 px-3 py-1 text-xs font-semibold text-accent"
                    : "rounded-full border border-theme-border px-3 py-1 text-xs font-medium text-ink-muted hover:border-accent hover:text-accent"
                }
              >
                {def.label}
              </BunsekiQueryButton>
            );
          })}
        </div>
        <p className="text-xs text-ink-muted">
          ボタンで系列を足し引きできます（最低1系列が残ります）。
        </p>
      </div>
    </div>
  );
}
