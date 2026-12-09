import Link from "next/link";
import { HeroTimeline } from "@/components/bunseki/HeroTimeline";
import { HourlyBand } from "@/components/bunseki/HourlyBand";
import { ThermometerGauge } from "@/components/bunseki/ThermometerGauge";
import { TF_LABEL, TF_ORDER, type Tf } from "@/lib/bunseki/chart";
import type {
  BuildDecisionLinesResult,
  DecisionLine,
} from "@/lib/bunseki/decisionLines";
import { HERO_NOTE, type BuildHeroRowsResult } from "@/lib/bunseki/hero";
import type {
  BuildHourSlotsResult,
  TodayHourlyData,
} from "@/lib/bunseki/hourly";
import type { ResolvedRegion } from "@/lib/bunseki/region";
import type { ThermometerResult } from "@/lib/bunseki/thermo";
import {
  RANGES,
  type RangeKey,
  type TimelineSeriesId,
} from "@/lib/bunseki/timeline";
import type { TodaySpotlight } from "@/lib/bunseki/todaySpotlight";
import { PREFECTURES } from "@/lib/todayWeather/prefectures";

interface SummaryCardProps {
  range: RangeKey;
  tf?: Tf;
  stl?: boolean;
  selected: readonly TimelineSeriesId[];
  region: ResolvedRegion;
  hero: BuildHeroRowsResult;
  thermometer?: ThermometerResult | null;
  thermometerFailed?: boolean;
  weatherSky?: string | null;
  hourly?: TodayHourlyData | null;
  hourlyJikiban?: BuildHourSlotsResult | null;
  today: TodaySpotlight;
  decision: BuildDecisionLinesResult;
}

const RANGE_KEYS: readonly RangeKey[] = ["3m", "1y", "5y"];

function rangeHref(
  range: RangeKey,
  selected: readonly TimelineSeriesId[],
  queryPref?: number,
  tf?: Tf,
  stl?: boolean,
): string {
  const prefPart = queryPref !== undefined ? `&pref=${queryPref}` : "";
  const tfPart = tf && tf !== "d" ? `&tf=${tf}` : "";
  const stlPart = stl ? "&stl=1" : "";
  return `/bunseki?range=${range}&s=${selected.join(",")}${prefPart}${tfPart}${stlPart}`;
}

function tfHref(
  range: RangeKey,
  selected: readonly TimelineSeriesId[],
  tf: Tf,
  queryPref?: number,
  stl?: boolean,
): string {
  const prefPart = queryPref !== undefined ? `&pref=${queryPref}` : "";
  const stlPart = stl ? "&stl=1" : "";
  return `/bunseki?range=${range}&s=${selected.join(",")}${prefPart}&tf=${tf}${stlPart}`;
}

function stlToggleHref(
  range: RangeKey,
  selected: readonly TimelineSeriesId[],
  nextStl: boolean,
  queryPref?: number,
  tf?: Tf,
): string {
  return rangeHref(range, selected, queryPref, tf, nextStl);
}

function regionHeadingText(region: ResolvedRegion): string {
  if (region.source === "registered")
    return `地域：${region.prefName}（登録地）`;
  if (region.source === "query") return `地域：${region.prefName}（?pref）`;
  return `地域：${region.prefName}（既定）`;
}

function decisionRowTone(line: DecisionLine): string {
  return line.muted ? "text-ink-muted" : "text-ink";
}

/**
 * 最初の画面には統計の％値（前年比◯%など）を出さないため、
 * 買い物・不動産の短縮文から括弧書きの％統計値だけを取り除く。
 * （長期金利 1.07% など今日の値そのものは残す）
 */
function sanitizeDecisionShort(line: DecisionLine): string {
  if (line.id === "purchase" || line.id === "estate") {
    return line.short.replace(/（(?:前年比)?[−+]?\d+(?:\.\d+)?%+\s*）/g, "");
  }
  return line.short;
}

export function SummaryCard({
  range,
  tf = "d",
  stl = false,
  selected,
  region,
  hero,
  thermometer = null,
  thermometerFailed = false,
  weatherSky,
  hourly = null,
  hourlyJikiban = null,
  today,
  decision,
}: SummaryCardProps) {
  const queryPref = region.source === "query" ? region.prefCode : undefined;
  const visibleDecisions = decision.lines.slice(0, 5);
  const nextStlHref = stlToggleHref(range, selected, !stl, queryPref, tf);

  return (
    <section
      id="summary"
      aria-labelledby="summary-heading"
      className="wg-card min-w-0 space-y-1 overflow-x-hidden p-2 sm:space-y-1 sm:px-3.5 sm:py-2"
    >
      <div className="flex flex-wrap items-center justify-between gap-x-2.5 gap-y-1 md:flex-nowrap">
        <h1
          id="summary-heading"
          className="order-1 shrink-0 text-base font-bold tracking-tight sm:text-lg"
        >
          いまの要点
        </h1>
        <div className="order-2 w-full min-w-0 md:order-3 md:w-auto md:shrink-0">
          <ThermometerGauge
            thermometer={thermometer}
            failed={thermometerFailed}
          />
        </div>
        <div className="order-3 flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1 md:order-2">
          <div
            role="group"
            aria-label="表示期間"
            className="flex flex-wrap items-center gap-1"
          >
            {RANGE_KEYS.map((key) => {
              const active = key === range;
              return (
                <Link
                  key={key}
                  href={rangeHref(key, selected, queryPref, tf, stl)}
                  aria-current={active ? "page" : undefined}
                  className={
                    active
                      ? "inline-flex min-h-[28px] items-center rounded-full border border-accent bg-accent px-2.5 py-0.5 text-xs font-semibold text-white"
                      : "inline-flex min-h-[28px] items-center rounded-full border border-theme-border bg-theme-subtle px-2.5 py-0.5 text-xs font-medium text-accent hover:border-accent"
                  }
                >
                  {RANGES[key].label}
                </Link>
              );
            })}
          </div>
          <nav
            aria-label="足の切り替え"
            data-hero-tf-switcher="true"
            className="flex flex-wrap items-center gap-1"
          >
            {TF_ORDER.map((key, idx) => {
              const active = key === tf;
              return (
                <span key={key} className="inline-flex items-center gap-1">
                  {idx > 0 && (
                    <span
                      aria-hidden="true"
                      className="text-xs text-ink-muted/60"
                    >
                      ｜
                    </span>
                  )}
                  <Link
                    href={tfHref(range, selected, key, queryPref, stl)}
                    aria-current={active ? "true" : undefined}
                    data-tf-option={key}
                    className={
                      active
                        ? "inline-flex min-h-[28px] items-center rounded-full border border-accent bg-accent px-2.5 py-0.5 text-xs font-semibold text-white"
                        : "inline-flex min-h-[28px] items-center rounded-full border border-theme-border bg-theme-subtle px-2.5 py-0.5 text-xs font-medium text-accent hover:border-accent"
                    }
                  >
                    {TF_LABEL[key]}
                  </Link>
                </span>
              );
            })}
          </nav>
        </div>
      </div>

      {/* 主役：横に1本通った共通の時間軸 ＋ 直下に今日の時間足の帯（凡例・注記の前） */}
      <HeroTimeline
        axis={hero.axis}
        rows={hero.rows}
        weatherSky={weatherSky}
        stlEnabled={stl}
        stlToggleHref={nextStlHref}
        afterRows={
          <div className="mt-0.5 min-w-0 border-t border-theme-border/45 pt-0.5">
            <HourlyBand
              hourly={hourly}
              jikiban={hourlyJikiban}
              cityLabel={region.city}
            />
          </div>
        }
      />

      {/* 注記（時間軸・凡例の直下に1回だけ） */}
      <p data-hero-note="true" className="text-xs leading-snug text-ink-muted">
        {HERO_NOTE}
      </p>

      {/* 方位の今日（天気は時間軸の行に入ったので重複させない） */}
      <div className="border-t border-theme-border/60 pt-1.5">
        <div
          className={`grid grid-cols-[4.5rem_minmax(0,1fr)_auto] items-baseline gap-x-2 ${today.directionFailed ? "text-ink-muted" : "text-ink"}`}
        >
          <span className="whitespace-nowrap text-xs font-bold text-accent">
            方位の今日
          </span>
          <span className="min-w-0 text-xs leading-snug sm:text-[13px]">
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
        </div>
      </div>

      {/*
        次に決める時期（最大5項目）。sm 以上は 1 行に収めて折り返さない。
        スマホ（390px。右に案内役の余白 52px があり、札の幅は約 318px）では
        1 行に収まらず、文の終わりの「あと6日」が「…」で切れていた
        （2026-12-09 に実測。4 行中 4 行が右端を越えていた）。いちばん
        要る数字が末尾にあるので、スマホだけ 2 行まで折り返す。
      */}
      <div className="space-y-0.5 border-t border-theme-border/60 pt-1.5">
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
          <ul className="space-y-0.5">
            {visibleDecisions.map((line) => {
              const shortText = sanitizeDecisionShort(line);
              return (
                <li
                  key={line.id}
                  className={`grid min-w-0 grid-cols-[4.5rem_minmax(0,1fr)] items-baseline gap-x-2 ${decisionRowTone(line)}`}
                >
                  <span className="whitespace-nowrap text-xs font-semibold text-accent">
                    {line.cardLabel}
                  </span>
                  <span
                    title={shortText}
                    className="line-clamp-2 text-xs leading-snug sm:line-clamp-none sm:truncate sm:whitespace-nowrap sm:text-[13px]"
                  >
                    {shortText}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
        {decision.failed.length > 0 && (
          <p className="truncate text-xs leading-snug text-ink-muted">
            {decision.failed.map((f) => f.label).join("・")}
            ：取得できませんでした
          </p>
        )}
      </div>

      {/* 地域の切り替えフォーム */}
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 border-t border-theme-border/60 pt-1.5">
        <span className="text-xs font-medium text-ink">
          {regionHeadingText(region)}
        </span>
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
            {tf !== "d" && <input type="hidden" name="tf" value={tf} />}
            {stl && <input type="hidden" name="stl" value="1" />}
            <button
              type="submit"
              className="rounded border border-accent bg-accent/10 px-2 py-0.5 text-xs font-medium text-accent hover:bg-accent/20"
            >
              切り替える
            </button>
          </form>
        )}
      </div>
    </section>
  );
}
