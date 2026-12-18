import type { ReactNode } from "react";
import { BunsekiQueryButton } from "@/components/bunseki/BunsekiQueryButton";
import { diffDays } from "@/lib/bunseki/anomalyRules";
import type { Ohlc } from "@/lib/bunseki/chart";
import type { DatePoint } from "@/lib/bunseki/correlation";
import {
  axisTicks,
  HERO_TODAY_FRAC,
  MAX_HERO_CHANGEPOINTS_PER_ROW,
  rangeAutoExpandNote,
  type ClimatologyPoint,
  type FanBand,
  type HeroAxis,
  type HeroBollingerPoint,
  type HeroChangePoint,
  type HeroEventOverlay,
  type HeroFlag,
  type HeroIndicatorOverlay,
  type HeroMark,
  type HeroRow,
  type HeroRowId,
  type HeroSubSeries,
  type MonthlySeasonBand,
} from "@/lib/bunseki/hero";

export const SVG_WIDTH = 1000;
export const LINE_SVG_HEIGHT = 38;
export const KOYOMI_EVENTS_HEIGHT = 42;
export const SPARK_SVG_HEIGHT = 20;
const PLOT_PAD_Y = 3;
const SPARK_PLOT_PAD_Y = 2;
/** 印の最小間隔：360px 描画幅で 6px 以上の余白を確保（中心間約 8px 相当）。 */
export const MIN_MARK_FRAC_GAP = 0.022;
const MAX_WEEKLY_DOTS = 45;
const MONTHLY_BAND_MAX_RATIO = 0.15;
const MAX_FAN_HEIGHT_RATIO = 0.66;
const RATES_FAN_HEIGHT_RATIO = 0.52;
const FAN_YBOUNDS_PAST_RATIO = 0.6;
export const SCHEDULE_REF_WIDTH_PX = 295;
export const SCHEDULE_FLAG_GAP_PX = 6;
export const MAX_FLAG_LANES = 2;
/** ローソク足を描画できる最小幅の基準（360px 基準の過去側幅 / 本数 < 2px で終値折れ線にフォールバック）。 */
export const CANDLE_REF_PLOT_WIDTH_PX = 360;
export const MIN_CANDLE_PX_PER_BAR = 2;

// 紺と金が基調。緑・赤は暦と予定の行の吉凶の印のみ hex で直接指定する。
const COLOR_NAVY = "#1e3a6e";
const COLOR_NAVY_LINE = "var(--wg-accent, #1e3a6e)";
const COLOR_JP_RATE_LINE = "var(--wg-gold-decor, #c9a54a)";
const COLOR_FAN_NAVY = "var(--hero-fan-fill, #1e3a6e)";
const FAN_90_OPACITY = 0.25;
const FAN_50_OPACITY = 0.45;
const COLOR_GOLD_LINE = "#c9a54a";
const COLOR_GOLD_INK = "#8a6216";
const COLOR_GOLD_FUTURE_TEXT = "var(--wg-gold, #dfb968)";
const COLOR_EVENT_ORANGE = "#e07b24";
const BG_PAST = "color-mix(in srgb, var(--wg-accent) 4%, transparent)";
const BG_FUTURE = "color-mix(in srgb, var(--wg-accent) 16%, transparent)";
const KOYOMI_GOOD_HEX = "#15803d";
const KOYOMI_BAD_HEX = "#b91c1c";
const KOYOMI_BAD_BG = "rgba(185, 28, 28, 0.24)";

export const FAN_BAND_CAPTION = "過去の動きの幅（予測ではありません）";
export const FUTURE_ZOOM_NOTE = "右側（これから）は拡大して表示";
export const WEATHER_BAND_CAPTION = "平年の幅";
export const MONTHLY_BAND_CAPTION = "帯は例年の前月比の幅";
export const CANDLE_CLOSE_CAPTION =
  "ローソク足は終値から作成（実際の始値・高値・安値ではありません）";
export const INDICATOR_LEGEND_CAPTION =
  "細線＝移動平均（短・長）／薄い帯＝ボリンジャー（20本±2σ）／点線＝過去によく止まった水準";
export const CHANGEPOINT_LEGEND_CAPTION =
  "縦の短い印＝流れが変わった時期（過去の動きの目安）";
const BB_FILL_OPACITY = 0.12;
const MA_STROKE_OPACITY = 0.7;
const KEY_LEVEL_OPACITY = 0.45;
const FAILED_TEXT = "取得できませんでした";
const INSUFFICIENT_TEXT = "例が少ない";

/**
 * 描画幅に対する 1 本あたりの幅が 2px 以上ならローソク足を描き、
 * それ未満なら終値の折れ線にフォールバックする。
 */
export function shouldDrawCandles(
  barCount: number,
  refPlotWidthPx: number = CANDLE_REF_PLOT_WIDTH_PX,
): boolean {
  if (barCount <= 0) return false;
  return (refPlotWidthPx * HERO_TODAY_FRAC) / barCount >= MIN_CANDLE_PX_PER_BAR;
}

/**
 * 1280・375共通の表示順。
 * 375幅の最初の画面（高さ812）に 気温・ドル円・暦と予定・金利 の4行以上が収まる。
 */
export const HERO_ROW_DISPLAY_ORDER: readonly HeroRowId[] = [
  "weather",
  "usdjpy",
  "koyomi-events",
  "rates",
  "cot-jpy",
  "watcher",
  "cpi",
  "housing",
];

const GROUP_DIVIDER_BEFORE = new Set<HeroRowId>(["rates", "watcher"]);

const ORDER_INDEX = new Map<HeroRowId, number>(
  HERO_ROW_DISPLAY_ORDER.map((id, idx) => [id, idx]),
);

export function heroRowAttrId(id: HeroRowId): string {
  return id;
}

export function orderHeroRows(rows: readonly HeroRow[]): HeroRow[] {
  return [...rows].sort((a, b) => {
    const ai = ORDER_INDEX.get(a.id) ?? 999;
    const bi = ORDER_INDEX.get(b.id) ?? 999;
    return ai - bi;
  });
}

export function fracToPercent(frac: number): string {
  const clamped = Math.max(0, Math.min(1, frac));
  return `${(clamped * 100).toFixed(2)}%`;
}

function formatMonthDay(iso: string): string {
  const m = Number(iso.slice(5, 7));
  const d = Number(iso.slice(8, 10));
  return `${m}/${d}`;
}

function edgeTranslateX(frac: number): string {
  if (frac <= 0.08) return "translateX(0%)";
  if (frac >= 0.9) return "translateX(-100%)";
  return "translateX(-50%)";
}

function markPriority(track: "calendar" | "astro", mark: HeroMark): number {
  if (track === "calendar") {
    // 優先順位：天赦日 ＞ 凶日 ＞ 一粒万倍日 ＞ 大安
    if (mark.label.includes("天赦日")) return 4;
    if (mark.tone === "bad") return 3;
    if (mark.label.includes("一粒万倍日")) return 2;
    if (mark.label.includes("大安")) return 1;
    return 0;
  }
  if (mark.kind === "eclipse") return 4;
  if (mark.kind === "setsuiri") return 3;
  if (mark.kind === "newMoon" || mark.kind === "fullMoon") return 2;
  return 1;
}

/**
 * 密集する点マークを間引く。隣の印との間隔が minFracGap（既定 6px 相当）未満なら
 * 優先度の高い（稀な）印を残す。
 */
export function thinPointMarks(
  track: "calendar" | "astro",
  marks: readonly HeroMark[],
  dateToFrac: (date: string) => number,
  minFracGap: number = MIN_MARK_FRAC_GAP,
): HeroMark[] {
  const ranked = marks
    .map((m) => ({
      mark: m,
      frac: dateToFrac(m.date),
      priority: markPriority(track, m),
    }))
    .sort((a, b) => {
      if (b.priority !== a.priority) return b.priority - a.priority;
      return a.mark.date.localeCompare(b.mark.date);
    });

  const kept: { mark: HeroMark; frac: number }[] = [];
  for (const item of ranked) {
    const collides = kept.some(
      (k) => Math.abs(k.frac - item.frac) < minFracGap,
    );
    if (!collides) {
      kept.push({ mark: item.mark, frac: item.frac });
    }
  }

  kept.sort((a, b) => a.mark.date.localeCompare(b.mark.date));
  return kept.map((k) => k.mark);
}

interface ClampedMonthlyBandPoint {
  readonly date: string;
  readonly p25: number;
  readonly p75: number;
}

interface ClampedMonthlyBand {
  readonly anchorDate: string;
  readonly anchorValue: number;
  readonly points: readonly ClampedMonthlyBandPoint[];
}

/**
 * 月次の季節の帯（例年の前月比の幅）を系列値域の 15% 以内にクランプし、
 * 予測の扇に見えないごく細い帯にする。
 */
function clampMonthlySeasonBand(
  band: MonthlySeasonBand,
  pastPoints: readonly DatePoint[],
  axis: HeroAxis,
): ClampedMonthlyBand | null {
  const valid = band.points.filter((p) => p.date <= axis.to);
  if (valid.length === 0) return null;

  let pMin = Number.POSITIVE_INFINITY;
  let pMax = Number.NEGATIVE_INFINITY;
  for (const p of pastPoints) {
    if (!Number.isFinite(p.value)) continue;
    if (p.value < pMin) pMin = p.value;
    if (p.value > pMax) pMax = p.value;
  }
  const rawSpan =
    Number.isFinite(pMin) && Number.isFinite(pMax) ? pMax - pMin : 0;
  const seriesSpan =
    rawSpan > 0
      ? rawSpan
      : Math.abs(band.anchorValue) > 0
        ? Math.abs(band.anchorValue) * 0.05
        : 1;

  const maxBandWidth = seriesSpan * MONTHLY_BAND_MAX_RATIO;
  const maxHalf = maxBandWidth / 2;

  const clampedPoints: ClampedMonthlyBandPoint[] = valid.map((pt) => {
    const rawHalf = Math.max(0, (pt.p75 - pt.p25) / 2);
    const half = Math.min(rawHalf, maxHalf);
    const rawMid = (pt.p25 + pt.p75) / 2;
    const clampedMid = Math.max(
      band.anchorValue - maxHalf,
      Math.min(band.anchorValue + maxHalf, rawMid),
    );
    return {
      date: pt.date,
      p25: clampedMid - half,
      p75: clampedMid + half,
    };
  });

  // 未来端（axis.to）まで細い帯を滑らかに伸ばす
  const last = clampedPoints[clampedPoints.length - 1];
  if (last && last.date < axis.to) {
    clampedPoints.push({
      date: axis.to,
      p25: last.p25,
      p75: last.p75,
    });
  }

  return {
    anchorDate: band.anchorDate,
    anchorValue: band.anchorValue,
    points: clampedPoints,
  };
}

interface YBounds {
  readonly min: number;
  readonly max: number;
}

function computeYBounds(
  row: HeroRow,
  axis: HeroAxis,
  clampedMonthlyBand: ClampedMonthlyBand | null,
): YBounds | null {
  let obsMin = Number.POSITIVE_INFINITY;
  let obsMax = Number.NEGATIVE_INFINITY;

  const pushObs = (v: number | null | undefined) => {
    if (v === null || v === undefined || !Number.isFinite(v)) return;
    if (v < obsMin) obsMin = v;
    if (v > obsMax) obsMax = v;
  };

  if (row.candles && shouldDrawCandles(row.candles.length)) {
    for (const c of row.candles) {
      pushObs(c.high);
      pushObs(c.low);
    }
  } else {
    for (const p of row.points ?? []) pushObs(p.value);
  }
  for (const p of row.futurePoints ?? []) pushObs(p.value);
  for (const p of row.stlTrend ?? []) pushObs(p.value);
  if (row.indicators) {
    for (const b of row.indicators.bollinger) {
      pushObs(b.upper);
      pushObs(b.lower);
    }
  }

  if (row.seasonBand?.kind === "climatology") {
    for (const p of row.seasonBand.points) {
      pushObs(p.p25);
      pushObs(p.p75);
    }
  } else if (clampedMonthlyBand) {
    pushObs(clampedMonthlyBand.anchorValue);
    for (const p of clampedMonthlyBand.points) {
      pushObs(p.p25);
      pushObs(p.p75);
    }
  }

  if (row.eventOverlay && row.eventOverlay.ok) {
    for (const p of row.eventOverlay.points) {
      if (p.date < axis.from || p.date > axis.to) continue;
      pushObs(p.p25);
      pushObs(p.p75);
      pushObs(p.mean);
    }
  }

  if (row.fan) {
    pushObs(row.fan.anchorValue);
    let fanMin = row.fan.anchorValue;
    let fanMax = row.fan.anchorValue;
    for (const p of row.fan.points) {
      if (p.date < axis.today || p.date > axis.to) continue;
      if (Number.isFinite(p.p05) && p.p05 < fanMin) fanMin = p.p05;
      if (Number.isFinite(p.p95) && p.p95 > fanMax) fanMax = p.p95;
    }

    const obsSpan =
      Number.isFinite(obsMin) && Number.isFinite(obsMax) ? obsMax - obsMin : 0;

    if (obsSpan > 0) {
      // 過去の線（実測）を優先し、扇が大きく広がっても過去の線が潰れないよう拡張幅を抑える
      const maxFanExt = obsSpan * FAN_YBOUNDS_PAST_RATIO;
      const effUp = Math.min(
        Math.max(0, fanMax - row.fan.anchorValue),
        maxFanExt,
      );
      const effDown = Math.min(
        Math.max(0, row.fan.anchorValue - fanMin),
        maxFanExt,
      );
      const min = Math.min(obsMin, row.fan.anchorValue - effDown);
      const max = Math.max(obsMax, row.fan.anchorValue + effUp);
      const span = max - min;
      const pad = span * 0.08;
      return { min: min - pad, max: max + pad };
    }

    if (fanMax > fanMin) {
      const fanSpan = fanMax - fanMin;
      const pad = fanSpan * 0.25;
      return { min: fanMin - pad, max: fanMax + pad };
    }
  }

  if (!Number.isFinite(obsMin) || !Number.isFinite(obsMax)) return null;

  if (obsMin === obsMax) {
    const pad = Math.abs(obsMin) > 0 ? Math.abs(obsMin) * 0.05 : 1;
    return { min: obsMin - pad, max: obsMax + pad };
  }

  const span = obsMax - obsMin;
  const pad = span * 0.08;
  return { min: obsMin - pad, max: obsMax + pad };
}

function computeMultiSeriesYBounds(
  series: readonly HeroSubSeries[],
  axis: HeroAxis,
): YBounds | null {
  let obsMin = Number.POSITIVE_INFINITY;
  let obsMax = Number.NEGATIVE_INFINITY;

  const pushObs = (v: number | null | undefined) => {
    if (v === null || v === undefined || !Number.isFinite(v)) return;
    if (v < obsMin) obsMin = v;
    if (v > obsMax) obsMax = v;
  };

  for (const s of series) {
    if (s.candles && shouldDrawCandles(s.candles.length)) {
      for (const c of s.candles) {
        pushObs(c.high);
        pushObs(c.low);
      }
    } else {
      for (const p of s.points) pushObs(p.value);
    }
    if (s.indicators) {
      for (const b of s.indicators.bollinger) {
        pushObs(b.upper);
        pushObs(b.lower);
      }
    }
    if (s.fan) pushObs(s.fan.anchorValue);
  }

  if (!Number.isFinite(obsMin) || !Number.isFinite(obsMax)) return null;

  const obsSpan = obsMax - obsMin;
  let min = obsMin;
  let max = obsMax;

  if (obsSpan > 0) {
    const maxFanExt = obsSpan * FAN_YBOUNDS_PAST_RATIO;
    for (const s of series) {
      if (!s.fan) continue;
      let fanMin = s.fan.anchorValue;
      let fanMax = s.fan.anchorValue;
      for (const p of s.fan.points) {
        if (p.date < axis.today || p.date > axis.to) continue;
        if (Number.isFinite(p.p05) && p.p05 < fanMin) fanMin = p.p05;
        if (Number.isFinite(p.p95) && p.p95 > fanMax) fanMax = p.p95;
      }
      const effUp = Math.min(
        Math.max(0, fanMax - s.fan.anchorValue),
        maxFanExt,
      );
      const effDown = Math.min(
        Math.max(0, s.fan.anchorValue - fanMin),
        maxFanExt,
      );
      min = Math.min(min, s.fan.anchorValue - effDown);
      max = Math.max(max, s.fan.anchorValue + effUp);
    }
    const span = max - min;
    const pad = span * 0.08;
    return { min: min - pad, max: max + pad };
  }

  const pad = Math.abs(obsMin) > 0 ? Math.abs(obsMin) * 0.05 : 1;
  return { min: obsMin - pad, max: obsMax + pad };
}

function makeValueToY(
  bounds: YBounds,
  height: number,
  padY: number = PLOT_PAD_Y,
): (v: number) => number {
  const usable = height - padY * 2;
  const span = bounds.max - bounds.min;
  return (v: number) => padY + ((bounds.max - v) / span) * usable;
}

function pointsToSvgAttr(pts: readonly { x: number; y: number }[]): string {
  return pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");
}

function buildBollingerPolygon(
  points: readonly HeroBollingerPoint[],
  axis: HeroAxis,
  valueToY: (v: number) => number,
): string | null {
  if (points.length < 2) return null;
  const upper = points.map((p) => ({
    x: axis.dateToFrac(p.date) * SVG_WIDTH,
    y: valueToY(p.upper),
  }));
  const lower = [...points].reverse().map((p) => ({
    x: axis.dateToFrac(p.date) * SVG_WIDTH,
    y: valueToY(p.lower),
  }));
  return pointsToSvgAttr([...upper, ...lower]);
}

function buildDatePolyline(
  points: readonly DatePoint[],
  axis: HeroAxis,
  valueToY: (v: number) => number,
): string | null {
  if (points.length < 2) return null;
  return pointsToSvgAttr(
    points.map((p) => ({
      x: axis.dateToFrac(p.date) * SVG_WIDTH,
      y: valueToY(p.value),
    })),
  );
}

function IndicatorOverlaySvg({
  overlay,
  axis,
  bounds,
  valueToY,
  seriesId,
}: {
  overlay: HeroIndicatorOverlay;
  axis: HeroAxis;
  bounds: YBounds;
  valueToY: (v: number) => number;
  seriesId?: string;
}) {
  const bbPolygon = buildBollingerPolygon(overlay.bollinger, axis, valueToY);
  const maShortPts = buildDatePolyline(overlay.maShort, axis, valueToY);
  const maLongPts = buildDatePolyline(overlay.maLong, axis, valueToY);
  const pastMaxX = (axis.todayFrac * SVG_WIDTH).toFixed(1);
  const visibleLevels = overlay.levels.filter(
    (lv) => lv.level >= bounds.min && lv.level <= bounds.max,
  );

  return (
    <>
      {bbPolygon && (
        <polygon
          data-hero-band="bollinger"
          data-hero-series={seriesId}
          points={bbPolygon}
          fill={COLOR_NAVY}
          fillOpacity={BB_FILL_OPACITY}
        />
      )}
      {visibleLevels.map((lv, idx) => {
        const y = valueToY(lv.level).toFixed(1);
        return (
          <line
            key={`level-${seriesId ?? "main"}-${idx}`}
            data-hero-level="true"
            data-hero-series={seriesId}
            x1="0"
            y1={y}
            x2={pastMaxX}
            y2={y}
            stroke={COLOR_GOLD_INK}
            strokeOpacity={KEY_LEVEL_OPACITY}
            strokeWidth={1}
            strokeDasharray="2 3"
            vectorEffect="non-scaling-stroke"
          />
        );
      })}
      {maLongPts && (
        <polyline
          data-hero-line="ma-long"
          data-hero-series={seriesId}
          points={maLongPts}
          fill="none"
          stroke={COLOR_NAVY_LINE}
          strokeOpacity={MA_STROKE_OPACITY}
          strokeWidth={1}
          vectorEffect="non-scaling-stroke"
        />
      )}
      {maShortPts && (
        <polyline
          data-hero-line="ma-short"
          data-hero-series={seriesId}
          points={maShortPts}
          fill="none"
          stroke={COLOR_GOLD_LINE}
          strokeOpacity={MA_STROKE_OPACITY}
          strokeWidth={1}
          vectorEffect="non-scaling-stroke"
        />
      )}
    </>
  );
}

function buildClimatologyPolygons(
  points: readonly ClimatologyPoint[],
  axis: HeroAxis,
  valueToY: (v: number) => number,
): string[] {
  const segments: ClimatologyPoint[][] = [];
  let current: ClimatologyPoint[] = [];

  for (const pt of points) {
    if (pt.p25 !== null && pt.p75 !== null) {
      current.push(pt);
    } else if (current.length > 0) {
      segments.push(current);
      current = [];
    }
  }
  if (current.length > 0) {
    segments.push(current);
  }

  const polygons: string[] = [];
  for (const seg of segments) {
    if (seg.length < 2) continue;
    const upper = seg.map((p) => ({
      x: axis.dateToFrac(p.date) * SVG_WIDTH,
      y: valueToY(p.p75 as number),
    }));
    const lower = [...seg].reverse().map((p) => ({
      x: axis.dateToFrac(p.date) * SVG_WIDTH,
      y: valueToY(p.p25 as number),
    }));
    polygons.push(pointsToSvgAttr([...upper, ...lower]));
  }
  return polygons;
}

function buildMonthlySeasonPolygon(
  band: ClampedMonthlyBand,
  axis: HeroAxis,
  valueToY: (v: number) => number,
): string | null {
  if (band.points.length === 0) return null;

  const anchorPt = {
    x: axis.dateToFrac(band.anchorDate) * SVG_WIDTH,
    y: valueToY(band.anchorValue),
  };
  const upper = [
    anchorPt,
    ...band.points.map((p) => ({
      x: axis.dateToFrac(p.date) * SVG_WIDTH,
      y: valueToY(p.p75),
    })),
  ];
  const lower = [...band.points].reverse().map((p) => ({
    x: axis.dateToFrac(p.date) * SVG_WIDTH,
    y: valueToY(p.p25),
  }));
  return pointsToSvgAttr([...upper, ...lower]);
}

export interface FanPolygonShapes {
  readonly outer90: string;
  readonly inner50: string;
  readonly upper50: string;
  readonly lower50: string;
}

export function buildFanPolygons(
  fan: FanBand,
  axis: HeroAxis,
  valueToY: (v: number) => number,
  height: number = LINE_SVG_HEIGHT,
  maxHeightRatio: number = MAX_FAN_HEIGHT_RATIO,
): FanPolygonShapes | null {
  const valid = fan.points.filter(
    (p) => p.date >= axis.today && p.date <= axis.to,
  );
  if (valid.length === 0) return null;

  const anchorY = valueToY(fan.anchorValue);
  const maxFanPx = height * maxHeightRatio;
  const availUp = Math.max(2, anchorY - PLOT_PAD_Y);
  const availDown = Math.max(2, height - PLOT_PAD_Y - anchorY);

  let maxUp = 0;
  let maxDown = 0;
  for (const p of valid) {
    for (const v of [p.p05, p.p95]) {
      const dy = valueToY(v) - anchorY;
      if (dy < 0 && -dy > maxUp) maxUp = -dy;
      if (dy > 0 && dy > maxDown) maxDown = dy;
    }
  }

  // 扇が行の高さいっぱいの直方体にならないよう、今日の値を起点に比率を保ってクランプする
  const rawTotalPx = maxUp + maxDown;
  let scale = 1;
  if (rawTotalPx > maxFanPx && rawTotalPx > 0) {
    scale = Math.min(scale, maxFanPx / rawTotalPx);
  }
  if (maxUp > availUp && maxUp > 0) {
    scale = Math.min(scale, availUp / maxUp);
  }
  if (maxDown > availDown && maxDown > 0) {
    scale = Math.min(scale, availDown / maxDown);
  }

  const fanY = (v: number): number => {
    const scaled = anchorY + (valueToY(v) - anchorY) * scale;
    return Math.max(PLOT_PAD_Y, Math.min(height - PLOT_PAD_Y, scaled));
  };

  const startPt = {
    x: axis.todayFrac * SVG_WIDTH,
    y: fanY(fan.anchorValue),
  };

  const upper95 = [
    startPt,
    ...valid.map((p) => ({
      x: axis.dateToFrac(p.date) * SVG_WIDTH,
      y: fanY(p.p95),
    })),
  ];
  const lower05 = [...valid].reverse().map((p) => ({
    x: axis.dateToFrac(p.date) * SVG_WIDTH,
    y: fanY(p.p05),
  }));

  const upper75 = [
    startPt,
    ...valid.map((p) => ({
      x: axis.dateToFrac(p.date) * SVG_WIDTH,
      y: fanY(p.p75),
    })),
  ];
  const lower25Forward = [
    startPt,
    ...valid.map((p) => ({
      x: axis.dateToFrac(p.date) * SVG_WIDTH,
      y: fanY(p.p25),
    })),
  ];
  const lower25Reverse = [...valid].reverse().map((p) => ({
    x: axis.dateToFrac(p.date) * SVG_WIDTH,
    y: fanY(p.p25),
  }));

  return {
    outer90: pointsToSvgAttr([...upper95, ...lower05]),
    inner50: pointsToSvgAttr([...upper75, ...lower25Reverse]),
    upper50: pointsToSvgAttr(upper75),
    lower50: pointsToSvgAttr(lower25Forward),
  };
}

function buildEventOverlayShapes(
  overlay: HeroEventOverlay,
  axis: HeroAxis,
  valueToY: (v: number) => number,
): { bandPolygon: string; meanLine: string } | null {
  if (!overlay.ok) return null;
  const visible = overlay.points.filter(
    (p) => p.date >= axis.from && p.date <= axis.to,
  );
  if (visible.length < 2) return null;

  const upper = visible.map((p) => ({
    x: axis.dateToFrac(p.date) * SVG_WIDTH,
    y: valueToY(p.p75),
  }));
  const lower = [...visible].reverse().map((p) => ({
    x: axis.dateToFrac(p.date) * SVG_WIDTH,
    y: valueToY(p.p25),
  }));
  const meanPts = visible.map((p) => ({
    x: axis.dateToFrac(p.date) * SVG_WIDTH,
    y: valueToY(p.mean),
  }));

  return {
    bandPolygon: pointsToSvgAttr([...upper, ...lower]),
    meanLine: pointsToSvgAttr(meanPts),
  };
}

export function shortFlagLabel(flag: HeroFlag): string {
  const md = formatMonthDay(flag.date);
  if (flag.kind === "move") return `引越し ${md}`;
  if (flag.kind === "sq") return `SQ ${md}`;
  if (flag.kind === "yearEnd") return "年末";
  if (flag.kind === "deadline") return `申告 ${md}`;
  return flag.label;
}

export function compactFlagLabel(flag: HeroFlag): string {
  if (flag.kind === "move") return "引越";
  if (flag.kind === "sq") return "SQ";
  if (flag.kind === "yearEnd") return "年末";
  if (flag.kind === "deadline") return "申告";
  return flag.label;
}

function shortEventLabel(label: string): string {
  if (label.startsWith("節入り")) return "節入り";
  return label;
}

function stripStatsFromMonthlyWord(
  word: string | undefined,
): string | undefined {
  if (!word) return undefined;
  if (word.includes("高い方")) return "高い方";
  if (word.includes("低い方")) return "低い方";
  if (word.includes("いつもの範囲")) return "いつもの範囲";
  if (word.includes("前年より高い")) return "前年より高め";
  if (word.includes("前年より低い")) return "前年より低め";
  if (word.includes("前年と同水準")) return "前年と同水準";
  return undefined;
}

function buildTodayWords(row: HeroRow): string | undefined {
  if (row.today.valueText === FAILED_TEXT) return undefined;

  if (row.id === "usdjpy" || row.id === "cot-jpy") {
    const parts: string[] = [];
    if (row.today.position?.word) parts.push(row.today.position.word);
    if (row.today.regime?.text) parts.push(row.today.regime.text);
    if (parts.length > 0) return parts.join("／");
    return row.today.word;
  }

  if (row.id === "watcher" || row.id === "cpi" || row.id === "housing") {
    return (
      row.today.position?.word ?? stripStatsFromMonthlyWord(row.today.word)
    );
  }

  return row.today.word;
}

function buildRateSubWords(sub: HeroSubSeries): string | undefined {
  if (sub.today.valueText === FAILED_TEXT) return undefined;
  const parts: string[] = [];
  if (sub.today.position?.word) parts.push(sub.today.position.word);
  if (sub.today.regime?.trend) parts.push(sub.today.regime.trend);
  if (parts.length > 0) return parts.join("／");
  return sub.today.word;
}

function ChangePointTicksSvg({
  changePoints,
  axis,
  tickHeight,
  rowId,
}: {
  changePoints: readonly HeroChangePoint[] | undefined;
  axis: HeroAxis;
  tickHeight: number;
  rowId: string;
}) {
  if (!changePoints || changePoints.length === 0) return null;
  const visible = changePoints
    .filter((cp) => cp.date >= axis.from && cp.date <= axis.today)
    .slice(0, MAX_HERO_CHANGEPOINTS_PER_ROW);
  if (visible.length === 0) return null;

  return (
    <>
      {visible.map((cp, idx) => {
        const x = (axis.dateToFrac(cp.date) * SVG_WIDTH).toFixed(1);
        return (
          <line
            key={`cp-${rowId}-${cp.seriesId ?? "main"}-${cp.date}-${idx}`}
            data-hero-changepoint="true"
            data-date={cp.date}
            data-direction={cp.direction}
            data-hero-series={cp.seriesId}
            x1={x}
            y1="0"
            x2={x}
            y2={String(tickHeight)}
            stroke={COLOR_GOLD_LINE}
            strokeWidth={1.5}
            vectorEffect="non-scaling-stroke"
          >
            <title>
              {`${formatMonthDay(cp.date)} 流れが変わった時期（${cp.direction}向き）`}
            </title>
          </line>
        );
      })}
    </>
  );
}

function thinDots(points: readonly DatePoint[]): DatePoint[] {
  if (points.length <= MAX_WEEKLY_DOTS) return [...points];
  const step = Math.ceil(points.length / MAX_WEEKLY_DOTS);
  const out: DatePoint[] = [];
  for (let i = 0; i < points.length; i += step) {
    out.push(points[i]);
  }
  const last = points[points.length - 1];
  if (out[out.length - 1]?.date !== last.date) {
    out.push(last);
  }
  return out;
}

export function estimateFlagWidthPx(label: string): number {
  let px = 8; // px-[3px] (6px) + border (2px)
  for (const ch of label) {
    if (ch === " ") {
      px += 3.5;
    } else if (ch.charCodeAt(0) > 127) {
      px += 10.2;
    } else {
      px += 6.2;
    }
  }
  return px;
}

function CandlestickGroup({
  candles,
  axis,
  valueToY,
  seriesId,
}: {
  candles: readonly Ohlc[];
  axis: HeroAxis;
  valueToY: (v: number) => number;
  seriesId: string;
}) {
  if (candles.length === 0) return null;
  const pastSvgWidth = axis.todayFrac * SVG_WIDTH;
  const slotWidth = pastSvgWidth / Math.max(1, candles.length);
  const bodyWidth = Math.max(4, Math.min(36, slotWidth * 0.62));

  return (
    <g
      data-hero-candles="true"
      data-hero-series={seriesId}
      data-candle-count={String(candles.length)}
    >
      {candles.map((bar) => {
        const rawCx = axis.dateToFrac(bar.date) * SVG_WIDTH;
        const rectX = Math.max(
          0.5,
          Math.min(pastSvgWidth - bodyWidth - 0.5, rawCx - bodyWidth / 2),
        );
        const wickX = rectX + bodyWidth / 2;
        const yHigh = valueToY(bar.high);
        const yLow = valueToY(bar.low);
        const yOpen = valueToY(bar.open);
        const yClose = valueToY(bar.close);
        const bodyTop = Math.min(yOpen, yClose);
        const bodyBottom = Math.max(yOpen, yClose);
        const bodyHeight = Math.max(1.2, bodyBottom - bodyTop);
        const isUp = bar.close >= bar.open;
        const strokeColor = isUp ? COLOR_NAVY_LINE : COLOR_GOLD_LINE;

        return (
          <g
            key={`candle-${seriesId}-${bar.date}`}
            data-hero-candle={isUp ? "up" : "down"}
            data-date={bar.date}
          >
            {bodyTop - yHigh > 0.2 && (
              <line
                x1={wickX.toFixed(1)}
                y1={yHigh.toFixed(1)}
                x2={wickX.toFixed(1)}
                y2={bodyTop.toFixed(1)}
                stroke={strokeColor}
                strokeWidth={1}
                vectorEffect="non-scaling-stroke"
              />
            )}
            {yLow - (bodyTop + bodyHeight) > 0.2 && (
              <line
                x1={wickX.toFixed(1)}
                y1={(bodyTop + bodyHeight).toFixed(1)}
                x2={wickX.toFixed(1)}
                y2={yLow.toFixed(1)}
                stroke={strokeColor}
                strokeWidth={1}
                vectorEffect="non-scaling-stroke"
              />
            )}
            <rect
              x={rectX.toFixed(1)}
              y={bodyTop.toFixed(1)}
              width={bodyWidth.toFixed(1)}
              height={bodyHeight.toFixed(1)}
              fill={isUp ? COLOR_NAVY_LINE : "none"}
              stroke={strokeColor}
              strokeWidth={isUp ? 0.8 : 1.2}
              vectorEffect="non-scaling-stroke"
            />
          </g>
        );
      })}
    </g>
  );
}

function PlotZoneBackground({ axis }: { axis: HeroAxis }) {
  const todayPct = fracToPercent(axis.todayFrac);
  const futurePct = fracToPercent(1 - axis.todayFrac);

  return (
    <>
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 left-0"
        style={{ width: todayPct, backgroundColor: BG_PAST }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0"
        style={{
          left: todayPct,
          width: futurePct,
          backgroundColor: BG_FUTURE,
        }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0"
        style={{
          left: todayPct,
          width: "2px",
          transform: "translateX(-1px)",
          backgroundColor: COLOR_GOLD_LINE,
        }}
      />
    </>
  );
}

function AxisHeader({ axis }: { axis: HeroAxis }) {
  const todayPct = fracToPercent(axis.todayFrac);
  const todayLabel = `今日 ${formatMonthDay(axis.today)}`;
  const autoExpandNote = rangeAutoExpandNote(axis.selectedRange, axis.tf);

  const ticks = axisTicks(axis);
  const visibleTicks: { date: string; label: string; frac: number }[] = [];
  for (const t of ticks) {
    if (t.frac < 0.05 || t.frac > 0.94) continue;
    if (Math.abs(t.frac - axis.todayFrac) < 0.07) continue;
    if (
      visibleTicks.length > 0 &&
      t.frac - visibleTicks[visibleTicks.length - 1].frac < 0.13
    ) {
      continue;
    }
    visibleTicks.push(t);
  }

  return (
    <div className="grid min-w-0 grid-cols-1 border-b border-theme-border/70 pb-0.5 md:grid-cols-[7.5rem_minmax(0,1fr)_9.25rem] xl:grid-cols-[7.5rem_minmax(0,1fr)_12.5rem] md:items-end md:gap-x-2">
      <div
        className={
          autoExpandNote
            ? "flex flex-wrap items-baseline gap-x-1.5 pb-0.5 md:block md:pb-0"
            : "hidden text-[10px] font-semibold text-ink-muted md:block"
        }
      >
        <span className="hidden text-[10px] font-semibold text-ink-muted md:inline">
          項目
        </span>
        {autoExpandNote && (
          <span
            data-hero-range-note="true"
            className="block text-[10px] font-medium leading-tight text-ink-muted"
          >
            {autoExpandNote}
          </span>
        )}
      </div>
      <div className="min-w-0">
        <div className="relative h-7 w-full min-w-0 overflow-hidden rounded-t">
          <PlotZoneBackground axis={axis} />

          {/* 過去ラベル */}
          <span
            className="absolute top-0.5 text-[10px] font-medium leading-none text-ink-muted"
            style={{ left: "4px" }}
          >
            過去
          </span>

          {/* 今日ラベル（金の縦線の上：左から 72% 固定） */}
          <span
            data-hero-today-label="true"
            data-date={axis.today}
            className="absolute top-0.5 whitespace-nowrap rounded px-1 text-[10px] font-bold leading-tight"
            style={{
              left: todayPct,
              transform: "translateX(-50%)",
              color: COLOR_GOLD_INK,
              backgroundColor: "rgba(251, 245, 230, 0.94)",
            }}
          >
            {todayLabel}
          </span>

          {/* これからラベル（紺地でも読める金に近い淡色・右端寄せで重なりゼロ） */}
          <span
            className="absolute top-0.5 whitespace-nowrap text-[10px] font-semibold leading-none"
            style={{
              right: "4px",
              color: COLOR_GOLD_FUTURE_TEXT,
            }}
          >
            これから
          </span>

          {/* 目盛り */}
          {visibleTicks.map((tick) => (
            <span
              key={tick.date}
              data-date={tick.date}
              className="absolute bottom-0.5 whitespace-nowrap text-[10px] leading-none text-ink-muted"
              style={{
                left: fracToPercent(tick.frac),
                transform: edgeTranslateX(tick.frac),
              }}
            >
              {tick.label}
            </span>
          ))}
        </div>
      </div>
      <div className="hidden text-right text-[10px] font-semibold text-ink-muted md:block">
        今日の値・判定
      </div>
    </div>
  );
}

function buildMonthlyPastLineCoords(
  pastPoints: readonly DatePoint[],
  axis: HeroAxis,
  valueToY: (v: number) => number,
): {
  linePoints: string | null;
  visibleDots: DatePoint[];
  fallbackLeftPoint: DatePoint | null;
} {
  const before: DatePoint[] = [];
  const inWin: DatePoint[] = [];
  for (const p of pastPoints) {
    if (p.date < axis.from) {
      before.push(p);
    } else if (p.date <= axis.today) {
      inWin.push(p);
    }
  }

  const lastBefore = before.length > 0 ? before[before.length - 1] : null;
  const coords: { x: number; y: number }[] = [];

  if (lastBefore && inWin.length > 0) {
    const firstIn = inWin[0];
    const totalGap = diffDays(lastBefore.date, firstIn.date);
    const fromGap = diffDays(lastBefore.date, axis.from);
    const ratio =
      totalGap > 0 ? Math.max(0, Math.min(1, fromGap / totalGap)) : 0;
    const interpVal =
      lastBefore.value + (firstIn.value - lastBefore.value) * ratio;
    coords.push({ x: 0, y: valueToY(interpVal) });
  }

  for (const p of inWin) {
    coords.push({
      x: axis.dateToFrac(p.date) * SVG_WIDTH,
      y: valueToY(p.value),
    });
  }

  return {
    linePoints: coords.length >= 2 ? pointsToSvgAttr(coords) : null,
    visibleDots: inWin,
    fallbackLeftPoint: inWin.length === 0 ? lastBefore : null,
  };
}

function LineOrMonthlyPlot({ row, axis }: { row: HeroRow; axis: HeroAxis }) {
  const isSpark = row.kind === "monthly";
  const height = isSpark ? SPARK_SVG_HEIGHT : LINE_SVG_HEIGHT;
  const padY = isSpark ? SPARK_PLOT_PAD_Y : PLOT_PAD_Y;
  const pastPoints = row.points ?? [];
  const futurePoints = row.futurePoints ?? [];
  const drawCandles = Boolean(
    row.candles && shouldDrawCandles(row.candles.length),
  );

  const clampedMonthlyBand =
    row.seasonBand?.kind === "monthly"
      ? clampMonthlySeasonBand(row.seasonBand.band, pastPoints, axis)
      : null;

  const bounds = computeYBounds(row, axis, clampedMonthlyBand);
  const valueToY = bounds ? makeValueToY(bounds, height, padY) : null;

  let pastSvgPoints: string | null = null;
  let monthlyVisibleDots: DatePoint[] = [];
  let monthlyFallbackBefore: DatePoint | null = null;

  if (valueToY) {
    if (isSpark) {
      const mCoords = buildMonthlyPastLineCoords(pastPoints, axis, valueToY);
      pastSvgPoints = mCoords.linePoints;
      monthlyVisibleDots = mCoords.visibleDots;
      monthlyFallbackBefore = mCoords.fallbackLeftPoint;
    } else if (!drawCandles && pastPoints.length >= 2) {
      pastSvgPoints = pointsToSvgAttr(
        pastPoints.map((p) => ({
          x: axis.dateToFrac(p.date) * SVG_WIDTH,
          y: valueToY(p.value),
        })),
      );
    }
  }

  // 天気の未来予報（点線）または月次の最新月→今日（点線）
  let dashedFuturePts: DatePoint[] = [];
  if (futurePoints.length > 0) {
    if (row.id === "weather" && pastPoints.length > 0) {
      const lastPast = pastPoints[pastPoints.length - 1];
      if (lastPast.date < futurePoints[0].date) {
        dashedFuturePts = [lastPast, ...futurePoints];
      } else {
        dashedFuturePts = [...futurePoints];
      }
    } else {
      dashedFuturePts = [...futurePoints];
    }
  } else if (isSpark && monthlyFallbackBefore) {
    dashedFuturePts = [
      { date: axis.from, value: monthlyFallbackBefore.value },
      { date: axis.today, value: monthlyFallbackBefore.value },
    ];
  }

  const dashedSvgPoints =
    valueToY && dashedFuturePts.length >= 2
      ? pointsToSvgAttr(
          dashedFuturePts.map((p) => ({
            x: axis.dateToFrac(p.date) * SVG_WIDTH,
            y: valueToY(p.value),
          })),
        )
      : null;

  const climatologyPolygons =
    valueToY && row.seasonBand?.kind === "climatology"
      ? buildClimatologyPolygons(row.seasonBand.points, axis, valueToY)
      : [];

  const monthlySeasonPolygon =
    valueToY && clampedMonthlyBand
      ? buildMonthlySeasonPolygon(clampedMonthlyBand, axis, valueToY)
      : null;

  const fanPolygons =
    valueToY && row.fan
      ? buildFanPolygons(row.fan, axis, valueToY, height)
      : null;

  const eventShapes =
    valueToY && row.eventOverlay
      ? buildEventOverlayShapes(row.eventOverlay, axis, valueToY)
      : null;

  const stlTrendSvgPoints =
    valueToY && isSpark && row.stlTrend && row.stlTrend.length >= 2
      ? buildMonthlyPastLineCoords(row.stlTrend, axis, valueToY).linePoints
      : null;

  // HTML の点（CFTC 週次・月次スパーク・天気予報点）
  let dotPoints: DatePoint[] = [];
  let dotSize = 4;
  let dotHalo = false;
  if (isSpark) {
    dotPoints = monthlyVisibleDots;
    dotSize =
      monthlyVisibleDots.length > 0 && monthlyVisibleDots.length <= 4 ? 4 : 3;
    dotHalo = dotSize === 4;
  } else if (row.id === "cot-jpy") {
    dotPoints = thinDots(pastPoints);
    dotSize = 4;
  } else if (row.id === "weather" && futurePoints.length > 0) {
    dotPoints = [...futurePoints];
    dotSize = 4;
  }

  const isFailed =
    row.today.valueText === FAILED_TEXT &&
    pastPoints.length === 0 &&
    futurePoints.length === 0;

  const eventFlagFrac = row.eventOverlay
    ? axis.dateToFrac(row.eventOverlay.event.date)
    : null;

  return (
    <div className="min-w-0">
      <div
        className="relative w-full overflow-hidden rounded"
        style={{ height: `${height}px` }}
      >
        <PlotZoneBackground axis={axis} />

        <svg
          viewBox={`0 0 ${SVG_WIDTH} ${height}`}
          preserveAspectRatio="none"
          aria-hidden="true"
          className="relative block h-full w-full"
        >
          {/* 気温の季節の帯（平年の幅） */}
          {climatologyPolygons.map((poly, idx) => (
            <polygon
              key={`clim-${idx}`}
              data-hero-band="climatology"
              points={poly}
              fill={COLOR_GOLD_LINE}
              fillOpacity={0.22}
            />
          ))}

          {/* 月次の季節の帯（例年の前月比の幅：ごく薄い細い帯 opacity 0.12） */}
          {monthlySeasonPolygon && (
            <polygon
              data-hero-band="monthly-season"
              points={monthlySeasonPolygon}
              fill={COLOR_GOLD_LINE}
              fillOpacity={0.12}
            />
          )}

          {/* 扇形の帯（紺の濃淡：90%を薄く、中央50%を濃くし、50%の外縁に細い金の線。予測線は引かない） */}
          {fanPolygons && (
            <>
              <polygon
                data-hero-band="fan-90"
                points={fanPolygons.outer90}
                fill={COLOR_FAN_NAVY}
                fillOpacity={FAN_90_OPACITY}
              />
              <polygon
                data-hero-band="fan-50"
                points={fanPolygons.inner50}
                fill={COLOR_FAN_NAVY}
                fillOpacity={FAN_50_OPACITY}
              />
              <polyline
                data-hero-band="fan-50-edge"
                points={fanPolygons.upper50}
                fill="none"
                stroke={COLOR_GOLD_LINE}
                strokeOpacity={0.7}
                strokeWidth={1}
                vectorEffect="non-scaling-stroke"
              />
              <polyline
                data-hero-band="fan-50-edge"
                points={fanPolygons.lower50}
                fill="none"
                stroke={COLOR_GOLD_LINE}
                strokeOpacity={0.7}
                strokeWidth={1}
                vectorEffect="non-scaling-stroke"
              />
            </>
          )}

          {/* イベント前後の平均（25〜75%の薄い幅＋橙の線） */}
          {eventShapes && (
            <>
              <polygon
                data-hero-band="event-iqr"
                points={eventShapes.bandPolygon}
                fill={COLOR_EVENT_ORANGE}
                fillOpacity={0.22}
              />
              <polyline
                data-hero-line="event-avg"
                points={eventShapes.meanLine}
                fill="none"
                stroke={COLOR_EVENT_ORANGE}
                strokeWidth={1.5}
                strokeDasharray="3 2"
                vectorEffect="non-scaling-stroke"
              />
            </>
          )}

          {/* テクニカル指標（ボリンジャー帯・過去によく止まった水準・移動平均の細線） */}
          {row.indicators && bounds && valueToY && (
            <IndicatorOverlaySvg
              overlay={row.indicators}
              axis={axis}
              bounds={bounds}
              valueToY={valueToY}
            />
          )}

          {/* 過去の実線またはローソク足 */}
          {drawCandles && valueToY && row.candles && (
            <CandlestickGroup
              candles={row.candles}
              axis={axis}
              valueToY={valueToY}
              seriesId={row.id}
            />
          )}
          {!drawCandles && pastSvgPoints && (
            <polyline
              data-hero-line="past"
              points={pastSvgPoints}
              fill="none"
              stroke={COLOR_NAVY_LINE}
              strokeOpacity={stlTrendSvgPoints ? 0.42 : 1}
              strokeWidth={isSpark ? 1.4 : 1.6}
              vectorEffect="non-scaling-stroke"
            />
          )}

          {/* 月次行の STL 傾向線（?stl=1 のときだけ重ね描き：紺の細い実線で濃さを変える） */}
          {stlTrendSvgPoints && (
            <polyline
              data-hero-line="stl-trend"
              points={stlTrendSvgPoints}
              fill="none"
              stroke={COLOR_NAVY}
              strokeOpacity={0.95}
              strokeWidth={1.7}
              vectorEffect="non-scaling-stroke"
            />
          )}

          {/* 未来予報または最新月→今日の点線 */}
          {dashedSvgPoints && (
            <polyline
              data-hero-line="dashed"
              points={dashedSvgPoints}
              fill="none"
              stroke={COLOR_NAVY_LINE}
              strokeWidth={isSpark ? 1.3 : 1.4}
              strokeDasharray="4 3"
              vectorEffect="non-scaling-stroke"
            />
          )}

          {/* 流れが変わった時期の短い縦印（上端から 6〜7px、金の細線、最大3つ） */}
          <ChangePointTicksSvg
            changePoints={row.changePoints}
            axis={axis}
            tickHeight={isSpark ? 6 : 7}
            rowId={row.id}
          />
        </svg>

        {/* HTML の点（伸びて歪まないように span で置く） */}
        {valueToY &&
          dotPoints.map((pt) => {
            const leftPct = fracToPercent(axis.dateToFrac(pt.date));
            const topPct = `${((valueToY(pt.value) / height) * 100).toFixed(2)}%`;
            return (
              <span
                key={`dot-${pt.date}`}
                data-date={pt.date}
                aria-hidden="true"
                className="pointer-events-none absolute rounded-full"
                style={{
                  left: leftPct,
                  top: topPct,
                  width: `${dotSize}px`,
                  height: `${dotSize}px`,
                  transform: "translate(-50%, -50%)",
                  backgroundColor: COLOR_NAVY_LINE,
                  boxShadow: dotHalo
                    ? "0 0 0 1px var(--wg-surface, #ffffff)"
                    : undefined,
                }}
              />
            );
          })}

        {/* USDJPY 次のイベントの小さな旗 */}
        {row.eventOverlay && eventFlagFrac !== null && (
          <>
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0"
              style={{
                left: fracToPercent(eventFlagFrac),
                width: "1px",
                backgroundColor: COLOR_EVENT_ORANGE,
                opacity: 0.75,
              }}
            />
            <span
              data-hero-flag="event"
              data-date={row.eventOverlay.event.date}
              title={`${formatMonthDay(row.eventOverlay.event.date)} ${row.eventOverlay.event.label}`}
              className="absolute top-0.5 whitespace-nowrap rounded px-1 text-[10px] font-semibold leading-tight"
              style={{
                left: fracToPercent(eventFlagFrac),
                transform: edgeTranslateX(eventFlagFrac),
                backgroundColor: "rgba(251, 245, 230, 0.94)",
                color: COLOR_GOLD_INK,
                border: `1px solid ${COLOR_GOLD_LINE}`,
              }}
            >
              {shortEventLabel(row.eventOverlay.event.label)}
            </span>
          </>
        )}

        {!isFailed && row.fanInsufficient && !fanPolygons && (
          <span
            data-hero-fan-insufficient="true"
            className="pointer-events-none absolute inset-y-0 right-1.5 flex items-center text-[10px] leading-none text-ink-muted"
          >
            {INSUFFICIENT_TEXT}
          </span>
        )}

        {isFailed && (
          <span className="absolute inset-0 flex items-center justify-center text-[10px] text-ink-muted">
            {FAILED_TEXT}
          </span>
        )}
      </div>
    </div>
  );
}

function rateSeriesColor(id: HeroSubSeries["id"]): string {
  return id === "us10y" ? COLOR_NAVY_LINE : COLOR_JP_RATE_LINE;
}

function RatesPlot({ row, axis }: { row: HeroRow; axis: HeroAxis }) {
  const height = LINE_SVG_HEIGHT;
  const series = row.series ?? [];
  const bounds = computeMultiSeriesYBounds(series, axis);
  const valueToY = bounds ? makeValueToY(bounds, height, PLOT_PAD_Y) : null;

  const rendered = series.map((s) => {
    const color = rateSeriesColor(s.id);
    const drawCandles = Boolean(
      s.candles && shouldDrawCandles(s.candles.length),
    );
    const pastSvgPoints =
      !drawCandles && valueToY && s.points.length >= 2
        ? pointsToSvgAttr(
            s.points.map((p) => ({
              x: axis.dateToFrac(p.date) * SVG_WIDTH,
              y: valueToY(p.value),
            })),
          )
        : null;
    const fanPolygons =
      valueToY && s.fan
        ? buildFanPolygons(
            s.fan,
            axis,
            valueToY,
            height,
            RATES_FAN_HEIGHT_RATIO,
          )
        : null;
    return { sub: s, color, drawCandles, pastSvgPoints, fanPolygons };
  });

  const allFailed =
    series.length === 0 ||
    series.every(
      (s) => s.today.valueText === FAILED_TEXT && s.points.length === 0,
    );

  const insuffSubs = rendered.filter(
    ({ sub, fanPolygons }) =>
      sub.today.valueText !== FAILED_TEXT &&
      sub.fanInsufficient &&
      !fanPolygons,
  );
  const ratesInsuffLabel =
    insuffSubs.length === 0
      ? null
      : insuffSubs.length === series.length
        ? INSUFFICIENT_TEXT
        : `${insuffSubs.map(({ sub }) => sub.shortLabel).join("・")}：${INSUFFICIENT_TEXT}`;

  return (
    <div className="min-w-0">
      <div
        className="relative w-full overflow-hidden rounded"
        style={{ height: `${height}px` }}
      >
        <PlotZoneBackground axis={axis} />

        <svg
          viewBox={`0 0 ${SVG_WIDTH} ${height}`}
          preserveAspectRatio="none"
          aria-hidden="true"
          className="relative block h-full w-full"
        >
          {/* 扇形（2系列それぞれ。塗りは紺の濃淡、縁の色で米国・日本を区別） */}
          {rendered.map(({ sub, color, fanPolygons }) =>
            fanPolygons ? (
              <g key={`fan-${sub.id}`}>
                <polygon
                  data-hero-band="fan-90"
                  data-hero-series={sub.id}
                  points={fanPolygons.outer90}
                  fill={COLOR_FAN_NAVY}
                  fillOpacity={FAN_90_OPACITY}
                />
                <polygon
                  data-hero-band="fan-50"
                  data-hero-series={sub.id}
                  points={fanPolygons.inner50}
                  fill={COLOR_FAN_NAVY}
                  fillOpacity={FAN_50_OPACITY}
                />
                <polyline
                  data-hero-band="fan-50-edge"
                  data-hero-series={sub.id}
                  points={fanPolygons.upper50}
                  fill="none"
                  stroke={color}
                  strokeOpacity={0.85}
                  strokeWidth={1}
                  vectorEffect="non-scaling-stroke"
                />
                <polyline
                  data-hero-band="fan-50-edge"
                  data-hero-series={sub.id}
                  points={fanPolygons.lower50}
                  fill="none"
                  stroke={color}
                  strokeOpacity={0.85}
                  strokeWidth={1}
                  vectorEffect="non-scaling-stroke"
                />
              </g>
            ) : null,
          )}

          {/* テクニカル指標（ボリンジャー帯・過去によく止まった水準・移動平均の細線） */}
          {bounds &&
            valueToY &&
            rendered.map(({ sub }) =>
              sub.indicators ? (
                <IndicatorOverlaySvg
                  key={`ind-${sub.id}`}
                  overlay={sub.indicators}
                  axis={axis}
                  bounds={bounds}
                  valueToY={valueToY}
                  seriesId={sub.id}
                />
              ) : null,
            )}

          {/* 過去の実線またはローソク足（米国＝紺、日本＝金） */}
          {rendered.map(({ sub, color, drawCandles, pastSvgPoints }) =>
            drawCandles && valueToY && sub.candles ? (
              <CandlestickGroup
                key={`candles-${sub.id}`}
                candles={sub.candles}
                axis={axis}
                valueToY={valueToY}
                seriesId={sub.id}
              />
            ) : pastSvgPoints ? (
              <polyline
                key={`line-${sub.id}`}
                data-hero-line="past"
                data-hero-series={sub.id}
                points={pastSvgPoints}
                fill="none"
                stroke={color}
                strokeWidth={sub.id === "us10y" ? 1.7 : 1.5}
                vectorEffect="non-scaling-stroke"
              />
            ) : null,
          )}

          {/* 流れが変わった時期の短い縦印（上端から 7px、金の細線、最大3つ） */}
          <ChangePointTicksSvg
            changePoints={row.changePoints}
            axis={axis}
            tickHeight={7}
            rowId={row.id}
          />
        </svg>

        {!allFailed && ratesInsuffLabel && (
          <span
            data-hero-fan-insufficient="true"
            className="pointer-events-none absolute bottom-0.5 right-1.5 text-[10px] leading-none text-ink-muted"
          >
            {ratesInsuffLabel}
          </span>
        )}

        {allFailed && (
          <span className="absolute inset-0 flex items-center justify-center text-[10px] text-ink-muted">
            {FAILED_TEXT}
          </span>
        )}
      </div>
    </div>
  );
}

export interface PlacedFlag {
  readonly flag: HeroFlag;
  readonly label: string;
  readonly frac: number;
  readonly lane: number;
  readonly transform: string;
  readonly leftPx: number;
  readonly rightPx: number;
}

interface CandidatePlacement {
  readonly transform: string;
  readonly leftPx: number;
  readonly rightPx: number;
}

function buildFlagCandidates(
  x: number,
  widthPx: number,
  refWidthPx: number,
): CandidatePlacement[] {
  const raw: CandidatePlacement[] = [
    // ピン位置は日付のまま、右寄せ（左側に伸ばす）を最優先して後続の余白を確保
    {
      transform: "translateX(-100%)",
      leftPx: x - widthPx,
      rightPx: x,
    },
    {
      transform: "translateX(-50%)",
      leftPx: x - widthPx / 2,
      rightPx: x + widthPx / 2,
    },
    {
      transform: "translateX(0%)",
      leftPx: x,
      rightPx: x + widthPx,
    },
  ];
  return raw.filter((c) => c.leftPx >= -0.5 && c.rightPx <= refWidthPx + 0.5);
}

interface ChosenFlagPlacement {
  readonly lane: number;
  readonly label: string;
  readonly placement: CandidatePlacement;
}

function pickFlagPlacement(
  labelTiers: readonly string[],
  x: number,
  refWidthPx: number,
  laneRightEdges: readonly number[],
): ChosenFlagPlacement | null {
  for (const label of labelTiers) {
    const widthPx = estimateFlagWidthPx(label);
    const candidates = buildFlagCandidates(x, widthPx, refWidthPx);
    let best: ChosenFlagPlacement | null = null;

    for (const candidate of candidates) {
      for (let lane = 0; lane < MAX_FLAG_LANES; lane++) {
        if (
          candidate.leftPx >=
          laneRightEdges[lane] + SCHEDULE_FLAG_GAP_PX - 0.05
        ) {
          if (
            best === null ||
            candidate.rightPx < best.placement.rightPx - 0.05 ||
            (Math.abs(candidate.rightPx - best.placement.rightPx) <= 0.05 &&
              lane < best.lane)
          ) {
            best = { lane, label, placement: candidate };
          }
        }
      }
    }

    if (best !== null) return best;
  }
  return null;
}

/**
 * 予定の旗を最大2段（MAX_FLAG_LANES）に重なりゼロで配置する。
 * 各旗は短いラベル・右寄せ（ピン位置固定）を活用して 2 段に収める。
 */
export function layoutScheduleFlags(
  flags: readonly HeroFlag[],
  dateToFrac: (date: string) => number,
  refWidthPx: number = SCHEDULE_REF_WIDTH_PX,
): { placed: PlacedFlag[]; laneCount: number } {
  // 引越し目安は近い順に最大2つまで
  let moveCount = 0;
  const filtered: HeroFlag[] = [];
  for (const f of flags) {
    if (f.kind === "move") {
      if (moveCount >= 2) continue;
      moveCount += 1;
    }
    filtered.push(f);
  }

  const laneRightEdges: number[] = Array.from(
    { length: MAX_FLAG_LANES },
    () => Number.NEGATIVE_INFINITY,
  );
  const placed: PlacedFlag[] = [];
  let usedLanes = 0;

  for (const flag of filtered) {
    const frac = dateToFrac(flag.date);
    const x = frac * refWidthPx;
    const primaryLabel = shortFlagLabel(flag);
    const fallbackLabel = compactFlagLabel(flag);
    const labelTiers =
      primaryLabel === fallbackLabel
        ? [primaryLabel]
        : [primaryLabel, fallbackLabel];

    const best = pickFlagPlacement(labelTiers, x, refWidthPx, laneRightEdges);
    if (!best) continue;

    laneRightEdges[best.lane] = best.placement.rightPx;
    if (best.lane + 1 > usedLanes) usedLanes = best.lane + 1;

    placed.push({
      flag,
      label: best.label,
      frac,
      lane: best.lane,
      transform: best.placement.transform,
      leftPx: best.placement.leftPx,
      rightPx: best.placement.rightPx,
    });
  }

  return { placed, laneCount: Math.max(1, usedLanes) };
}

function isCalendarMark(mark: HeroMark): boolean {
  return mark.kind === "lucky" || mark.kind === "doyou";
}

function KoyomiEventsPlot({ row, axis }: { row: HeroRow; axis: HeroAxis }) {
  const height = KOYOMI_EVENTS_HEIGHT;
  const rawMarks = row.marks ?? [];

  const rawCalendar = rawMarks.filter(isCalendarMark);
  const rawAstro = rawMarks.filter((m) => !isCalendarMark(m));

  // 1年・5年表示では大安のみの印を出さない（天赦日・一粒万倍日・凶日のみ残す）
  const filteredCalendar =
    axis.range === "1y" || axis.range === "5y"
      ? rawCalendar.filter(
          (m) =>
            m.tone === "bad" ||
            m.label.includes("天赦日") ||
            m.label.includes("一粒万倍日"),
        )
      : rawCalendar;

  const calendarRanges = filteredCalendar.filter(
    (m) => m.endDate && m.endDate > m.date,
  );
  const calendarPoints = thinPointMarks(
    "calendar",
    filteredCalendar.filter((m) => !m.endDate || m.endDate <= m.date),
    axis.dateToFrac,
  );

  const astroRanges = rawAstro.filter((m) => m.endDate && m.endDate > m.date);
  const astroPoints = thinPointMarks(
    "astro",
    rawAstro.filter((m) => !m.endDate || m.endDate <= m.date),
    axis.dateToFrac,
  );

  const { placed } = layoutScheduleFlags(row.flags ?? [], axis.dateToFrac);
  const showEclipseText = axis.range === "3m";

  return (
    <div className="min-w-0">
      <div
        className="relative w-full overflow-hidden rounded"
        style={{ height: `${height}px` }}
      >
        <PlotZoneBackground axis={axis} />

        <svg
          viewBox={`0 0 ${SVG_WIDTH} ${height}`}
          preserveAspectRatio="none"
          aria-hidden="true"
          className="relative block h-full w-full"
        />

        {/* 天文の水星逆行帯（紺） */}
        {astroRanges.map((m, idx) => {
          const startFrac = axis.dateToFrac(m.date);
          const endFrac = axis.dateToFrac(m.endDate ?? m.date);
          const widthFrac = Math.max(0.006, endFrac - startFrac);
          return (
            <span
              key={`astro-range-${m.kind}-${m.date}-${idx}`}
              data-hero-mark={m.kind}
              data-date={m.date}
              title={`${formatMonthDay(m.date)}〜${formatMonthDay(m.endDate ?? m.date)} ${m.label}`}
              className="absolute rounded-sm"
              style={{
                left: fracToPercent(startFrac),
                width: fracToPercent(widthFrac),
                bottom: "1px",
                height: "4px",
                backgroundColor: "rgba(30, 58, 110, 0.28)",
              }}
            />
          );
        })}

        {/* 暦の土用帯（凶日＝赤 hex） */}
        {calendarRanges.map((m, idx) => {
          const startFrac = axis.dateToFrac(m.date);
          const endFrac = axis.dateToFrac(m.endDate ?? m.date);
          const widthFrac = Math.max(0.006, endFrac - startFrac);
          return (
            <span
              key={`cal-range-${m.kind}-${m.date}-${idx}`}
              data-hero-mark={m.kind}
              data-date={m.date}
              title={`${formatMonthDay(m.date)}〜${formatMonthDay(m.endDate ?? m.date)} ${m.label}`}
              className="absolute rounded-sm"
              style={{
                left: fracToPercent(startFrac),
                width: fracToPercent(widthFrac),
                bottom: "1px",
                height: "5px",
                backgroundColor: KOYOMI_BAD_BG,
                borderBottom: `2px solid ${KOYOMI_BAD_HEX}`,
              }}
            />
          );
        })}

        {/* 天文の点・線（上段トラック：新月/満月/節入り/食＝紺と金） */}
        {astroPoints.map((m, idx) => {
          const frac = axis.dateToFrac(m.date);
          const leftPct = fracToPercent(frac);

          if (m.kind === "setsuiri") {
            return (
              <span
                key={`mark-setsuiri-${m.date}-${idx}`}
                data-hero-mark="setsuiri"
                data-date={m.date}
                title={`${formatMonthDay(m.date)} 節入り（${m.label}）`}
                className="absolute inset-y-0.5"
                style={{
                  left: leftPct,
                  width: "1px",
                  backgroundColor: COLOR_GOLD_INK,
                  opacity: 0.65,
                }}
              />
            );
          }

          if (m.kind === "eclipse") {
            if (showEclipseText) {
              return (
                <span
                  key={`mark-eclipse-${m.date}-${idx}`}
                  data-hero-mark="eclipse"
                  data-date={m.date}
                  title={`${formatMonthDay(m.date)} ${m.label}`}
                  className="absolute top-0.5 whitespace-nowrap rounded px-1 text-[10px] font-semibold leading-tight"
                  style={{
                    left: leftPct,
                    transform: edgeTranslateX(frac),
                    backgroundColor: "rgba(251, 245, 230, 0.94)",
                    color: COLOR_GOLD_INK,
                    border: `1px solid ${COLOR_GOLD_LINE}`,
                  }}
                >
                  {m.label}
                </span>
              );
            }
            return (
              <span
                key={`mark-eclipse-${m.date}-${idx}`}
                data-hero-mark="eclipse"
                data-date={m.date}
                title={`${formatMonthDay(m.date)} ${m.label}`}
                className="absolute"
                style={{
                  left: leftPct,
                  top: "11px",
                  width: "7px",
                  height: "7px",
                  transform: "translate(-50%, -50%) rotate(45deg)",
                  backgroundColor: COLOR_GOLD_LINE,
                  border: `1px solid ${COLOR_GOLD_INK}`,
                }}
              />
            );
          }

          if (m.kind === "newMoon") {
            return (
              <span
                key={`mark-newMoon-${m.date}-${idx}`}
                data-hero-mark="newMoon"
                data-date={m.date}
                title={`${formatMonthDay(m.date)} 新月`}
                className="absolute rounded-full"
                style={{
                  left: leftPct,
                  top: "11px",
                  width: "6px",
                  height: "6px",
                  transform: "translate(-50%, -50%)",
                  backgroundColor: COLOR_NAVY,
                }}
              />
            );
          }

          // fullMoon
          return (
            <span
              key={`mark-fullMoon-${m.date}-${idx}`}
              data-hero-mark={m.kind}
              data-date={m.date}
              title={`${formatMonthDay(m.date)} ${m.label}`}
              className="absolute rounded-full"
              style={{
                left: leftPct,
                top: "11px",
                width: "6px",
                height: "6px",
                transform: "translate(-50%, -50%)",
                backgroundColor: "#ffffff",
                border: `1.5px solid ${COLOR_GOLD_INK}`,
              }}
            />
          );
        })}

        {/* 暦の吉日・凶日の点（下段トラック：緑/赤 hex のみ） */}
        {calendarPoints.map((m, idx) => {
          const leftPct = fracToPercent(axis.dateToFrac(m.date));
          const isTensha = m.label.includes("天赦日");
          const size = isTensha ? 7 : 5;
          const color = m.tone === "bad" ? KOYOMI_BAD_HEX : KOYOMI_GOOD_HEX;
          return (
            <span
              key={`cal-mark-${m.kind}-${m.date}-${idx}`}
              data-hero-mark={m.kind}
              data-date={m.date}
              title={`${formatMonthDay(m.date)} ${m.label}`}
              className="absolute rounded-full"
              style={{
                left: leftPct,
                bottom: "8px",
                width: `${size}px`,
                height: `${size}px`,
                transform: "translate(-50%, 0%)",
                backgroundColor: color,
                boxShadow: isTensha
                  ? `0 0 0 1.5px ${COLOR_GOLD_LINE}`
                  : undefined,
              }}
            />
          );
        })}

        {/* 予定の旗（最大2段・重なりゼロ） */}
        {placed.map(({ flag, label, frac, lane, transform }, idx) => {
          const leftPct = fracToPercent(frac);
          const isGold = flag.kind === "sq" || flag.kind === "deadline";
          const topPx = lane === 0 ? 2 : 21;
          return (
            <span key={`flag-wrap-${flag.kind}-${flag.date}-${idx}`}>
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0"
                style={{
                  left: leftPct,
                  width: "1px",
                  backgroundColor: isGold ? COLOR_GOLD_LINE : COLOR_NAVY,
                  opacity: 0.35,
                }}
              />
              <span
                data-hero-flag={flag.kind}
                data-hero-lane={String(lane)}
                data-date={flag.date}
                title={`${formatMonthDay(flag.date)} ${flag.label}（あと${flag.daysUntil}日）`}
                className="absolute z-10 whitespace-nowrap rounded px-[3px] text-[10px] font-semibold leading-tight"
                style={{
                  left: leftPct,
                  top: `${topPx}px`,
                  transform,
                  backgroundColor: isGold
                    ? "rgba(251, 245, 230, 0.94)"
                    : "rgba(235, 240, 250, 0.94)",
                  color: isGold ? COLOR_GOLD_INK : COLOR_NAVY,
                  border: `1px solid ${isGold ? COLOR_GOLD_LINE : COLOR_NAVY}`,
                }}
              >
                {label}
              </span>
            </span>
          );
        })}
      </div>

      {row.beyond && row.beyond.length > 0 && (
        <div className="mt-0.5 flex flex-wrap justify-end gap-x-2 text-[10px] leading-none text-ink-muted">
          {row.beyond.slice(0, 2).map((b) => (
            <span key={`${b.date}-${b.label}`} className="whitespace-nowrap">
              → {b.label}（あと{b.daysUntil}日）
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

function HeroLegend({
  axis,
  rows,
  stlEnabled = false,
  stlToggleHref,
}: {
  axis: HeroAxis;
  rows: readonly HeroRow[];
  stlEnabled?: boolean;
  stlToggleHref?: string;
}) {
  const hasFan = rows.some(
    (r) =>
      Boolean(r.fan) ||
      Boolean(r.series && r.series.some((s) => Boolean(s.fan))),
  );
  const hasCandles = rows.some(
    (r) =>
      Boolean(r.candles && shouldDrawCandles(r.candles.length)) ||
      Boolean(
        r.series &&
        r.series.some((s) =>
          Boolean(s.candles && shouldDrawCandles(s.candles.length)),
        ),
      ),
  );
  const eventRow = rows.find((r) => Boolean(r.eventOverlay));
  const eventOverlay = eventRow?.eventOverlay ?? null;
  const hasClimatology = rows.some((r) => r.seasonBand?.kind === "climatology");
  const hasMonthlyBand = rows.some((r) => r.seasonBand?.kind === "monthly");
  const hasIndicators = rows.some(
    (r) =>
      Boolean(r.indicators) ||
      Boolean(r.series && r.series.some((s) => Boolean(s.indicators))),
  );
  const hasChangePoints = rows.some((r) =>
    Boolean(r.changePoints && r.changePoints.length > 0),
  );
  const pastDensity = axis.pastDays / axis.todayFrac;
  const futureDensity = axis.futureDays / (1 - axis.todayFrac);
  const showFutureZoomNote = futureDensity < pastDensity * 0.8;

  if (
    !hasFan &&
    !hasCandles &&
    !eventOverlay &&
    !hasClimatology &&
    !hasMonthlyBand &&
    !hasIndicators &&
    !hasChangePoints &&
    !showFutureZoomNote &&
    !stlToggleHref
  ) {
    return null;
  }

  return (
    <div
      data-hero-legend="true"
      className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 border-t border-theme-border/40 pt-1 text-[10px] leading-tight text-ink-muted"
    >
      {hasCandles && (
        <span className="inline-flex items-center gap-1">
          <span
            aria-hidden="true"
            data-hero-legend-swatch="candles"
            className="inline-flex items-center gap-0.5"
          >
            <span
              className="inline-block h-2.5 w-1.5 rounded-[1px]"
              style={{ backgroundColor: COLOR_NAVY_LINE }}
            />
            <span
              className="inline-block h-2.5 w-1.5 rounded-[1px]"
              style={{ border: `1px solid ${COLOR_GOLD_LINE}` }}
            />
          </span>
          <span>{CANDLE_CLOSE_CAPTION}</span>
        </span>
      )}
      {hasFan && (
        <span className="inline-flex items-center gap-1">
          <span
            aria-hidden="true"
            data-hero-legend-swatch="fan"
            className="inline-block h-2 w-3 shrink-0 rounded-sm"
            style={{
              backgroundColor: `color-mix(in srgb, ${COLOR_FAN_NAVY} 55%, transparent)`,
              border: `1px solid ${COLOR_FAN_NAVY}`,
            }}
          />
          <span>{FAN_BAND_CAPTION}</span>
        </span>
      )}
      {eventOverlay && (
        <span className="inline-flex items-center gap-1">
          <span
            aria-hidden="true"
            className="inline-block h-0.5 w-3 shrink-0"
            style={{ backgroundColor: COLOR_EVENT_ORANGE }}
          />
          <span>
            {eventOverlay.ok
              ? eventOverlay.label
              : `${eventOverlay.event.label} ${formatMonthDay(eventOverlay.event.date)}：${eventOverlay.reason ?? "例が少ない"}`}
          </span>
        </span>
      )}
      {hasClimatology && (
        <span className="inline-flex items-center gap-1">
          <span
            aria-hidden="true"
            className="inline-block h-2 w-3 shrink-0 rounded-sm"
            style={{
              backgroundColor: "rgba(201, 165, 74, 0.35)",
              border: "1px solid rgba(201, 165, 74, 0.6)",
            }}
          />
          <span>{WEATHER_BAND_CAPTION}</span>
        </span>
      )}
      {hasMonthlyBand && (
        <span className="inline-flex items-center gap-1">
          <span
            aria-hidden="true"
            className="inline-block h-2 w-3 shrink-0 rounded-sm"
            style={{
              backgroundColor: "rgba(201, 165, 74, 0.25)",
              border: "1px solid rgba(201, 165, 74, 0.5)",
            }}
          />
          <span>{MONTHLY_BAND_CAPTION}</span>
        </span>
      )}
      {hasIndicators && (
        <span data-hero-legend-indicators="true">
          {INDICATOR_LEGEND_CAPTION}
        </span>
      )}
      {hasChangePoints && (
        <span
          data-hero-legend-changepoint="true"
          className="inline-flex items-center gap-1"
        >
          <span
            aria-hidden="true"
            className="inline-block h-2.5 w-0.5 shrink-0"
            style={{ backgroundColor: COLOR_GOLD_LINE }}
          />
          <span>{CHANGEPOINT_LEGEND_CAPTION}</span>
        </span>
      )}
      {showFutureZoomNote && <span>{FUTURE_ZOOM_NOTE}</span>}
      {stlToggleHref && (
        <BunsekiQueryButton
          href={stlToggleHref}
          data-hero-stl-toggle="true"
          aria-pressed={stlEnabled}
          className={
            stlEnabled
              ? "inline-flex items-center rounded border border-accent bg-accent px-1.5 py-0.5 text-[10px] font-semibold text-on-accent"
              : "inline-flex items-center rounded border border-theme-border bg-theme-subtle px-1.5 py-0.5 text-[10px] font-medium text-accent hover:border-accent"
          }
        >
          {stlEnabled ? "傾向線 切" : "傾向線 入"}
        </BunsekiQueryButton>
      )}
    </div>
  );
}

export interface HeroTimelineProps {
  axis: HeroAxis;
  rows: readonly HeroRow[];
  weatherSky?: string | null;
  stlEnabled?: boolean;
  stlToggleHref?: string;
  /** 全行の直下（凡例の前）に置く追加行（今日の時間足の帯など） */
  afterRows?: ReactNode;
}

export function HeroTimeline({
  axis,
  rows,
  weatherSky,
  stlEnabled = false,
  stlToggleHref,
  afterRows,
}: HeroTimelineProps) {
  const orderedRows = orderHeroRows(rows);

  return (
    <div data-hero-timeline="true" className="min-w-0">
      <AxisHeader axis={axis} />

      <div>
        {orderedRows.map((row, idx) => {
          const rowAttr = heroRowAttrId(row.id);
          const isFailed = row.today.valueText === FAILED_TEXT;
          const isSpark = row.kind === "monthly";
          const isRates = row.kind === "rates";
          const summaryWords = buildTodayWords(row);
          const indicatorWord = isFailed
            ? undefined
            : row.today.indicatorShortWord;
          const rowExistingWordCount =
            (row.today.position?.word ? 1 : 0) +
            (row.today.regime?.text ? 1 : 0) +
            (indicatorWord ? 1 : 0);
          const fanVolWord =
            !isFailed && row.today.fanVolatilityWord && rowExistingWordCount < 3
              ? row.today.fanVolatilityWord
              : undefined;

          let displayValue: string;
          if (row.id === "weather" && !isFailed && weatherSky) {
            displayValue = `${weatherSky} ${row.today.valueText}`;
          } else {
            displayValue = row.today.valueText;
          }

          const hasDivider = idx > 0 && GROUP_DIVIDER_BEFORE.has(row.id);

          return (
            <div
              key={row.id}
              data-hero-row={rowAttr}
              data-hero-draw-as={row.drawAs}
              className={`grid min-w-0 grid-cols-[auto_minmax(0,1fr)] items-center gap-x-2 gap-y-0.5 py-0.5 md:grid-cols-[7.5rem_minmax(0,1fr)_9.25rem] xl:grid-cols-[7.5rem_minmax(0,1fr)_12.5rem] md:gap-y-0 ${
                hasDivider ? "mt-0.5 border-t border-theme-border/45 pt-1" : ""
              }`}
            >
              {/* ラベル列（モバイル：1行目左、デスクトップ：左列 7.5rem・行名優先） */}
              <div className="min-w-0 md:order-1">
                <div className="flex flex-wrap items-baseline gap-x-1 leading-tight">
                  <span className="text-xs font-bold text-ink">
                    {row.label}
                  </span>
                  {row.subLabel && (
                    <span className="text-[10px] font-normal text-ink-muted">
                      {row.subLabel}
                    </span>
                  )}
                </div>
              </div>

              {/* 今日の値・言葉の判定（モバイル：1行目右、デスクトップ：右列 9.25rem、xl 以上は 12.5rem・折り返し可。広い画面で金利の判定が 5 行に折れて下の行に迫っていたため） */}
              <div className="min-w-0 text-right md:order-3">
                {isRates ? (
                  <div className="space-y-0.5">
                    {(row.series ?? []).map((sub) => {
                      const subFailed = sub.today.valueText === FAILED_TEXT;
                      const subWords = buildRateSubWords(sub);
                      const subIndicatorWord = subFailed
                        ? undefined
                        : sub.today.indicatorShortWord;
                      const subExistingWordCount =
                        (sub.today.position?.word ? 1 : 0) +
                        (sub.today.regime?.trend ? 1 : 0) +
                        (subIndicatorWord ? 1 : 0);
                      const subFanVolWord =
                        !subFailed &&
                        sub.today.fanVolatilityWord &&
                        subExistingWordCount < 3
                          ? sub.today.fanVolatilityWord
                          : undefined;
                      const color = rateSeriesColor(sub.id);
                      const fullTitle = [
                        sub.label,
                        sub.today.valueText,
                        sub.today.position?.word,
                        sub.today.regime?.text,
                        subIndicatorWord,
                        subFanVolWord,
                      ]
                        .filter(Boolean)
                        .join(" ");
                      return (
                        <div
                          key={sub.id}
                          data-hero-rate-summary={sub.id}
                          title={fullTitle}
                          className="flex flex-wrap items-baseline justify-end gap-x-1 leading-tight"
                        >
                          <span className="inline-flex items-center gap-1">
                            <span
                              aria-hidden="true"
                              className="inline-block h-0.5 w-2 shrink-0 rounded-full"
                              style={{ backgroundColor: color }}
                            />
                            <span
                              className={`text-[11px] font-semibold ${subFailed ? "text-ink-muted" : "text-ink"}`}
                            >
                              {sub.shortLabel} {sub.today.valueText}
                            </span>
                          </span>
                          {(subWords || subIndicatorWord || subFanVolWord) && (
                            <span className="text-[10px] text-ink-muted">
                              {subWords}
                              {subIndicatorWord && (
                                <>
                                  {subWords ? "／" : ""}
                                  <span
                                    data-hero-indicator-word="true"
                                    data-hero-series={sub.id}
                                    className="font-medium text-accent"
                                  >
                                    {subIndicatorWord}
                                  </span>
                                </>
                              )}
                              {subFanVolWord && (
                                <>
                                  {subWords || subIndicatorWord ? "／" : ""}
                                  <span
                                    data-hero-fan-vol="true"
                                    data-hero-series={sub.id}
                                  >
                                    {subFanVolWord}
                                  </span>
                                </>
                              )}
                            </span>
                          )}
                        </div>
                      );
                    })}
                    {row.relation && (
                      <div className="text-[10px] leading-tight text-ink-muted">
                        {row.relation}
                      </div>
                    )}
                  </div>
                ) : isSpark ? (
                  <div className="flex flex-wrap items-baseline justify-end gap-x-1.5 leading-tight">
                    <span
                      className={`text-[11px] font-semibold ${isFailed ? "text-ink-muted" : "text-ink"}`}
                    >
                      {displayValue}
                    </span>
                    {(summaryWords || indicatorWord) && (
                      <span className="text-[10px] text-ink-muted">
                        {summaryWords}
                        {indicatorWord && (
                          <>
                            {summaryWords ? "／" : ""}
                            <span
                              data-hero-indicator-word="true"
                              className="font-medium text-accent"
                            >
                              {indicatorWord}
                            </span>
                          </>
                        )}
                      </span>
                    )}
                  </div>
                ) : (
                  <>
                    <div
                      className={`text-[11px] font-semibold leading-tight ${isFailed ? "text-ink-muted" : "text-ink"}`}
                    >
                      {displayValue}
                    </div>
                    {(summaryWords || indicatorWord || fanVolWord) && (
                      <div className="text-[10px] leading-tight text-ink-muted">
                        {summaryWords}
                        {indicatorWord && (
                          <>
                            {summaryWords ? "／" : ""}
                            <span
                              data-hero-indicator-word="true"
                              className="font-medium text-accent"
                            >
                              {indicatorWord}
                            </span>
                          </>
                        )}
                        {fanVolWord && (
                          <>
                            {summaryWords || indicatorWord ? "／" : ""}
                            <span data-hero-fan-vol="true">{fanVolWord}</span>
                          </>
                        )}
                      </div>
                    )}
                    {row.relation && (
                      <div className="text-[10px] leading-tight text-ink-muted">
                        {row.relation}
                      </div>
                    )}
                  </>
                )}
              </div>

              {/* 描画域（モバイル：2行目全幅、デスクトップ：中央列 1fr） */}
              <div className="col-span-2 min-w-0 md:order-2 md:col-span-1">
                {row.kind === "koyomi-events" ? (
                  <KoyomiEventsPlot row={row} axis={axis} />
                ) : row.kind === "rates" ? (
                  <RatesPlot row={row} axis={axis} />
                ) : (
                  <LineOrMonthlyPlot row={row} axis={axis} />
                )}
              </div>
            </div>
          );
        })}
      </div>

      {afterRows}

      <HeroLegend
        axis={axis}
        rows={orderedRows}
        stlEnabled={stlEnabled}
        stlToggleHref={stlToggleHref}
      />
    </div>
  );
}
