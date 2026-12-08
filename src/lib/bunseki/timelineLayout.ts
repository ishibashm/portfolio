import { addDays, diffDays } from "./anomalyRules";
import type { CalendarEventDay } from "./calendarEvents";
import type { RangeKey, SeriesFrequency, TimelineSeriesId } from "./timeline";

export const SVG_WIDTH = 960;
export const PLOT_LEFT = 104;
export const PLOT_RIGHT = 944;
export const PLOT_WIDTH = PLOT_RIGHT - PLOT_LEFT;

export const TOP_HEADER_HEIGHT = 24;
export const Z_PANEL_HEIGHT = 160;
export const PANEL_GAP = 14;
export const SUB_PANEL_HEIGHT = 56;
export const LANE_HEIGHT = 14;
export const LANE_GAP = 2;
export const X_AXIS_HEIGHT = 24;

export interface BandRect {
  readonly kind:
    | "yearEndRally"
    | "sqWeek"
    | "majorSq"
    | "sellInMay"
    | "mercuryRetro";
  readonly startDate: string;
  readonly endDate: string;
  readonly x: number;
  readonly width: number;
}

export interface SetsuiriLine {
  readonly date: string;
  readonly name: string;
  readonly x: number;
}

export interface XTick {
  readonly date: string;
  readonly label: string;
  readonly x: number;
}

export interface PolylinePoint {
  readonly date: string;
  readonly value: number;
  readonly x: number;
  readonly y: number;
}

export interface SeriesStyle {
  readonly strokeClass: string;
  readonly fillClass: string;
  readonly dashArray?: string;
  readonly strokeOpacity: number;
  readonly strokeWidth: number;
  readonly swatchLabel: string;
}

/**
 * 紺（text-accent）・金（text-theme-gold）・灰（text-ink-muted）・紫（text-violet-700）の濃淡と線種で13系列を区別する。
 * 緑・赤は使用しない。月次系列は週次と同じく点を描く。
 */
export const SERIES_STYLES: Record<TimelineSeriesId, SeriesStyle> = {
  usdjpy: {
    strokeClass: "text-accent",
    fillClass: "text-accent",
    strokeOpacity: 1,
    strokeWidth: 1.9,
    swatchLabel: "紺・実線",
  },
  us10y: {
    strokeClass: "text-theme-gold",
    fillClass: "text-theme-gold",
    strokeOpacity: 1,
    strokeWidth: 1.8,
    swatchLabel: "金・実線",
  },
  jp10y: {
    strokeClass: "text-accent",
    fillClass: "text-accent",
    dashArray: "6 3",
    strokeOpacity: 0.85,
    strokeWidth: 1.7,
    swatchLabel: "紺・破線",
  },
  wti: {
    strokeClass: "text-ink-muted",
    fillClass: "text-ink-muted",
    dashArray: "8 3 2 3",
    strokeOpacity: 0.95,
    strokeWidth: 1.7,
    swatchLabel: "灰・一点鎖線",
  },
  "cot-vix": {
    strokeClass: "text-theme-gold",
    fillClass: "text-theme-gold",
    dashArray: "6 3",
    strokeOpacity: 0.9,
    strokeWidth: 1.6,
    swatchLabel: "金・破線（点つき）",
  },
  "cot-es": {
    strokeClass: "text-ink-muted",
    fillClass: "text-ink-muted",
    strokeOpacity: 0.9,
    strokeWidth: 1.6,
    swatchLabel: "灰・実線（点つき）",
  },
  "cot-jpy": {
    strokeClass: "text-ink-muted",
    fillClass: "text-ink-muted",
    dashArray: "5 3",
    strokeOpacity: 0.85,
    strokeWidth: 1.5,
    swatchLabel: "灰・破線（点つき）",
  },
  cpanxw: {
    strokeClass: "text-theme-gold",
    fillClass: "text-theme-gold",
    dashArray: "2 2",
    strokeOpacity: 1,
    strokeWidth: 1.8,
    swatchLabel: "金・点線（点つき）",
  },
  temp: {
    strokeClass: "text-accent",
    fillClass: "text-accent",
    dashArray: "2 2",
    strokeOpacity: 0.75,
    strokeWidth: 1.5,
    swatchLabel: "紺・点線",
  },
  precip: {
    strokeClass: "text-ink-muted",
    fillClass: "text-ink-muted",
    dashArray: "2 3",
    strokeOpacity: 0.7,
    strokeWidth: 1.4,
    swatchLabel: "灰・点線",
  },
  "mansion-aichi": {
    strokeClass: "text-violet-700 dark:text-violet-300",
    fillClass: "text-violet-700 dark:text-violet-300",
    strokeOpacity: 0.95,
    strokeWidth: 1.8,
    swatchLabel: "紫・実線（点つき）",
  },
  "watcher-tokai": {
    strokeClass: "text-violet-700 dark:text-violet-300",
    fillClass: "text-violet-700 dark:text-violet-300",
    dashArray: "6 3",
    strokeOpacity: 0.9,
    strokeWidth: 1.7,
    swatchLabel: "紫・破線（点つき）",
  },
  "cpi-car": {
    strokeClass: "text-violet-700 dark:text-violet-300",
    fillClass: "text-violet-700 dark:text-violet-300",
    dashArray: "2 2",
    strokeOpacity: 0.9,
    strokeWidth: 1.7,
    swatchLabel: "紫・点線（点つき）",
  },
};

export function maxGapDaysForFrequency(frequency: SeriesFrequency): number {
  if (frequency === "monthly") return 45;
  if (frequency === "weekly") return 16;
  return 7;
}

export function shouldDrawPoints(frequency: SeriesFrequency): boolean {
  return frequency === "weekly" || frequency === "monthly";
}

export function frequencyLabel(frequency: SeriesFrequency): string {
  if (frequency === "monthly") return "月次";
  if (frequency === "weekly") return "週次";
  return "日次";
}

export function dateToX(
  date: string,
  from: string,
  to: string,
  plotLeft: number = PLOT_LEFT,
  plotWidth: number = PLOT_WIDTH,
): number {
  const totalDays = Math.max(1, diffDays(from, to));
  const offset = diffDays(from, date);
  const clamped = Math.max(0, Math.min(totalDays, offset));
  return plotLeft + (clamped / totalDays) * plotWidth;
}

export function valueToY(
  value: number,
  min: number,
  max: number,
  top: number,
  height: number,
  padY = 6,
): number {
  const innerH = Math.max(1, height - padY * 2);
  const span = max - min;
  if (span <= 0 || !Number.isFinite(span)) {
    return top + height / 2;
  }
  const ratio = (value - min) / span;
  const clamped = Math.max(0, Math.min(1, ratio));
  return top + padY + (1 - clamped) * innerH;
}

export function splitByGap(
  points: readonly PolylinePoint[],
  maxGapDays: number,
): PolylinePoint[][] {
  if (points.length === 0) return [];
  const segments: PolylinePoint[][] = [];
  let current: PolylinePoint[] = [points[0]];

  for (let i = 1; i < points.length; i++) {
    const gap = diffDays(points[i - 1].date, points[i].date);
    if (gap > maxGapDays) {
      segments.push(current);
      current = [points[i]];
    } else {
      current.push(points[i]);
    }
  }
  segments.push(current);
  return segments;
}

export function buildBands(
  calendar: readonly CalendarEventDay[],
  from: string,
  to: string,
  plotLeft: number = PLOT_LEFT,
  plotWidth: number = PLOT_WIDTH,
): BandRect[] {
  const totalDays = Math.max(1, diffDays(from, to));
  const dayWidth = plotWidth / totalDays;
  const bands: BandRect[] = [];

  const kinds: {
    kind: BandRect["kind"];
    pred: (d: CalendarEventDay) => boolean;
  }[] = [
    { kind: "sellInMay", pred: (d) => d.sellInMayHalf === "may-oct" },
    { kind: "yearEndRally", pred: (d) => d.yearEndRally },
    { kind: "sqWeek", pred: (d) => d.sqWeek && !d.majorSq },
    { kind: "majorSq", pred: (d) => d.majorSq },
    { kind: "mercuryRetro", pred: (d) => d.mercuryRetro },
  ];

  for (const { kind, pred } of kinds) {
    let start: string | null = null;
    let prev: string | null = null;

    for (const day of calendar) {
      if (pred(day)) {
        if (start === null) {
          start = day.date;
        }
        prev = day.date;
      } else if (start !== null && prev !== null) {
        const x1 = dateToX(start, from, to, plotLeft, plotWidth);
        const x2 = dateToX(prev, from, to, plotLeft, plotWidth);
        bands.push({
          kind,
          startDate: start,
          endDate: prev,
          x: x1,
          width: Math.max(1.5, x2 - x1 + dayWidth),
        });
        start = null;
        prev = null;
      }
    }

    if (start !== null && prev !== null) {
      const x1 = dateToX(start, from, to, plotLeft, plotWidth);
      const x2 = dateToX(prev, from, to, plotLeft, plotWidth);
      bands.push({
        kind,
        startDate: start,
        endDate: prev,
        x: x1,
        width: Math.max(1.5, x2 - x1 + dayWidth),
      });
    }
  }

  return bands;
}

export function buildSetsuiriLines(
  calendar: readonly CalendarEventDay[],
  from: string,
  to: string,
  plotLeft: number = PLOT_LEFT,
  plotWidth: number = PLOT_WIDTH,
): SetsuiriLine[] {
  const lines: SetsuiriLine[] = [];
  for (const day of calendar) {
    if (day.setsuiri) {
      lines.push({
        date: day.date,
        name: day.setsuiri,
        x: dateToX(day.date, from, to, plotLeft, plotWidth),
      });
    }
  }
  return lines;
}

export function buildXTicks(
  range: RangeKey,
  from: string,
  to: string,
  plotLeft: number = PLOT_LEFT,
  plotWidth: number = PLOT_WIDTH,
): XTick[] {
  const ticks: XTick[] = [];

  if (range === "3m") {
    for (let cur = from; cur <= to; cur = addDays(cur, 14)) {
      const m = Number(cur.slice(5, 7));
      const d = Number(cur.slice(8, 10));
      ticks.push({
        date: cur,
        label: `${m}/${d}`,
        x: dateToX(cur, from, to, plotLeft, plotWidth),
      });
    }
    return ticks;
  }

  if (range === "1y") {
    let y = Number(from.slice(0, 4));
    let m = Number(from.slice(5, 7));
    const endY = Number(to.slice(0, 4));
    const endM = Number(to.slice(5, 7));
    while (y < endY || (y === endY && m <= endM)) {
      const date = `${y}-${String(m).padStart(2, "0")}-01`;
      if (date >= from && date <= to) {
        ticks.push({
          date,
          label: m === 1 ? `${y}/1` : `${m}月`,
          x: dateToX(date, from, to, plotLeft, plotWidth),
        });
      }
      m += 1;
      if (m > 12) {
        m = 1;
        y += 1;
      }
    }
    return ticks;
  }

  // 5y: yearly ticks
  const startY = Number(from.slice(0, 4));
  const endY = Number(to.slice(0, 4));
  for (let y = startY; y <= endY; y++) {
    const date = `${y}-01-01`;
    if (date >= from && date <= to) {
      ticks.push({
        date,
        label: `${y}`,
        x: dateToX(date, from, to, plotLeft, plotWidth),
      });
    }
  }
  return ticks;
}
