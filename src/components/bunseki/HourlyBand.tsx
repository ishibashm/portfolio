import {
  JIKIBAN_COMMON_ONLY_NOTE,
  JIKIBAN_NOTE,
  JIKIBAN_TONE_HEX,
  type BuildHourSlotsResult,
  type JikibanTone,
} from "@/lib/bunseki/hourly/jikiban";
import {
  JMA_HOURLY_FAIL_REASON,
  JMA_HOURLY_SOURCE,
  type HourlyObservation,
  type TodayHourlyData,
} from "@/lib/bunseki/hourly/jmaHourly";

export const HOURLY_SVG_WIDTH = 1000;
export const HOURLY_SVG_HEIGHT = 34;
export const HOURLY_JIKIBAN_BAND_HEIGHT = 4;
export const HOURLY_AXIS_TICKS = [0, 6, 12, 18, 24] as const;

const WEATHER_PLOT_BOTTOM = HOURLY_SVG_HEIGHT - HOURLY_JIKIBAN_BAND_HEIGHT - 1;
const TEMP_PAD_TOP = 3;
const TEMP_PAD_BOTTOM = 4;
const PRECIP_MAX_BAR_HEIGHT = 18;
const PRECIP_BAR_WIDTH = 14;

// 紺と金が基調。緑・赤は JIKIBAN_TONE_HEX による時盤の吉凶印だけに使用する。
const COLOR_NAVY = "#1e3a6e";
const COLOR_NAVY_LINE = "var(--wg-accent, #1e3a6e)";
const COLOR_GOLD = "#c9a54a";
const BG_PAST = "color-mix(in srgb, var(--wg-accent) 4%, transparent)";
const BG_FUTURE = "color-mix(in srgb, var(--wg-accent) 12%, transparent)";

export interface HourlyBandProps {
  /** 気象庁の毎時観測と府県予報。取得失敗時は null */
  readonly hourly: TodayHourlyData | null;
  /** 当日の時盤12コマ（本命星あり／なし） */
  readonly jikiban?: BuildHourSlotsResult | null;
  /** 左ラベルに添える都市名（省略時は hourly.city を使用） */
  readonly cityLabel?: string;
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

function fracToPct(frac: number): string {
  return `${(clamp01(frac) * 100).toFixed(2)}%`;
}

function hourToX(hour: number): number {
  return clamp01(hour / 24) * HOURLY_SVG_WIDTH;
}

function tickTranslateX(hour: number): string {
  if (hour <= 0) return "translateX(0%)";
  if (hour >= 24) return "translateX(-100%)";
  return "translateX(-50%)";
}

function formatJstHm(isoJst: string): string {
  if (isoJst.length >= 16) {
    return isoJst.slice(11, 16);
  }
  return isoJst;
}

function toneJapanese(tone: JikibanTone): string {
  if (tone === "good") return "吉";
  if (tone === "bad") return "凶";
  return "平";
}

function formatTemp(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return "気温—";
  return `${value.toFixed(1)}℃`;
}

function formatPrecip(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return "降水—";
  if (value === 0) return "降水なし";
  const text = Number.isInteger(value) ? String(value) : value.toFixed(1);
  return `降水${text}mm`;
}

function buildRightSummary(hourly: TodayHourlyData): {
  readonly nowText: string;
  readonly forecastText: string | null;
} {
  const observed = hourly.observations.filter((o) => o.hour <= hourly.nowHour);
  const latestObs: HourlyObservation | undefined =
    observed.length > 0 ? observed[observed.length - 1] : undefined;
  const displayHour =
    latestObs !== undefined
      ? latestObs.hour
      : Math.min(23, Math.max(0, Math.floor(hourly.nowHour)));

  const nowText = `いま ${displayHour}時／${formatTemp(latestObs?.temp ?? null)}／${formatPrecip(latestObs?.precipitation1h ?? null)}`;

  const forecastParts: string[] = [];
  if (
    hourly.forecast?.tempMax !== null &&
    hourly.forecast?.tempMax !== undefined
  ) {
    forecastParts.push(`最高予報 ${hourly.forecast.tempMax}℃`);
  }
  if (
    hourly.forecast?.tempMin !== null &&
    hourly.forecast?.tempMin !== undefined
  ) {
    forecastParts.push(`最低予報 ${hourly.forecast.tempMin}℃`);
  }

  return {
    nowText,
    forecastText: forecastParts.length > 0 ? forecastParts.join("／") : null,
  };
}

interface TempPlotShapes {
  readonly polylines: readonly string[];
  readonly singleDots: readonly { readonly hour: number; readonly y: number }[];
}

function buildObservedTempShapes(
  observations: readonly HourlyObservation[],
  nowHour: number,
): TempPlotShapes {
  const valid = observations.filter(
    (o) => o.hour <= nowHour && o.temp !== null && Number.isFinite(o.temp),
  );
  if (valid.length === 0) {
    return { polylines: [], singleDots: [] };
  }

  let min = Number.POSITIVE_INFINITY;
  let max = Number.NEGATIVE_INFINITY;
  for (const o of valid) {
    const v = o.temp as number;
    if (v < min) min = v;
    if (v > max) max = v;
  }

  const span = max - min;
  const pad = span > 0 ? Math.max(0.5, span * 0.12) : 2;
  const yMin = min - pad;
  const yMax = max + pad;
  const usable = WEATHER_PLOT_BOTTOM - TEMP_PAD_TOP - TEMP_PAD_BOTTOM;
  const valueToY = (v: number): number =>
    TEMP_PAD_TOP + ((yMax - v) / (yMax - yMin)) * usable;

  // 欠測や抜け時刻を補間せず、連続する毎正時だけを線で結ぶ
  const segments: HourlyObservation[][] = [];
  let current: HourlyObservation[] = [];
  let prevHour = -999;

  for (const o of valid) {
    if (current.length > 0 && o.hour !== prevHour + 1) {
      segments.push(current);
      current = [];
    }
    current.push(o);
    prevHour = o.hour;
  }
  if (current.length > 0) {
    segments.push(current);
  }

  const polylines: string[] = [];
  const singleDots: { hour: number; y: number }[] = [];

  for (const seg of segments) {
    if (seg.length >= 2) {
      polylines.push(
        seg
          .map(
            (pt) =>
              `${hourToX(pt.hour).toFixed(1)},${valueToY(pt.temp as number).toFixed(1)}`,
          )
          .join(" "),
      );
    } else if (seg.length === 1) {
      singleDots.push({
        hour: seg[0].hour,
        y: valueToY(seg[0].temp as number),
      });
    }
  }

  return { polylines, singleDots };
}

interface PrecipBar {
  readonly hour: number;
  readonly amount: number;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

function buildPrecipBars(
  observations: readonly HourlyObservation[],
  nowHour: number,
): PrecipBar[] {
  const positives = observations.filter(
    (o) =>
      o.hour <= nowHour &&
      o.precipitation1h !== null &&
      Number.isFinite(o.precipitation1h) &&
      o.precipitation1h > 0,
  );
  if (positives.length === 0) return [];

  const maxAmount = Math.max(
    10,
    ...positives.map((o) => o.precipitation1h as number),
  );

  return positives.map((o) => {
    const amount = o.precipitation1h as number;
    const height = Math.max(2, (amount / maxAmount) * PRECIP_MAX_BAR_HEIGHT);
    const center = hourToX(o.hour);
    const x = Math.max(
      0,
      Math.min(
        HOURLY_SVG_WIDTH - PRECIP_BAR_WIDTH,
        center - PRECIP_BAR_WIDTH / 2,
      ),
    );
    return {
      hour: o.hour,
      amount,
      x,
      y: WEATHER_PLOT_BOTTOM - height,
      width: PRECIP_BAR_WIDTH,
      height,
    };
  });
}

function popOpacity(pop: number): number {
  if (pop <= 0) return 0;
  return Number((0.08 + (Math.min(100, pop) / 100) * 0.34).toFixed(3));
}

export function HourlyBand({ hourly, jikiban, cityLabel }: HourlyBandProps) {
  if (!hourly) {
    return (
      <div
        data-hourly-band="true"
        data-hourly-failed="true"
        className="grid min-w-0 grid-cols-[auto_minmax(0,1fr)] items-center gap-x-2 py-0.5 md:grid-cols-[7.5rem_minmax(0,1fr)_9.25rem] xl:grid-cols-[7.5rem_minmax(0,1fr)_12.5rem]"
      >
        <div className="min-w-0 text-xs font-bold text-ink">今日の時間</div>
        <div className="min-w-0 text-xs text-ink-muted md:col-span-2">
          {JMA_HOURLY_FAIL_REASON}
        </div>
      </div>
    );
  }

  const nowFrac = clamp01(hourly.nowHour / 24);
  const nowPct = fracToPct(nowFrac);
  const futurePct = fracToPct(1 - nowFrac);
  const subLabel = cityLabel ?? hourly.city;
  const summary = buildRightSummary(hourly);
  const tempShapes = buildObservedTempShapes(
    hourly.observations,
    hourly.nowHour,
  );
  const precipBars = buildPrecipBars(hourly.observations, hourly.nowHour);
  const popBands = hourly.forecast?.pops ?? [];
  const hasPersonalStar = jikiban?.hasPersonalStar ?? false;

  return (
    <div data-hourly-band="true" className="min-w-0">
      <div className="grid min-w-0 grid-cols-[auto_minmax(0,1fr)] items-center gap-x-2 gap-y-0.5 py-0.5 md:grid-cols-[7.5rem_minmax(0,1fr)_9.25rem] xl:grid-cols-[7.5rem_minmax(0,1fr)_12.5rem] md:gap-y-0">
        {/* 左ラベル */}
        <div className="min-w-0 md:order-1">
          <div className="flex flex-wrap items-baseline gap-x-1 leading-tight">
            <span className="text-xs font-bold text-ink">今日の時間</span>
            {subLabel && (
              <span className="text-[10px] font-normal text-ink-muted">
                {subLabel}
              </span>
            )}
          </div>
        </div>

        {/* 右端：いま ◯時／気温／降水 ＋ 最高・最低予報の注記 */}
        <div className="min-w-0 text-right md:order-3">
          <div
            data-hourly-now-summary="true"
            className="text-[11px] font-semibold leading-tight text-ink"
          >
            {summary.nowText}
          </div>
          {summary.forecastText && (
            <div
              data-hourly-forecast-temp="true"
              className="text-[10px] leading-tight text-ink-muted"
            >
              {summary.forecastText}
            </div>
          )}
        </div>

        {/* 中央：0〜24時の描画域＋目盛り */}
        <div className="col-span-2 min-w-0 md:order-2 md:col-span-1">
          <div
            data-hourly-plot="true"
            className="relative w-full overflow-hidden rounded"
            style={{ height: `${HOURLY_SVG_HEIGHT}px` }}
          >
            {/* 過去・これから背景 */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 left-0"
              style={{ width: nowPct, backgroundColor: BG_PAST }}
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0"
              style={{
                left: nowPct,
                width: futurePct,
                backgroundColor: BG_FUTURE,
              }}
            />

            {/* サーバー描画 SVG（気温実測線・降水バー・降水確率帯） */}
            <svg
              viewBox={`0 0 ${HOURLY_SVG_WIDTH} ${HOURLY_SVG_HEIGHT}`}
              preserveAspectRatio="none"
              aria-hidden="true"
              className="relative block h-full w-full"
            >
              {/* 降水確率の帯（予報：薄い金・公表時間帯のみ） */}
              {popBands.map((band) => {
                const x = hourToX(band.startHour);
                const width = Math.max(
                  0,
                  hourToX(band.endHour) - hourToX(band.startHour),
                );
                const opacity = popOpacity(band.pop);
                return (
                  <rect
                    key={`pop-${band.startHour}-${band.endHour}`}
                    data-hourly-pop-band={`${band.startHour}-${band.endHour}`}
                    data-pop={String(band.pop)}
                    x={x.toFixed(1)}
                    y="0"
                    width={width.toFixed(1)}
                    height={String(WEATHER_PLOT_BOTTOM)}
                    fill={COLOR_GOLD}
                    fillOpacity={opacity}
                  />
                );
              })}

              {/* 1時間降水量の細いバー（紺） */}
              {precipBars.map((bar) => (
                <rect
                  key={`precip-${bar.hour}`}
                  data-hourly-precip-bar={String(bar.hour)}
                  x={bar.x.toFixed(1)}
                  y={bar.y.toFixed(1)}
                  width={bar.width.toFixed(1)}
                  height={bar.height.toFixed(1)}
                  fill={COLOR_NAVY}
                  fillOpacity={0.65}
                />
              ))}

              {/* 気温の実測の線（実線・観測済みのみ、未来側は描かない） */}
              {tempShapes.polylines.map((pts, idx) => (
                <polyline
                  key={`temp-seg-${idx}`}
                  data-hourly-temp-line="observed"
                  points={pts}
                  fill="none"
                  stroke={COLOR_NAVY_LINE}
                  strokeWidth={1.6}
                  vectorEffect="non-scaling-stroke"
                />
              ))}
            </svg>

            {/* 単独観測点（連続2点に満たないときのみHTML点で表示） */}
            {tempShapes.singleDots.map((dot) => (
              <span
                key={`temp-dot-${dot.hour}`}
                aria-hidden="true"
                data-hourly-temp-dot="observed"
                className="pointer-events-none absolute rounded-full"
                style={{
                  left: fracToPct(dot.hour / 24),
                  top: `${dot.y.toFixed(1)}px`,
                  width: "4px",
                  height: "4px",
                  transform: "translate(-50%, -50%)",
                  backgroundColor: COLOR_NAVY,
                }}
              />
            ))}

            {/* 現在時刻の縦線（金） */}
            <div
              aria-hidden="true"
              data-hourly-now-line="true"
              data-now-hour={hourly.nowHour.toFixed(2)}
              className="pointer-events-none absolute inset-y-0"
              style={{
                left: nowPct,
                width: "2px",
                transform: "translateX(-1px)",
                backgroundColor: COLOR_GOLD,
              }}
            />

            {/* 2時間ごとの時盤の細い帯（下端4px：good=緑、bad=赤、neutral=薄灰） */}
            {jikiban && jikiban.slots.length > 0 && (
              <div
                data-hourly-jikiban="true"
                className="absolute inset-x-0 bottom-0"
                style={{ height: `${HOURLY_JIKIBAN_BAND_HEIGHT}px` }}
              >
                {jikiban.slots.map((slot) => {
                  const widthFrac = Math.max(0, slot.xEnd - slot.xStart);
                  return (
                    <span
                      key={`jikiban-${slot.index}`}
                      data-hourly-jikiban-slot={String(slot.index)}
                      data-branch={slot.branch}
                      data-tone={slot.tone}
                      title={`${slot.branch}の刻（${formatJstHm(slot.start)}〜${formatJstHm(slot.end)}） ${toneJapanese(slot.tone)}（${JIKIBAN_NOTE}）`}
                      className="absolute inset-y-0 block"
                      style={{
                        left: fracToPct(slot.xStart),
                        width: fracToPct(widthFrac),
                        backgroundColor: JIKIBAN_TONE_HEX[slot.tone],
                        borderRight: "1px solid rgba(255, 255, 255, 0.65)",
                      }}
                    />
                  );
                })}
              </div>
            )}
          </div>

          {/* 0・6・12・18・24時の目盛り（10px以上） */}
          <div
            data-hourly-ticks="true"
            className="relative mt-0.5 h-3.5 w-full text-[10px] leading-none text-ink-muted"
          >
            {HOURLY_AXIS_TICKS.map((hour) => (
              <span
                key={`tick-${hour}`}
                data-hourly-tick={String(hour)}
                className="absolute top-0 whitespace-nowrap"
                style={{
                  left: fracToPct(hour / 24),
                  transform: tickTranslateX(hour),
                }}
              >
                {hour}時
              </span>
            ))}
          </div>
        </div>
      </div>

      {/* 凡例（帯の直下に1行・10px以上） */}
      <div
        data-hourly-legend="true"
        className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 border-t border-theme-border/40 pt-1 text-[10px] leading-tight text-ink-muted"
      >
        <span className="inline-flex items-center gap-1">
          <span
            aria-hidden="true"
            className="inline-block h-0.5 w-3 shrink-0"
            style={{ backgroundColor: COLOR_NAVY }}
          />
          <span>気温実測</span>
        </span>
        <span className="inline-flex items-center gap-1">
          <span
            aria-hidden="true"
            className="inline-block h-2 w-1.5 shrink-0"
            style={{ backgroundColor: COLOR_NAVY, opacity: 0.65 }}
          />
          <span>降水</span>
        </span>
        <span className="inline-flex items-center gap-1">
          <span
            aria-hidden="true"
            className="inline-block h-2 w-3 shrink-0 rounded-sm"
            style={{ backgroundColor: COLOR_GOLD, opacity: 0.35 }}
          />
          <span>降水確率</span>
        </span>
        {jikiban && (
          <span className="inline-flex flex-wrap items-center gap-1">
            <span>時盤（{JIKIBAN_NOTE}）：</span>
            {hasPersonalStar && (
              <span className="inline-flex items-center gap-0.5">
                <span
                  aria-hidden="true"
                  className="inline-block h-1.5 w-2.5 shrink-0"
                  style={{ backgroundColor: JIKIBAN_TONE_HEX.good }}
                />
                <span>吉</span>
              </span>
            )}
            <span className="inline-flex items-center gap-0.5">
              <span
                aria-hidden="true"
                className="inline-block h-1.5 w-2.5 shrink-0"
                style={{ backgroundColor: JIKIBAN_TONE_HEX.bad }}
              />
              <span>凶</span>
            </span>
            <span className="inline-flex items-center gap-0.5">
              <span
                aria-hidden="true"
                className="inline-block h-1.5 w-2.5 shrink-0"
                style={{ backgroundColor: JIKIBAN_TONE_HEX.neutral }}
              />
              <span>平</span>
            </span>
            {!hasPersonalStar && <span>・{JIKIBAN_COMMON_ONLY_NOTE}</span>}
          </span>
        )}
        <span>出典：{JMA_HOURLY_SOURCE.shortLabel}</span>
      </div>
    </div>
  );
}
