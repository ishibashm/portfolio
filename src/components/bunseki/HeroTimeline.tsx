import { diffDays } from "@/lib/bunseki/anomalyRules";
import type { DatePoint } from "@/lib/bunseki/correlation";
import {
  axisTicks,
  type ClimatologyPoint,
  type FanBand,
  type HeroAxis,
  type HeroBeyondItem,
  type HeroEventOverlay,
  type HeroFlag,
  type HeroMark,
  type HeroRow,
  type HeroRowId,
  type MonthlySeasonBand,
} from "@/lib/bunseki/hero";

export const SVG_WIDTH = 1000;
export const LINE_SVG_HEIGHT = 52;
export const MARK_SVG_HEIGHT = 28;
const PLOT_PAD_Y = 4;
/** 印の最小間隔：360px 描画幅で 6px 以上の余白を確保（中心間約 8px 相当）。 */
export const MIN_MARK_FRAC_GAP = 0.022;
const MAX_WEEKLY_DOTS = 45;
const MONTHLY_BAND_MAX_RATIO = 0.15;
const MAX_FAN_HEIGHT_RATIO = 0.66;
const FAN_YBOUNDS_PAST_RATIO = 0.6;
export const SCHEDULE_REF_WIDTH_PX = 295;
export const SCHEDULE_FLAG_GAP_PX = 6;
const SCHEDULE_LANE_STEP_PX = 17;

// 紺と金が基調。緑・赤は暦・方位の行の吉凶の印のみ hex で直接指定する。
const COLOR_NAVY = "#1e3a6e";
const COLOR_NAVY_LINE = "var(--wg-accent, #1e3a6e)";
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
const FAILED_TEXT = "取得できませんでした";

/**
 * 375幅の最初の画面（高さ812）に 天気・暦方位・ドル円・予定 の4行が収まる表示順。
 */
export const HERO_ROW_DISPLAY_ORDER: readonly HeroRowId[] = [
  "weather",
  "calendar",
  "usdjpy",
  "schedule",
  "astro",
  "us10y",
  "jp10y",
  "cot-jpy",
  "watcher",
  "cpi",
  "housing",
];

const ORDER_INDEX = new Map<HeroRowId, number>(
  HERO_ROW_DISPLAY_ORDER.map((id, idx) => [id, idx]),
);

export function heroRowAttrId(id: HeroRowId): string {
  if (id === "calendar") return "koyomi";
  if (id === "schedule") return "events";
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

function markPriority(rowId: HeroRowId, mark: HeroMark): number {
  if (rowId === "calendar") {
    // 優先順位：天赦日 ＞ 凶日 ＞ 一粒万倍日 ＞ 大安
    if (mark.label.includes("天赦日")) return 4;
    if (mark.tone === "bad") return 3;
    if (mark.label.includes("一粒万倍日")) return 2;
    if (mark.label.includes("大安")) return 1;
    return 0;
  }
  if (rowId === "astro") {
    if (mark.kind === "eclipse") return 4;
    if (mark.kind === "setsuiri") return 3;
    if (mark.kind === "newMoon" || mark.kind === "fullMoon") return 2;
    return 1;
  }
  return 1;
}

/**
 * 密集する点マークを間引く。隣の印との間隔が minFracGap（既定 6px 相当）未満なら
 * 優先度の高い（稀な）印を残す。
 */
export function thinPointMarks(
  rowId: HeroRowId,
  marks: readonly HeroMark[],
  dateToFrac: (date: string) => number,
  minFracGap: number = MIN_MARK_FRAC_GAP,
): HeroMark[] {
  const ranked = marks
    .map((m) => ({
      mark: m,
      frac: dateToFrac(m.date),
      priority: markPriority(rowId, m),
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

  for (const p of row.points ?? []) pushObs(p.value);
  for (const p of row.futurePoints ?? []) pushObs(p.value);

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

function makeValueToY(bounds: YBounds, height: number): (v: number) => number {
  const usable = height - PLOT_PAD_Y * 2;
  const span = bounds.max - bounds.min;
  return (v: number) => PLOT_PAD_Y + ((bounds.max - v) / span) * usable;
}

function pointsToSvgAttr(pts: readonly { x: number; y: number }[]): string {
  return pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");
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
): FanPolygonShapes | null {
  const valid = fan.points.filter(
    (p) => p.date >= axis.today && p.date <= axis.to,
  );
  if (valid.length === 0) return null;

  const anchorY = valueToY(fan.anchorValue);
  const maxFanPx = height * MAX_FAN_HEIGHT_RATIO;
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

function shortBeyondLabel(item: HeroBeyondItem): string {
  if (item.label.includes("確定申告")) {
    return `申告 ${formatMonthDay(item.date)}`;
  }
  if (item.label.includes("引越し")) {
    return `引越し ${formatMonthDay(item.date)}`;
  }
  return item.label;
}

function shortEventLabel(label: string): string {
  if (label.startsWith("節入り")) return "節入り";
  return label;
}

function formatScheduleRightText(row: HeroRow): string {
  const firstFlag = row.flags?.[0];
  if (firstFlag) {
    const short = shortFlagLabel(firstFlag);
    return firstFlag.daysUntil === 0
      ? `本日：${short}`
      : `次：${short}（あと${firstFlag.daysUntil}日）`;
  }
  const firstBeyond = row.beyond?.[0];
  if (firstBeyond) {
    const short = shortBeyondLabel(firstBeyond);
    return `次：${short}（あと${firstBeyond.daysUntil}日）`;
  }
  return row.today.valueText;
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

  if (
    row.id === "usdjpy" ||
    row.id === "us10y" ||
    row.id === "jp10y" ||
    row.id === "cot-jpy"
  ) {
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
  let px = 10; // px-1 (8px) + border (2px)
  for (const ch of label) {
    if (ch === " ") {
      px += 4;
    } else if (ch.charCodeAt(0) > 127) {
      px += 10.5;
    } else {
      px += 6.5;
    }
  }
  return px;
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
  const showFutureZoomNote = axis.range === "1y" || axis.range === "5y";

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
    <div className="grid min-w-0 grid-cols-1 border-b border-theme-border pb-1 md:grid-cols-[9.5rem_minmax(0,1fr)_12rem] md:items-end md:gap-x-3">
      <div className="hidden text-[11px] font-semibold text-ink-muted md:block">
        項目
      </div>
      <div className="min-w-0">
        {showFutureZoomNote && (
          <div className="mb-0.5 text-right text-[10px] leading-tight text-ink-muted">
            {FUTURE_ZOOM_NOTE}
          </div>
        )}
        <div className="relative h-8 w-full min-w-0 overflow-hidden rounded-t">
          <PlotZoneBackground axis={axis} />

          {/* 過去ラベル */}
          <span
            className="absolute top-0.5 text-[10px] font-medium text-ink-muted"
            style={{ left: "4px" }}
          >
            過去
          </span>

          {/* 今日ラベル（金の縦線の上：左から 72% 固定） */}
          <span
            data-hero-today-label="true"
            data-date={axis.today}
            className="absolute top-0.5 whitespace-nowrap rounded px-1 text-[10px] font-bold"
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
            className="absolute top-0.5 whitespace-nowrap text-[10px] font-semibold"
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
      <div className="hidden text-right text-[11px] font-semibold text-ink-muted md:block">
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
  const height = LINE_SVG_HEIGHT;
  const pastPoints = row.points ?? [];
  const futurePoints = row.futurePoints ?? [];

  const clampedMonthlyBand =
    row.seasonBand?.kind === "monthly"
      ? clampMonthlySeasonBand(row.seasonBand.band, pastPoints, axis)
      : null;

  const bounds = computeYBounds(row, axis, clampedMonthlyBand);
  const valueToY = bounds ? makeValueToY(bounds, height) : null;

  let pastSvgPoints: string | null = null;
  let monthlyVisibleDots: DatePoint[] = [];
  let monthlyFallbackBefore: DatePoint | null = null;

  if (valueToY) {
    if (row.kind === "monthly") {
      const mCoords = buildMonthlyPastLineCoords(pastPoints, axis, valueToY);
      pastSvgPoints = mCoords.linePoints;
      monthlyVisibleDots = mCoords.visibleDots;
      monthlyFallbackBefore = mCoords.fallbackLeftPoint;
    } else if (pastPoints.length >= 2) {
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
  } else if (row.kind === "monthly" && monthlyFallbackBefore) {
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

  // HTML の点（CFTC 週次・月次・天気予報点）
  let dotPoints: DatePoint[] = [];
  let largeDots = false;
  if (row.kind === "monthly") {
    dotPoints = monthlyVisibleDots;
    largeDots = monthlyVisibleDots.length > 0 && monthlyVisibleDots.length <= 4;
  } else if (row.id === "cot-jpy") {
    dotPoints = thinDots(pastPoints);
  } else if (row.id === "weather" && futurePoints.length > 0) {
    dotPoints = [...futurePoints];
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
                strokeWidth={1.6}
                strokeDasharray="3 2"
                vectorEffect="non-scaling-stroke"
              />
            </>
          )}

          {/* 過去の実線 */}
          {pastSvgPoints && (
            <polyline
              data-hero-line="past"
              points={pastSvgPoints}
              fill="none"
              stroke={COLOR_NAVY_LINE}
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
              strokeWidth={1.5}
              strokeDasharray="4 3"
              vectorEffect="non-scaling-stroke"
            />
          )}
        </svg>

        {/* HTML の点（伸びて歪まないように span で置く） */}
        {valueToY &&
          dotPoints.map((pt) => {
            const leftPct = fracToPercent(axis.dateToFrac(pt.date));
            const topPct = `${((valueToY(pt.value) / height) * 100).toFixed(2)}%`;
            const size = largeDots ? 7 : 5;
            return (
              <span
                key={`dot-${pt.date}`}
                data-date={pt.date}
                aria-hidden="true"
                className="pointer-events-none absolute rounded-full"
                style={{
                  left: leftPct,
                  top: topPct,
                  width: `${size}px`,
                  height: `${size}px`,
                  transform: "translate(-50%, -50%)",
                  backgroundColor: COLOR_NAVY_LINE,
                  boxShadow: largeDots
                    ? "0 0 0 1.5px var(--wg-surface, #ffffff)"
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

        {isFailed && (
          <span className="absolute inset-0 flex items-center justify-center text-[11px] text-ink-muted">
            {FAILED_TEXT}
          </span>
        )}
      </div>

      {/* 気温の季節の帯のラベル */}
      {row.id === "weather" && climatologyPolygons.length > 0 && (
        <div className="mt-0.5 flex items-center gap-1 text-[10px] leading-tight text-ink-muted">
          <span
            aria-hidden="true"
            className="inline-block h-2 w-3 shrink-0 rounded-sm"
            style={{
              backgroundColor: "rgba(201, 165, 74, 0.35)",
              border: "1px solid rgba(201, 165, 74, 0.6)",
            }}
          />
          <span>{WEATHER_BAND_CAPTION}</span>
        </div>
      )}

      {/* 月次の季節の帯のラベル */}
      {row.kind === "monthly" && monthlySeasonPolygon && (
        <div className="mt-0.5 flex items-center gap-1 text-[10px] leading-tight text-ink-muted">
          <span
            aria-hidden="true"
            className="inline-block h-2 w-3 shrink-0 rounded-sm"
            style={{
              backgroundColor: "rgba(201, 165, 74, 0.25)",
              border: "1px solid rgba(201, 165, 74, 0.5)",
            }}
          />
          <span>{MONTHLY_BAND_CAPTION}</span>
        </div>
      )}

      {/* ドル円の凡例（375では1行ずつ・色見本つき） */}
      {row.id === "usdjpy" && (fanPolygons || row.eventOverlay) && (
        <div className="mt-0.5 flex flex-col gap-0.5 text-[10px] leading-tight text-ink-muted sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-3">
          {fanPolygons && (
            <span className="inline-flex items-center gap-1 whitespace-nowrap">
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
          {row.eventOverlay && (
            <span className="inline-flex items-center gap-1 whitespace-nowrap">
              <span
                aria-hidden="true"
                className="inline-block h-0.5 w-3 shrink-0"
                style={{ backgroundColor: COLOR_EVENT_ORANGE }}
              />
              <span>
                {row.eventOverlay.ok
                  ? row.eventOverlay.label
                  : `${row.eventOverlay.event.label} ${formatMonthDay(row.eventOverlay.event.date)}：${row.eventOverlay.reason ?? "例が少ない"}`}
              </span>
            </span>
          )}
        </div>
      )}
    </div>
  );
}

function MarksPlot({ row, axis }: { row: HeroRow; axis: HeroAxis }) {
  const height = MARK_SVG_HEIGHT;
  const rawMarks = row.marks ?? [];

  // 1年・5年表示では大安のみの印を出さない（天赦日・一粒万倍日・凶日のみ残す）
  const filteredMarks =
    row.id === "calendar" && (axis.range === "1y" || axis.range === "5y")
      ? rawMarks.filter(
          (m) =>
            m.tone === "bad" ||
            m.label.includes("天赦日") ||
            m.label.includes("一粒万倍日"),
        )
      : rawMarks;

  const rangeMarks = filteredMarks.filter(
    (m) => m.endDate && m.endDate > m.date,
  );
  const pointMarks = thinPointMarks(
    row.id,
    filteredMarks.filter((m) => !m.endDate || m.endDate <= m.date),
    axis.dateToFrac,
  );
  const showEclipseText = axis.range === "3m";

  return (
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

      {/* 期間帯（暦の土用＝赤 hex、天文の水星逆行＝紺） */}
      {rangeMarks.map((m, idx) => {
        const startFrac = axis.dateToFrac(m.date);
        const endFrac = axis.dateToFrac(m.endDate ?? m.date);
        const widthFrac = Math.max(0.006, endFrac - startFrac);
        const isKoyomiBad = row.id === "calendar" && m.tone === "bad";

        return (
          <span
            key={`range-${m.kind}-${m.date}-${idx}`}
            data-hero-mark={m.kind}
            data-date={m.date}
            title={`${formatMonthDay(m.date)}〜${formatMonthDay(m.endDate ?? m.date)} ${m.label}`}
            className="absolute rounded-sm"
            style={
              isKoyomiBad
                ? {
                    left: fracToPercent(startFrac),
                    width: fracToPercent(widthFrac),
                    bottom: "2px",
                    height: "6px",
                    backgroundColor: KOYOMI_BAD_BG,
                    borderBottom: `2px solid ${KOYOMI_BAD_HEX}`,
                  }
                : {
                    left: fracToPercent(startFrac),
                    width: fracToPercent(widthFrac),
                    bottom: "3px",
                    height: "7px",
                    backgroundColor: "rgba(30, 58, 110, 0.22)",
                  }
            }
          />
        );
      })}

      {/* 点マーク（暦の吉日＝緑 hex、天文の新月/満月/節入り/食＝紺と金） */}
      {pointMarks.map((m, idx) => {
        const frac = axis.dateToFrac(m.date);
        const leftPct = fracToPercent(frac);

        if (row.id === "calendar") {
          const isTensha = m.label.includes("天赦日");
          const size = isTensha ? 8 : 6;
          const color = m.tone === "bad" ? KOYOMI_BAD_HEX : KOYOMI_GOOD_HEX;
          return (
            <span
              key={`mark-${m.kind}-${m.date}-${idx}`}
              data-hero-mark={m.kind}
              data-date={m.date}
              title={`${formatMonthDay(m.date)} ${m.label}`}
              className="absolute rounded-full"
              style={{
                left: leftPct,
                top: "38%",
                width: `${size}px`,
                height: `${size}px`,
                transform: "translate(-50%, -50%)",
                backgroundColor: color,
                boxShadow: isTensha
                  ? `0 0 0 1.5px ${COLOR_GOLD_LINE}`
                  : undefined,
              }}
            />
          );
        }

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
                opacity: 0.72,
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
          // 1年・5年表示はラベルを出さず旗の印（ダイヤ）のみ
          return (
            <span
              key={`mark-eclipse-${m.date}-${idx}`}
              data-hero-mark="eclipse"
              data-date={m.date}
              title={`${formatMonthDay(m.date)} ${m.label}`}
              className="absolute"
              style={{
                left: leftPct,
                top: "50%",
                width: "8px",
                height: "8px",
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
                top: "50%",
                width: "7px",
                height: "7px",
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
              top: "50%",
              width: "7px",
              height: "7px",
              transform: "translate(-50%, -50%)",
              backgroundColor: "#ffffff",
              border: `1.5px solid ${COLOR_GOLD_INK}`,
            }}
          />
        );
      })}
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

  const laneRightEdges: number[] = [];
  const placed: PlacedFlag[] = [];

  for (const flag of filtered) {
    const frac = dateToFrac(flag.date);
    const label = shortFlagLabel(flag);
    const widthPx = estimateFlagWidthPx(label);
    const x = frac * refWidthPx;

    const centered: CandidatePlacement = {
      transform: "translateX(-50%)",
      leftPx: x - widthPx / 2,
      rightPx: x + widthPx / 2,
    };
    const leftAnchored: CandidatePlacement = {
      transform: "translateX(0%)",
      leftPx: x,
      rightPx: x + widthPx,
    };
    const rightAnchored: CandidatePlacement = {
      transform: "translateX(-100%)",
      leftPx: x - widthPx,
      rightPx: x,
    };

    const preferred: CandidatePlacement =
      centered.rightPx > refWidthPx - 1
        ? rightAnchored
        : centered.leftPx < 1
          ? leftAnchored
          : centered;

    const alternatives: CandidatePlacement[] = [];
    if (
      preferred.transform !== leftAnchored.transform &&
      leftAnchored.rightPx <= refWidthPx
    ) {
      alternatives.push(leftAnchored);
    }
    if (
      preferred.transform !== rightAnchored.transform &&
      rightAnchored.leftPx >= 0
    ) {
      alternatives.push(rightAnchored);
    }

    let chosenLane = -1;
    let chosenPlacement: CandidatePlacement = preferred;

    // 1. 優先配置のまま既存レーンに重ならずに入るか試す
    for (let lane = 0; lane < laneRightEdges.length; lane++) {
      if (preferred.leftPx >= laneRightEdges[lane] + SCHEDULE_FLAG_GAP_PX) {
        chosenLane = lane;
        chosenPlacement = preferred;
        break;
      }
    }

    // 2. 収まらない場合、ピン位置は変えずに寄せ方を変えて既存レーンに入るか試す
    if (chosenLane < 0) {
      outer: for (const alt of alternatives) {
        for (let lane = 0; lane < laneRightEdges.length; lane++) {
          if (alt.leftPx >= laneRightEdges[lane] + SCHEDULE_FLAG_GAP_PX) {
            chosenLane = lane;
            chosenPlacement = alt;
            break outer;
          }
        }
      }
    }

    // 3. それでも重なる場合は新しいレーンへ逃がす（同一レーンで重ねない）
    if (chosenLane < 0) {
      chosenLane = laneRightEdges.length;
      chosenPlacement = preferred;
      laneRightEdges.push(chosenPlacement.rightPx);
    } else {
      laneRightEdges[chosenLane] = chosenPlacement.rightPx;
    }

    placed.push({
      flag,
      label,
      frac,
      lane: chosenLane,
      transform: chosenPlacement.transform,
      leftPx: chosenPlacement.leftPx,
      rightPx: chosenPlacement.rightPx,
    });
  }

  return { placed, laneCount: Math.max(1, laneRightEdges.length) };
}

function FlagsPlot({ row, axis }: { row: HeroRow; axis: HeroAxis }) {
  const { placed, laneCount } = layoutScheduleFlags(
    row.flags ?? [],
    axis.dateToFrac,
  );
  const laneTop = (lane: number): number => {
    if (laneCount === 1) return 5;
    if (laneCount === 2) return lane === 0 ? 2 : 21;
    return 2 + lane * SCHEDULE_LANE_STEP_PX;
  };
  const height =
    laneCount === 1
      ? 28
      : laneCount === 2
        ? 40
        : 2 + laneCount * SCHEDULE_LANE_STEP_PX + 1;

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

        {placed.map(({ flag, label, frac, lane, transform }, idx) => {
          const leftPct = fracToPercent(frac);
          const isGold = flag.kind === "sq" || flag.kind === "deadline";
          const topPx = laneTop(lane);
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
                className="absolute whitespace-nowrap rounded px-1 text-[10px] font-semibold leading-tight"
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
        <div className="mt-0.5 flex flex-wrap justify-end gap-x-2 text-[10px] leading-tight text-ink-muted">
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

export interface HeroTimelineProps {
  axis: HeroAxis;
  rows: readonly HeroRow[];
  weatherSky?: string | null;
}

export function HeroTimeline({ axis, rows, weatherSky }: HeroTimelineProps) {
  const orderedRows = orderHeroRows(rows);

  return (
    <div data-hero-timeline="true" className="min-w-0">
      <AxisHeader axis={axis} />

      <div className="divide-y divide-theme-border/50">
        {orderedRows.map((row) => {
          const rowAttr = heroRowAttrId(row.id);
          const isFailed = row.today.valueText === FAILED_TEXT;
          const summaryWords = buildTodayWords(row);

          let displayValue: string;
          if (row.id === "weather" && !isFailed && weatherSky) {
            displayValue = `${weatherSky} ${row.today.valueText}`;
          } else if (row.id === "schedule") {
            displayValue = formatScheduleRightText(row);
          } else {
            displayValue = row.today.valueText;
          }

          return (
            <div
              key={row.id}
              data-hero-row={rowAttr}
              className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 gap-y-1 py-1.5 md:grid-cols-[9.5rem_minmax(0,1fr)_12rem] md:gap-x-3 md:gap-y-0"
            >
              {/* ラベル列（モバイル：1行目左、デスクトップ：左列 9.5rem・折り返し） */}
              <div className="min-w-0 md:order-1">
                <div className="text-xs font-bold leading-snug text-ink">
                  {row.label}
                </div>
                {row.id === "calendar" && (
                  <div className="text-[10px] leading-tight text-ink-muted">
                    占い上の目安
                  </div>
                )}
                {row.relation && (
                  <div className="text-[10px] leading-tight text-ink-muted">
                    {row.relation}
                  </div>
                )}
              </div>

              {/* 今日の値・言葉の判定（モバイル：1行目右、デスクトップ：右列 12rem・折り返し） */}
              <div className="min-w-0 text-right md:order-3">
                <div
                  className={`text-xs font-semibold leading-snug ${isFailed ? "text-ink-muted" : "text-ink"}`}
                >
                  {displayValue}
                </div>
                {summaryWords && (
                  <div className="text-[10px] leading-snug text-ink-muted">
                    {summaryWords}
                  </div>
                )}
              </div>

              {/* 描画域（モバイル：2行目全幅、デスクトップ：中央列 1fr） */}
              <div className="col-span-2 min-w-0 md:order-2 md:col-span-1">
                {row.kind === "marks" ? (
                  <MarksPlot row={row} axis={axis} />
                ) : row.kind === "flags" ? (
                  <FlagsPlot row={row} axis={axis} />
                ) : (
                  <LineOrMonthlyPlot row={row} axis={axis} />
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
