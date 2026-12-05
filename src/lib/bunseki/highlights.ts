import { addDays } from "./anomalyRules";
import {
  buildCalendarEvents,
  EVENT_DEFS,
  type CalendarEventDay,
  type EventId,
} from "./calendarEvents";
import type { CorrelationBasis, CorrelationCell } from "./correlation";
import type { EventComparisonsResult, FlagComparison } from "./eventComparison";
import { DEFAULT_FDR_Q } from "./fdr";

export type CorrelationRelation =
  | "一緒に動きやすい"
  | "逆に動きやすい"
  | "ほぼ関係なし";

export interface CorrelationHighlight {
  readonly a: string;
  readonly b: string;
  readonly r: number;
  readonly n: number;
  readonly p: number;
  readonly rangeLabel: string;
  readonly pairLabel: string;
  readonly relation: CorrelationRelation;
  readonly life: string;
  readonly short: string;
  readonly stats: string;
  readonly text: string;
}

export type CorrelationStrength = "弱い" | "やや強い" | "強い";

export function correlationStrength(r: number): CorrelationStrength {
  const absR = Math.abs(r);
  if (absR < 0.2) return "弱い";
  if (absR < 0.6) return "やや強い";
  return "強い";
}

export function formatCorrelationRelation(r: number): CorrelationRelation {
  if (Math.abs(r) < 0.2) return "ほぼ関係なし";
  return r >= 0.2 ? "一緒に動きやすい" : "逆に動きやすい";
}

export interface CorrelationRegionNames {
  readonly city: string;
  readonly housingLabel: string;
  readonly watcherRegionLabel: string;
}

const DEFAULT_CORRELATION_REGION_NAMES: CorrelationRegionNames = {
  city: "東京",
  housingLabel: "東京都",
  watcherRegionLabel: "南関東",
};

const SERIES_PLAIN_LABELS: Record<string, string> = {
  usdjpy: "ドル円",
  us10y: "米国の長期金利",
  jp10y: "日本の長期金利",
  wti: "原油",
  "cot-vix": "投機筋のVIX先物買い",
  "cot-es": "投機筋の株先物買い",
  "cot-jpy": "投機筋の円買い",
  cpanxw: "不安のものさし",
  "cpi-car": "自動車の物価",
};

function plainLabelFor(
  id: string,
  fallback: string,
  region: CorrelationRegionNames,
): string {
  if (id === "temp") return `${region.city}の気温`;
  if (id === "precip") return `${region.city}の雨`;
  if (id === "mansion-aichi") return `${region.housingLabel}のマンション価格`;
  if (id === "watcher-tokai") return `${region.watcherRegionLabel}の街の景況感`;
  return SERIES_PLAIN_LABELS[id] ?? fallback;
}

interface SeriesPlainPhrase {
  readonly rise: string;
  readonly same: string;
  readonly opposite: string;
}

const SERIES_PLAIN_PHRASES: Record<string, SeriesPlainPhrase> = {
  usdjpy: {
    rise: "ドル円が上がる",
    same: "ドル円も上がりやすい",
    opposite: "ドル円は下がりやすい",
  },
  us10y: {
    rise: "米国の長期金利が上がる",
    same: "米国の長期金利も上がりやすい",
    opposite: "米国の長期金利は下がりやすい",
  },
  jp10y: {
    rise: "日本の長期金利が上がる",
    same: "日本の長期金利も上がりやすい",
    opposite: "日本の長期金利は下がりやすい",
  },
  wti: {
    rise: "原油が上がる",
    same: "原油も上がりやすい",
    opposite: "原油は下がりやすい",
  },
  "cot-vix": {
    rise: "投機筋のVIX先物買いが増える",
    same: "投機筋のVIX先物買いも増えやすい",
    opposite: "投機筋のVIX先物買いが減りやすい",
  },
  "cot-es": {
    rise: "投機筋の株先物買いが増える",
    same: "投機筋の株先物買いも増えやすい",
    opposite: "投機筋の株先物買いが減りやすい",
  },
  "cot-jpy": {
    rise: "投機筋の円買いが増える",
    same: "投機筋の円買いも増えやすい",
    opposite: "投機筋の円買いが減りやすい",
  },
  cpanxw: {
    rise: "不安のものさしが上がる",
    same: "不安のものさしも上がりやすい",
    opposite: "不安のものさしは下がりやすい",
  },
  "cpi-car": {
    rise: "自動車の物価が上がる",
    same: "自動車の物価も上がりやすい",
    opposite: "自動車の物価は下がりやすい",
  },
};

function plainPhraseFor(
  id: string,
  fallbackLabel: string,
  region: CorrelationRegionNames,
): SeriesPlainPhrase {
  if (id === "temp") {
    return {
      rise: `${region.city}の気温が上がる`,
      same: `${region.city}の気温も上がりやすい`,
      opposite: `${region.city}の気温は下がりやすい`,
    };
  }
  if (id === "precip") {
    return {
      rise: `${region.city}の雨が多い`,
      same: `${region.city}の雨が多くなりやすい`,
      opposite: `${region.city}の雨が少なくなりやすい`,
    };
  }
  if (id === "mansion-aichi") {
    return {
      rise: `${region.housingLabel}のマンション価格が上がる`,
      same: `${region.housingLabel}のマンション価格も上がりやすい`,
      opposite: `${region.housingLabel}のマンション価格は下がりやすい`,
    };
  }
  if (id === "watcher-tokai") {
    return {
      rise: `${region.watcherRegionLabel}の街の景況感が良い`,
      same: `${region.watcherRegionLabel}の街の景況感も良くなりやすい`,
      opposite: `${region.watcherRegionLabel}の街の景況感は悪くなりやすい`,
    };
  }
  return (
    SERIES_PLAIN_PHRASES[id] ?? {
      rise: `${fallbackLabel}が上がる`,
      same: `${fallbackLabel}も上がりやすい`,
      opposite: `${fallbackLabel}は下がりやすい`,
    }
  );
}

function basisUnit(basis: CorrelationBasis): string {
  switch (basis) {
    case "daily":
      return "日";
    case "weekly":
      return "週";
    case "monthly":
      return "月";
  }
}

export function formatCorrelationPlain(params: {
  readonly aId: string;
  readonly aLabel: string;
  readonly bId: string;
  readonly bLabel: string;
  readonly r: number;
  readonly basis: CorrelationBasis;
  readonly regionNames?: CorrelationRegionNames;
}): string {
  const { aId, aLabel, bId, bLabel, r, basis } = params;
  const region = params.regionNames ?? DEFAULT_CORRELATION_REGION_NAMES;
  const phraseA = plainPhraseFor(aId, aLabel, region);
  const phraseB = plainPhraseFor(bId, bLabel, region);
  const bClause = r >= 0 ? phraseB.same : phraseB.opposite;
  const dirLabel = r >= 0 ? "同じ向き" : "逆";
  const strength = correlationStrength(r);
  return `${phraseA.rise}${basisUnit(basis)}は、${bClause}（${strength}${dirLabel}）`;
}

interface KnownLifeRule {
  readonly sign: 1 | -1;
  readonly text: (region: CorrelationRegionNames) => string;
}

const KNOWN_CORRELATION_LIFE: Record<string, KnownLifeRule> = {
  "us10y|usdjpy": {
    sign: 1,
    text: () =>
      "過去の傾向では、米金利が上がる日はドル円も上がりやすい。金利のニュースは円安の合図になりやすい",
  },
  "cot-jpy|usdjpy": {
    sign: -1,
    text: () =>
      "過去の傾向では、ドル円が上がる週は投機筋の円買いが減りやすい。円安の局面では、円を買う建玉が細りやすい",
  },
  "cot-es|wti": {
    sign: 1,
    text: () =>
      "過去の傾向では、原油が上がる週は投機筋の株先物買いも増えやすい。原油高と株の楽観が重なりやすい",
  },
  "us10y|wti": {
    sign: 1,
    text: () =>
      "過去の傾向では、米金利が上がる日は原油も上がりやすい。金利と原油が同じ方向に振れやすい",
  },
  "watcher-tokai|wti": {
    sign: -1,
    text: (region) =>
      `過去の傾向では、原油が上がる月は${region.watcherRegionLabel}の街の景況感が悪くなりやすい。燃料高のときは街の景気が控えめになりやすい`,
  },
  "cot-es|cot-vix": {
    sign: -1,
    text: () =>
      "過去の傾向では、不安を買う動き（VIX先物）と株を買う動きは同時には増えにくい",
  },
  "usdjpy|wti": {
    sign: 1,
    text: () =>
      "過去の傾向では、ドル円が上がる日は原油も上がりやすい。円安と原油高が重なりやすい",
  },
};

export function formatCorrelationLife(params: {
  readonly aId: string;
  readonly aLabel: string;
  readonly bId: string;
  readonly bLabel: string;
  readonly r: number;
  readonly basis: CorrelationBasis;
  readonly regionNames?: CorrelationRegionNames;
}): string {
  if (Math.abs(params.r) < 0.2) {
    return "過去の傾向では、この二つの関係ははっきりしない";
  }
  const region = params.regionNames ?? DEFAULT_CORRELATION_REGION_NAMES;
  const key = [params.aId, params.bId].sort().join("|");
  const known = KNOWN_CORRELATION_LIFE[key];
  if (known && Math.sign(params.r) === known.sign) {
    return known.text(region);
  }
  const plain = formatCorrelationPlain(params).replace(
    /（(?:弱い|やや強い|強い)[^）]*）$/,
    "",
  );
  return `過去の傾向では、${plain}`;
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
  regionNames?: CorrelationRegionNames,
): CorrelationHighlight[] {
  const region = regionNames ?? DEFAULT_CORRELATION_REGION_NAMES;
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
      const pairLabel = `${plainLabelFor(defA.id, defA.label, region)}と${plainLabelFor(defB.id, defB.label, region)}`;
      const relation = formatCorrelationRelation(cell.r);
      const life = formatCorrelationLife({
        aId: defA.id,
        aLabel: defA.label,
        bId: defB.id,
        bLabel: defB.label,
        r: cell.r,
        basis: cell.basis,
        regionNames: region,
      });
      const short = `${pairLabel}：${relation}`;
      const stats = `${sign}${absR.toFixed(2)}・n=${cell.n}`;
      const text = `${defA.label}と${defB.label}：${dir}（n=${cell.n}・${rangeLabel}）${weak}`;

      candidates.push({
        a: defA.id,
        b: defB.id,
        r: cell.r,
        n: cell.n,
        p: cell.p,
        rangeLabel,
        pairLabel,
        relation,
        life,
        short,
        stats,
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

function plainEventVerdict(past: UpcomingEventPast): string {
  if (past.verdict === "件数不足" || past.n < 5) {
    return "ドル円の過去データは件数が足りない";
  }
  if (past.verdict === "補正後も差あり") {
    return (past.upRatio ?? 0.5) >= 0.5
      ? "ドル円は過去に上がりやすい傾向がある"
      : "ドル円は過去に下がりやすい傾向がある";
  }
  if (past.verdict === "補正前のみ差あり（偶然の可能性）") {
    return "ドル円に差があるように見えるが、偶然の可能性がある";
  }
  return "ドル円は過去に上がりやすい傾向は見られない";
}

export function classifyVerdict(
  comp: FlagComparison | null,
  fdrQ: number = DEFAULT_FDR_Q,
): HighlightVerdict {
  if (!comp || comp.inGroup.n < 5 || comp.outGroup.n < 5) {
    return "件数不足";
  }
  const p = comp.permP ?? comp.welchP;
  if (p === null) {
    return "件数不足";
  }
  const fdrRejected =
    comp.fdrQ !== undefined && comp.fdrQ !== null
      ? comp.fdrQ <= fdrQ
      : Boolean(comp.fdrRejected);
  if (fdrRejected) {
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
    const verdict = classifyVerdict(comp, comparisons.fdrQ);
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

    const whenText = span.ongoing
      ? `いま〜${formatMonthDay(span.end)}（残り${daysLeft}日）`
      : `${formatMonthDay(span.start)}（あと${daysUntil}日）`;
    const shortWhen = span.ongoing
      ? `いま〜${formatMonthDay(span.end)}`
      : `${formatMonthDay(span.start)}・あと${daysUntil}日`;

    items.push({
      eventId,
      label,
      start: span.start,
      end: span.end,
      ongoing: span.ongoing,
      daysUntil,
      daysLeft,
      past,
      short: `${label}（${shortWhen}）：${plainEventVerdict(past)}`,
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
