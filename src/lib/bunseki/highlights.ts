import { addDays } from "./anomalyRules";
import {
  buildCalendarEvents,
  EVENT_DEFS,
  type CalendarEventDay,
  type EventId,
} from "./calendarEvents";
import type { CorrelationBasis, CorrelationCell } from "./correlation";
import type { EventComparisonsResult, FlagComparison } from "./eventComparison";

export interface CorrelationHighlight {
  readonly a: string;
  readonly b: string;
  readonly r: number;
  readonly n: number;
  readonly p: number;
  readonly rangeLabel: string;
  readonly short: string;
  readonly text: string;
}

function isExcludedPair(
  idA: string,
  idB: string,
  basis: CorrelationBasis,
): boolean {
  if (
    (idA === "cpanxw" && idB.startsWith("cot-")) ||
    (idB === "cpanxw" && idA.startsWith("cot-"))
  ) {
    return true;
  }
  if (
    (idA === "temp" && idB === "precip") ||
    (idA === "precip" && idB === "temp")
  ) {
    return true;
  }
  if (
    (idA === "precip" || idB === "precip") &&
    (basis === "weekly" || basis === "monthly")
  ) {
    return true;
  }
  return false;
}

export function topCorrelations(
  matrix: readonly (readonly CorrelationCell[])[],
  seriesDefs: readonly { readonly id: string; readonly label: string }[],
  rangeLabel: string,
  limit = 3,
): CorrelationHighlight[] {
  const candidates: CorrelationHighlight[] = [];
  const len = Math.min(matrix.length, seriesDefs.length);

  for (let i = 0; i < len; i++) {
    for (let j = i + 1; j < len; j++) {
      const cell = matrix[i]?.[j];
      if (!cell || cell.r === null || cell.p === null) continue;
      if (cell.p >= 0.05 || cell.n < 30) continue;

      const defA = seriesDefs[i];
      const defB = seriesDefs[j];
      if (isExcludedPair(defA.id, defB.id, cell.basis)) continue;

      const absR = Math.abs(cell.r);
      const sign = cell.r >= 0 ? "+" : "−";
      const dir =
        cell.r >= 0
          ? `同じ向きに動きやすい +${absR.toFixed(2)}`
          : `逆向きに動きやすい −${absR.toFixed(2)}`;
      const weak = absR < 0.2 ? "（弱い）" : "";
      const short = `${defA.label}×${defB.label} ${sign}${absR.toFixed(2)}（n=${cell.n}）`;
      const text = `${defA.label}と${defB.label}：${dir}（n=${cell.n}・${rangeLabel}）${weak}`;

      candidates.push({
        a: defA.id,
        b: defB.id,
        r: cell.r,
        n: cell.n,
        p: cell.p,
        rangeLabel,
        short,
        text,
      });
    }
  }

  candidates.sort((x, y) => Math.abs(y.r) - Math.abs(x.r));
  return candidates.slice(0, limit);
}

export type HighlightVerdict =
  | "件数不足"
  | "補正後も差あり"
  | "補正前のみ差あり（偶然の可能性）"
  | "差ははっきりしない";

export interface UpcomingEventPast {
  readonly n: number;
  readonly upRatio: number | null;
  readonly mean: number | null;
  readonly verdict: HighlightVerdict;
}

export interface UpcomingEventHighlight {
  readonly eventId: EventId;
  readonly label: string;
  readonly start: string;
  readonly end: string;
  readonly ongoing: boolean;
  readonly daysUntil: number;
  readonly daysLeft: number | null;
  readonly past: UpcomingEventPast;
  readonly short: string;
  readonly text: string;
}

const UPCOMING_EVENT_IDS: readonly EventId[] = [
  "tensha",
  "ichiryu",
  "fullMoon",
  "newMoon",
  "mercuryRetro",
  "setsuiri",
  "sqWeek",
  "yearEndRally",
  "turnOfMonth",
];

function diffDays(later: string, earlier: string): number {
  const a = new Date(`${later}T00:00:00+09:00`).getTime();
  const b = new Date(`${earlier}T00:00:00+09:00`).getTime();
  return Math.round((a - b) / (24 * 60 * 60 * 1000));
}

function formatMonthDay(date: string): string {
  const m = Number(date.slice(5, 7));
  const d = Number(date.slice(8, 10));
  return `${m}/${d}`;
}

function eventDayFlag(day: CalendarEventDay, id: EventId): boolean {
  switch (id) {
    case "tensha":
      return day.tensha;
    case "ichiryu":
      return day.ichiryu;
    case "fullMoon":
      return day.fullMoon;
    case "newMoon":
      return day.newMoon;
    case "mercuryRetro":
      return day.mercuryRetro;
    case "setsuiri":
      return day.setsuiri !== null;
    case "sqWeek":
      return day.majorSq;
    case "yearEndRally":
      return day.yearEndRally;
    case "turnOfMonth":
      return day.turnOfMonth;
    default:
      return false;
  }
}

function shortVerdict(verdict: HighlightVerdict): string {
  switch (verdict) {
    case "差ははっきりしない":
      return "差は不明瞭";
    case "補正後も差あり":
      return "補正後も差あり";
    case "補正前のみ差あり（偶然の可能性）":
      return "偶然の可能性";
    case "件数不足":
      return "件数不足";
  }
}

export function classifyVerdict(
  comp: FlagComparison | null,
  bonferroniAlpha: number,
): HighlightVerdict {
  if (!comp || comp.inGroup.n < 5 || comp.outGroup.n < 5) {
    return "件数不足";
  }
  const p = comp.permP ?? comp.welchP;
  if (p === null) {
    return "件数不足";
  }
  if (p < bonferroniAlpha) {
    return "補正後も差あり";
  }
  if (p < 0.05) {
    return "補正前のみ差あり（偶然の可能性）";
  }
  return "差ははっきりしない";
}

function findNextSpan(
  days: readonly CalendarEventDay[],
  today: string,
  id: EventId,
): { start: string; end: string; ongoing: boolean } | null {
  let i = 0;
  while (i < days.length) {
    if (!eventDayFlag(days[i], id)) {
      i += 1;
      continue;
    }
    const start = days[i].date;
    let j = i;
    while (j + 1 < days.length && eventDayFlag(days[j + 1], id)) {
      j += 1;
    }
    const end = days[j].date;

    if (start <= today && today <= end) {
      return { start, end, ongoing: true };
    }
    if (start > today) {
      return { start, end, ongoing: false };
    }
    i = j + 1;
  }
  return null;
}

export function upcomingEvents(params: {
  today: string;
  calendarFrom?: string;
  calendarTo?: string;
  comparisons: EventComparisonsResult;
  limit?: number;
}): UpcomingEventHighlight[] {
  const { today, comparisons, limit = 3 } = params;
  const from = params.calendarFrom ?? today;
  const to = params.calendarTo ?? addDays(today, 400);
  const days = buildCalendarEvents(from, to);

  const labelById = new Map(EVENT_DEFS.map((d) => [d.id, d.label]));
  const compById = new Map(
    comparisons.rows.map((r) => [r.event.id, r.byTarget.usdjpy]),
  );

  const items: UpcomingEventHighlight[] = [];
  for (const eventId of UPCOMING_EVENT_IDS) {
    const span = findNextSpan(days, today, eventId);
    if (!span) continue;

    const comp = compById.get(eventId) ?? null;
    const verdict = classifyVerdict(comp, comparisons.bonferroniAlpha);
    const past: UpcomingEventPast = {
      n: comp?.inGroup.n ?? 0,
      upRatio: comp?.inGroup.upRatio ?? null,
      mean: comp?.inGroup.mean ?? null,
      verdict,
    };

    const label =
      eventId === "sqWeek"
        ? "メジャーSQ週"
        : (labelById.get(eventId) ?? eventId);
    const daysUntil = span.ongoing ? 0 : diffDays(span.start, today);
    const daysLeft = span.ongoing ? diffDays(span.end, today) : null;

    const hasEnoughPast =
      past.n >= 5 && past.upRatio !== null && past.mean !== null;
    const pastText = hasEnoughPast
      ? `過去5年のドル円 上昇${Math.round(past.upRatio! * 100)}%・平均${past.mean! >= 0 ? "+" : "−"}${Math.abs(past.mean!).toFixed(2)}%（n=${past.n}）${past.verdict}`
      : `過去5年のドル円（n=${past.n}）${past.verdict}`;
    const shortPastText = hasEnoughPast
      ? `上昇${Math.round(past.upRatio! * 100)}%・平均${past.mean! >= 0 ? "+" : "−"}${Math.abs(past.mean!).toFixed(2)}%・n=${past.n}・${shortVerdict(past.verdict)}`
      : `n=${past.n}（件数不足）`;

    const whenText = span.ongoing
      ? `いま〜${formatMonthDay(span.end)}（残り${daysLeft}日）`
      : `${formatMonthDay(span.start)}（あと${daysUntil}日）`;

    items.push({
      eventId,
      label,
      start: span.start,
      end: span.end,
      ongoing: span.ongoing,
      daysUntil,
      daysLeft,
      past,
      short: `${whenText}${label}｜${shortPastText}`,
      text: `${whenText}${label}｜${pastText}`,
    });
  }

  items.sort((a, b) => {
    if (a.ongoing !== b.ongoing) return a.ongoing ? -1 : 1;
    if (a.daysUntil !== b.daysUntil) return a.daysUntil - b.daysUntil;
    if (
      a.daysLeft !== null &&
      b.daysLeft !== null &&
      a.daysLeft !== b.daysLeft
    ) {
      return a.daysLeft - b.daysLeft;
    }
    return a.start.localeCompare(b.start);
  });

  return items.slice(0, limit);
}
