"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import type {
  HomeDigestIndicator,
  HomeDigestRange,
} from "@/lib/home/todayDigest";
import { MoneyFlowHomeMini } from "@/components/bunseki/MoneyFlowDashboard";

const RANGE_DAYS: Record<HomeDigestRange, number> = {
  "1m": 31,
  "3m": 92,
  "1y": 370,
};

const RANGE_LABEL: Record<HomeDigestRange, string> = {
  "1m": "1か月",
  "3m": "3か月",
  "1y": "1年",
};

function rangeFrom(latest: string, range: HomeDigestRange): string {
  const date = new Date(`${latest}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() - RANGE_DAYS[range]);
  return date.toISOString().slice(0, 10);
}

function visiblePoints(
  item: HomeDigestIndicator,
  range: HomeDigestRange,
): HomeDigestIndicator["points"] {
  const latest = item.points.at(-1)?.date;
  if (!latest) return [];
  const from = rangeFrom(latest, range);
  return item.points.filter((point) => point.date >= from);
}

function trendOf(points: HomeDigestIndicator["points"]): {
  arrow: "↗" | "↘" | "→";
  label: string;
  tone: string;
} {
  if (points.length < 2) {
    return { arrow: "→", label: "比較なし", tone: "text-ink-muted" };
  }
  const first = points[0].value;
  const last = points[points.length - 1].value;
  const tolerance = Math.max(Math.abs(first), 1) * 0.001;
  if (last > first + tolerance) {
    return { arrow: "↗", label: "上向き", tone: "text-accent" };
  }
  if (last < first - tolerance) {
    return {
      arrow: "↘",
      label: "下向き",
      tone: "text-amber-800 dark:text-[#D8B76E]",
    };
  }
  return { arrow: "→", label: "横ばい", tone: "text-ink-muted" };
}

function Sparkline({
  points,
  label,
}: {
  points: HomeDigestIndicator["points"];
  label: string;
}) {
  if (points.length < 2) {
    return (
      <span className="flex h-7 items-center text-xs md:text-[10px] text-ink-muted">
        観測不足
      </span>
    );
  }
  const values = points.map((point) => point.value);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const path = points
    .map((point, index) => {
      const x = (index / (points.length - 1)) * 100;
      const y = 25 - ((point.value - min) / span) * 22;
      return `${index === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
  return (
    <svg
      viewBox="0 0 100 28"
      role="img"
      aria-label={`${label}の短い折れ線`}
      preserveAspectRatio="none"
      className="h-7 w-full min-w-16"
    >
      <path
        d={path}
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        vectorEffect="non-scaling-stroke"
        className="text-accent dark:text-[#D8B76E]"
      />
    </svg>
  );
}

function observationLabel(item: HomeDigestIndicator): string {
  if (!item.observedAt) return "欠測";
  if (item.frequency === "monthly")
    return `観測月 ${item.observedAt.slice(0, 7)}`;
  return `観測 ${item.observedAt.slice(5).replace("-", "/")}`;
}

export function EconomicDecisionGrid({
  indicators,
}: {
  indicators: readonly HomeDigestIndicator[];
}) {
  const [range, setRange] = useState<HomeDigestRange>("3m");
  const [selectedId, setSelectedId] = useState(indicators[0]?.id ?? "usdjpy");
  const selected =
    indicators.find((item) => item.id === selectedId) ?? indicators[0];
  const selectedPoints = useMemo(
    () => (selected ? visiblePoints(selected, range) : []),
    [range, selected],
  );
  const selectedTrend = trendOf(selectedPoints);

  return (
    <div className="mt-2 space-y-2" data-shirube-avoid>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-semibold text-ink-muted">
          項目・最新値・動きを同じ期間で比較
        </p>
        <div
          role="group"
          aria-label="一覧の表示期間"
          className="inline-flex rounded-lg border border-theme-border bg-theme-surface p-0.5"
        >
          {(Object.keys(RANGE_LABEL) as HomeDigestRange[]).map((key) => (
            <button
              key={key}
              type="button"
              aria-pressed={range === key}
              onClick={() => setRange(key)}
              className={`min-h-7 rounded-md px-2 text-xs font-semibold transition-colors ${
                range === key
                  ? "bg-accent text-white dark:bg-[#D8B76E] dark:text-[#0B1222]"
                  : "text-ink-muted hover:text-ink"
              }`}
            >
              {RANGE_LABEL[key]}
            </button>
          ))}
        </div>
      </div>

      <div className="grid min-w-0 grid-cols-1 gap-px overflow-hidden rounded-xl border border-theme-border bg-theme-border md:grid-flow-col md:grid-cols-2 md:grid-rows-4">
        {indicators.map((item) => {
          const points = visiblePoints(item, range);
          const trend = trendOf(points);
          const active = selected?.id === item.id;
          return (
            <button
              key={item.id}
              type="button"
              aria-pressed={active}
              onClick={() => setSelectedId(item.id)}
              className={`grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-1.5 gap-y-0.5 bg-background px-2.5 py-2 text-left focus-visible:z-10 focus-visible:outline-2 focus-visible:outline-accent ${
                active ? "shadow-[inset_3px_0_0_var(--wg-gold-decor)]" : ""
              }`}
            >
              <span className="min-w-0">
                <span className="block truncate text-xs font-bold text-ink">
                  {item.label}
                </span>
                <span className="block truncate text-xs md:text-[10px] text-ink-muted">
                  {item.subLabel ?? observationLabel(item)}
                </span>
              </span>
              <span className="min-w-0">
                <span className="block truncate font-mono text-xs font-bold tabular-nums text-ink">
                  {item.valueText}
                </span>
                {/* 観測日は省略しない。月次の年月が「2026-0…」で切れていた。
                    狭いときは左の項目名の側が先に縮む。 */}
                <span className="block whitespace-nowrap text-xs md:text-[10px] text-ink-muted">
                  {observationLabel(item)}
                </span>
              </span>
              <Sparkline points={points} label={item.label} />
              <span
                className={`whitespace-nowrap text-right text-xs font-bold ${trend.tone}`}
              >
                <span aria-hidden="true" className="mr-0.5 text-base">
                  {trend.arrow}
                </span>
                {trend.label}
              </span>
            </button>
          );
        })}
      </div>

      {selected ? (
        <div className="rounded-xl border border-theme-gold/60 bg-theme-gold-soft/40 px-3 py-2">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
            <p className="text-sm font-bold text-ink">
              {selected.label}
              <span className={`ml-2 text-xs ${selectedTrend.tone}`}>
                {RANGE_LABEL[range]}で{selectedTrend.arrow}
                {selectedTrend.label}
              </span>
            </p>
            <Link
              href={selected.detailHref}
              prefetch={false}
              className="text-xs font-semibold text-accent hover:underline dark:text-[#D8B76E]"
            >
              詳しい分析を見る →
            </Link>
          </div>
          <p className="mt-1 text-xs leading-relaxed text-ink">
            {selected.reason}
          </p>
          {selected.missing ? (
            <p className="mt-1 text-xs font-semibold text-ink-muted">
              欠測：取得できない値は推測で補っていません。
            </p>
          ) : null}
        </div>
      ) : null}
      <MoneyFlowHomeMini />
    </div>
  );
}
