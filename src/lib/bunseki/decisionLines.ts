import {
  watcherForRegion,
  type CabinetWatcherData,
  type WatcherSeries,
} from "./cabinetWatcher";
import type { CpiItemSummary, CpiItemsData } from "./cpiItems";
import {
  NOT_SHOWN_DEADLINES,
  VERIFIED_DEADLINES,
  nextDeadlineLine,
  type DeadlineStatusLine,
  type NotShownDeadline,
  type VerifiedDeadline,
} from "./deadlines";
import {
  UNUSED_DECISION_SOURCES,
  type SourceInfo,
  type UnusedDecisionSource,
} from "./decisionSources";
import { percentileOf, type PercentileResult } from "./decisionStats";
import type { LandPriceData, LandPriceYearSummary } from "./landPrice";
import { SERIES, type SourceInfo as MarketSourceInfo } from "./marketSources";
import type { FetchResult, Obs } from "./marketTypes";
import {
  housingForPref,
  type MlitHousingData,
  type MlitHousingPair,
} from "./mlitHousing";
import {
  DEFAULT_PREF_CODE,
  watcherRegionOfPref,
  type HousingScopeKind,
  type WatcherRegionKey,
} from "./region";
import {
  MOVEMENT_LINKS,
  MOVEMENT_NOTE,
  MOVEMENT_SOURCES,
  nextMoveDays,
  type MoveDayCandidate,
  type MovementLink,
} from "./movementTiming";
import {
  nextAnomalyMilestones,
  nextReviewDates,
  recentMoveHints,
  type AnomalyMilestone,
  type MoveHintSeriesId,
  type RecentMoveHintsResult,
  type ReviewDatesResult,
} from "./rebalanceHints";
import { clipToWindow, rangeWindow } from "./timeline";

export type DecisionGroup =
  | "move"
  | "asset"
  | "loan"
  | "purchase"
  | "deadline"
  | "business"
  | "estate";

export interface DecisionLine {
  readonly id: string;
  readonly group: DecisionGroup;
  readonly cardLabel: string;
  readonly title: string;
  readonly short: string;
  readonly text: string;
  readonly detailAnchor: string;
  readonly astrology?: boolean;
  readonly muted?: boolean;
  readonly sources: readonly SourceInfo[];
}

export interface FailedDecisionItem {
  readonly id: string;
  readonly label: string;
}

export interface DecisionRegionInput {
  readonly prefCode: number;
  readonly prefName: string;
  readonly city: string;
  readonly watcherRegionKey: WatcherRegionKey;
  readonly watcherRegionLabel: string;
}

export interface BuildDecisionLinesInput {
  readonly todayJst: string;
  readonly region?: DecisionRegionInput;
  readonly usdjpy: FetchResult<readonly Obs[]>;
  readonly us10y: FetchResult<readonly Obs[]>;
  readonly jp10y: FetchResult<readonly Obs[]>;
  readonly cpanxw?: FetchResult<readonly Obs[]>;
  readonly cotJpy?: FetchResult<readonly Obs[]>;
  readonly mlitHousing: FetchResult<MlitHousingData>;
  readonly landPrice: FetchResult<LandPriceData>;
  readonly cabinetWatcher: FetchResult<CabinetWatcherData>;
  readonly cpiItems: FetchResult<CpiItemsData>;
}

export interface DecisionDetails {
  readonly move: {
    readonly primary: MoveDayCandidate | null;
    readonly secondary: MoveDayCandidate | null;
    readonly candidates: readonly MoveDayCandidate[];
    readonly links: readonly MovementLink[];
    readonly note: string;
  };
  readonly asset: {
    readonly reviewDates: ReviewDatesResult;
    readonly moveHints: RecentMoveHintsResult;
    readonly milestones: readonly AnomalyMilestone[];
  };
  readonly loan: {
    readonly latest: Obs | null;
    readonly percentile5y: PercentileResult | null;
    readonly periodFrom: string;
    readonly periodTo: string;
    readonly note: string;
    readonly unusedSources: readonly UnusedDecisionSource[];
  };
  readonly purchase: {
    readonly items: readonly CpiItemSummary[];
    readonly from: string | null;
    readonly to: string | null;
  };
  readonly deadline: {
    readonly verified: readonly VerifiedDeadline[];
    readonly notShown: readonly NotShownDeadline[];
    readonly status: DeadlineStatusLine;
  };
  readonly business: {
    readonly regionLabel: string;
    readonly currentRegion: WatcherSeries | null;
    readonly outlookRegion: WatcherSeries | null;
    readonly currentNational: WatcherSeries | null;
    readonly outlookNational: WatcherSeries | null;
    readonly currentRegionPercentile5y: PercentileResult | null;
    readonly outlookRegionPercentile5y: PercentileResult | null;
  };
  readonly estate: {
    readonly prefName: string;
    readonly housing: MlitHousingPair | null;
    readonly housingScope: HousingScopeKind | null;
    readonly housingLabel: string | null;
    readonly housingNational: MlitHousingPair | null;
    readonly housingBaseLabel: string | null;
    readonly landPriceYears: readonly LandPriceYearSummary[];
    readonly landPricePref: LandPriceData["pref"] | null;
    readonly landPriceNagoya: LandPriceData["nagoya"];
  };
}

export interface BuildDecisionLinesResult {
  readonly lines: DecisionLine[];
  readonly failed: FailedDecisionItem[];
  readonly details: DecisionDetails;
}

/**
 * 最初の画面には統計の％値（前年比◯%など）を出さないため、
 * 買い物・不動産の短縮文から括弧書きの％統計値だけを取り除く。
 * （長期金利 1.07% など今日の値そのものは残す）
 * /bunseki の要点とホームの要約が同じものを使う。
 */
export function sanitizeDecisionShort(line: DecisionLine): string {
  if (line.id === "purchase" || line.id === "estate") {
    return line.short.replace(/（(?:前年比)?[−+]?\d+(?:\.\d+)?%+\s*）/g, "");
  }
  return line.short;
}

const LOAN_NOTE =
  "長期金利（日本10年国債利回り・財務省）の現在位置のみを示しています。フラット35や各金融機関の住宅ローン金利は載せていません。";

const MARKET_BY_ID = Object.fromEntries(SERIES.map((s) => [s.id, s])) as Record<
  MarketSourceInfo["id"],
  MarketSourceInfo
>;

function marketToSourceInfo(id: MarketSourceInfo["id"]): SourceInfo {
  const m = MARKET_BY_ID[id];
  return {
    name: m.sourceName,
    url: m.sourceUrl,
    termsUrl: m.sourceUrl,
    termsLabel: m.licenseNote,
    note: m.attribution,
  };
}

function marketSourceForHint(id: MoveHintSeriesId): SourceInfo {
  if (id === "cpanxw") return marketToSourceInfo("cot-vix");
  return marketToSourceInfo(id);
}

function formatMonthDay(iso: string): string {
  const m = Number(iso.slice(5, 7));
  const d = Number(iso.slice(8, 10));
  return `${m}/${d}`;
}

function formatYearMonth(iso: string | null): string {
  if (!iso) return "";
  return iso.slice(0, 7);
}

function formatSigned(value: number, digits: number, suffix = ""): string {
  const rounded = Number(value.toFixed(digits));
  const absText = Math.abs(rounded).toFixed(digits);
  if (rounded > 0) return `+${absText}${suffix}`;
  if (rounded < 0) return `−${absText}${suffix}`;
  return `${absText}${suffix}`;
}

function formatRankPosition(percentile: number): string {
  if (percentile >= 50) {
    const top = Math.max(1, Math.round(100 - percentile));
    return `上位${top}%`;
  }
  const bottom = Math.max(1, Math.round(percentile));
  return `下位${bottom}%`;
}

function percentileLevel(percentile: number): "高め" | "低め" | "通常" {
  if (percentile >= 75) return "高め";
  if (percentile <= 25) return "低め";
  return "通常";
}

function percentileLevelPlain(
  percentile: number,
): "高い方" | "低い方" | "いつもの範囲" {
  const level = percentileLevel(percentile);
  if (level === "高め") return "高い方";
  if (level === "低め") return "低い方";
  return "いつもの範囲";
}

function deduplicateSources(list: readonly SourceInfo[]): SourceInfo[] {
  const seen = new Set<string>();
  const out: SourceInfo[] = [];
  for (const s of list) {
    const key = `${s.name}|${s.url}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(s);
  }
  return out;
}

function formatWatcherSeriesPart(
  label: string,
  series: WatcherSeries,
  pct: PercentileResult | null,
  clippedCount: number,
): string {
  const pieces: string[] = [];
  if (series.prevMonthDiff !== null) {
    pieces.push(`前月差${formatSigned(series.prevMonthDiff, 1)}`);
  }
  if (pct !== null) {
    pieces.push(`過去5年の${formatRankPosition(pct.percentile)}・n=${pct.n}`);
  } else {
    pieces.push(`過去5年n=${clippedCount}`);
  }
  return `${label} ${series.latest.value.toFixed(1)}（${pieces.join("・")}）`;
}

export function buildDecisionLines(
  input: BuildDecisionLinesInput,
): BuildDecisionLinesResult {
  const { todayJst } = input;
  const defaultWatcher = watcherRegionOfPref(DEFAULT_PREF_CODE);
  const region: DecisionRegionInput = input.region ?? {
    prefCode: DEFAULT_PREF_CODE,
    prefName: "東京都",
    city: "東京",
    watcherRegionKey: defaultWatcher.key,
    watcherRegionLabel: defaultWatcher.label,
  };
  const win5y = rangeWindow("5y", todayJst);
  const lines: DecisionLine[] = [];
  const failed: FailedDecisionItem[] = [];

  // 1. move（引越し・旅行）
  const moveCandidates = nextMoveDays(todayJst, 2);
  const movePrimary = moveCandidates[0] ?? null;
  const moveSecondary = moveCandidates[1] ?? null;
  if (movePrimary) {
    const moveLabels = [movePrimary.rokuyo, ...movePrimary.luckyLabels]
      .filter(Boolean)
      .slice(0, 2)
      .join("・");
    const moveShort = moveLabels
      ? `次の目安は${formatMonthDay(movePrimary.date)}（${movePrimary.weekdayLabel}）の${moveLabels}（あと${movePrimary.daysUntil}日）`
      : `次の目安は${formatMonthDay(movePrimary.date)}（${movePrimary.weekdayLabel}）（あと${movePrimary.daysUntil}日）`;
    lines.push({
      id: "move",
      group: "move",
      cardLabel: "移動",
      title: "引越し・旅行",
      short: moveShort,
      text: movePrimary.text,
      detailAnchor: "#move",
      astrology: true,
      sources: MOVEMENT_SOURCES,
    });
  } else {
    failed.push({ id: "move", label: "引越し・旅行の日取り" });
  }

  // 2. asset（資産の見直し）
  const reviewDates = nextReviewDates(todayJst);
  const moveHints = recentMoveHints({
    todayJst,
    usdjpy: input.usdjpy,
    us10y: input.us10y,
    jp10y: input.jp10y,
    cpanxw: input.cpanxw,
    cotJpy: input.cotJpy,
  });
  const milestones = nextAnomalyMilestones(todayJst, 2);

  if (moveHints.availableCount === 0) {
    failed.push({ id: "asset", label: "資産の見直し（為替・金利・建玉）" });
  } else {
    const reviewPart = `次の区切り（${formatMonthDay(reviewDates.nextHalfYear.date)}）まであと${reviewDates.nextHalfYear.daysUntil}日`;
    let movePart: string;
    let shortMovePart: string;
    if (moveHints.notable.length > 0) {
      movePart = moveHints.notable[0].text;
      shortMovePart = "直近の動きは大きめ";
    } else {
      const sampleCount = moveHints.all[0].stats.n;
      const suffix = moveHints.all.length > 1 ? "ほか" : "";
      movePart = `直近20観測は過去5年の中でいつもの範囲です（上位25%超なし・n=${sampleCount}${suffix}）`;
      shortMovePart = "直近の動きは通常の範囲";
    }
    const assetSources = deduplicateSources(
      moveHints.all.map((item) => marketSourceForHint(item.id)),
    );
    lines.push({
      id: "asset",
      group: "asset",
      cardLabel: "資産",
      title: "資産の見直し",
      short: `${shortMovePart}。次の区切りは${formatMonthDay(reviewDates.nextHalfYear.date)}（あと${reviewDates.nextHalfYear.daysUntil}日）`,
      text: `資産の見直し：${reviewPart}｜${movePart}`,
      detailAnchor: "#asset",
      muted: moveHints.notable.length === 0,
      sources: assetSources,
    });
  }

  // 3. loan（住宅ローン・借り換え）
  let loanLatest: Obs | null = null;
  let loanPercentile5y: PercentileResult | null = null;
  if (!input.jp10y.ok) {
    failed.push({ id: "loan", label: "住宅ローン（借り換え・日本10年債）" });
  } else {
    const clipped = clipToWindow(input.jp10y.data, win5y.from, win5y.to).sort(
      (a, b) => a.date.localeCompare(b.date),
    );
    if (clipped.length === 0) {
      failed.push({ id: "loan", label: "住宅ローン（借り換え・日本10年債）" });
    } else {
      loanLatest = clipped[clipped.length - 1];
      loanPercentile5y = percentileOf(
        loanLatest.value,
        clipped.map((p) => p.value),
      );
      const posText = loanPercentile5y
        ? `過去5年の${formatRankPosition(loanPercentile5y.percentile)}（n=${loanPercentile5y.n}）`
        : `過去5年の件数不足（n=${clipped.length}）`;
      const shortPosText = loanPercentile5y
        ? `過去5年では${percentileLevelPlain(loanPercentile5y.percentile)}`
        : "過去5年の件数不足";
      lines.push({
        id: "loan",
        group: "loan",
        cardLabel: "ローン",
        title: "住宅ローン（長期金利）",
        short: `${shortPosText}（日本の長期金利 ${loanLatest.value.toFixed(2)}%）`,
        text: `住宅ローン（借り換え）：日本10年債 ${loanLatest.value.toFixed(2)}%（財務省・${loanLatest.date}）、${posText}。フラット35の金利は載せていません`,
        detailAnchor: "#economy",
        sources: [marketToSourceInfo("jp10y")],
      });
    }
  }

  // 4. purchase（大きな買い物：CPI 自動車・家庭用耐久財の2品目）
  if (!input.cpiItems.ok) {
    failed.push({
      id: "purchase",
      label: "大きな買い物（CPI 自動車・家庭用耐久財）",
    });
  } else {
    const byId = new Map(input.cpiItems.data.items.map((it) => [it.id, it]));
    const targetItems = [
      byId.get("automobiles"),
      byId.get("household-durables"),
    ].filter((it): it is CpiItemSummary => it !== undefined);

    const parts: string[] = [];
    const shortParts: string[] = [];
    let firstDirection: number | null = null;
    for (const item of targetItems) {
      const yoy = item.yoyDistribution;
      if (yoy.latestYoyPct === null) continue;
      const meta: string[] = [];
      if (yoy.latestDate) {
        meta.push(formatYearMonth(yoy.latestDate));
      }
      meta.push(`n=${yoy.sampleCount}`);
      if (item.lowestMomMonthStatus === "ok" && item.lowestMomMonth !== null) {
        meta.push(
          `過去の前月比最小は${item.lowestMomMonth.month}月・平均${formatSigned(item.lowestMomMonth.meanMomPct, 2, "%")}・n=${item.lowestMomMonth.n}`,
        );
      }
      parts.push(
        `${item.name} 前年同月比${formatSigned(yoy.latestYoyPct, 1, "%")}（${meta.join("・")}）`,
      );
      const roundedYoy = Number(yoy.latestYoyPct.toFixed(1));
      const absText = Math.abs(roundedYoy).toFixed(1);
      const dir = Math.sign(roundedYoy);
      if (shortParts.length === 0) {
        firstDirection = dir;
        const subject =
          item.id === "household-durables"
            ? "家電の物価"
            : `${item.name}の物価`;
        if (dir > 0) {
          shortParts.push(`${subject}は前年より高い（${absText}%）`);
        } else if (dir < 0) {
          shortParts.push(`${subject}は前年より低い（${absText}%）`);
        } else {
          shortParts.push(`${subject}は前年と同水準`);
        }
      } else {
        const shortName = item.id === "household-durables" ? "家電" : item.name;
        const particle = dir === firstDirection ? "も" : "は";
        if (dir > 0) {
          shortParts.push(`${shortName}${particle}高い（${absText}%）`);
        } else if (dir < 0) {
          shortParts.push(`${shortName}${particle}低い（${absText}%）`);
        } else {
          shortParts.push(`${shortName}${particle}前年と同水準`);
        }
      }
    }

    if (parts.length === 0) {
      failed.push({
        id: "purchase",
        label: "大きな買い物（CPI 自動車・家庭用耐久財）",
      });
    } else {
      lines.push({
        id: "purchase",
        group: "purchase",
        cardLabel: "買い物",
        title: "大きな買い物",
        short: shortParts.join("。"),
        text: `大きな買い物（CPI）：${parts.join("／")}`,
        detailAnchor: "#economy",
        sources: [input.cpiItems.data.source],
      });
    }
  }

  // 5. deadline（確定申告など公式で確認できた期限）
  const deadlineStatus = nextDeadlineLine(todayJst);
  const startM = Number(deadlineStatus.startDate.slice(5, 7));
  const startD = Number(deadlineStatus.startDate.slice(8, 10));
  const deadlineShort =
    deadlineStatus.status === "upcoming"
      ? `次の期限は確定申告。受付は${startM}/${startD}から（あと${deadlineStatus.daysToStart}日）`
      : deadlineStatus.status === "open"
        ? deadlineStatus.daysToEnd === 0
          ? "確定申告の受付は本日締切"
          : `確定申告は受付中（期限まであと${deadlineStatus.daysToEnd}日）`
        : "確定申告の受付は終了";
  lines.push({
    id: "deadline",
    group: "deadline",
    cardLabel: "税・制度",
    title: "税・制度の期限",
    short: deadlineShort,
    text: deadlineStatus.text,
    detailAnchor: "#deadline",
    sources: deadlineStatus.sources,
  });

  // 6. business（景気ウォッチャー地域DI：事実のみ）
  let currentRegionPct: PercentileResult | null = null;
  let outlookRegionPct: PercentileResult | null = null;
  const watcherPair = input.cabinetWatcher.ok
    ? watcherForRegion(input.cabinetWatcher.data, region.watcherRegionKey)
    : null;
  if (!input.cabinetWatcher.ok || !watcherPair) {
    failed.push({
      id: "business",
      label: `景気ウォッチャー${region.watcherRegionLabel}DI`,
    });
  } else {
    const curRegion = watcherPair.current;
    const outRegion = watcherPair.outlook;
    const cur5y = clipToWindow(curRegion.points, win5y.from, win5y.to);
    const out5y = clipToWindow(outRegion.points, win5y.from, win5y.to);

    currentRegionPct = percentileOf(
      curRegion.latest.value,
      cur5y.map((p) => p.value),
    );
    outlookRegionPct = percentileOf(
      outRegion.latest.value,
      out5y.map((p) => p.value),
    );

    const curPart = formatWatcherSeriesPart(
      "現状判断DI",
      curRegion,
      currentRegionPct,
      cur5y.length,
    );
    const outPart = formatWatcherSeriesPart(
      "先行き判断DI",
      outRegion,
      outlookRegionPct,
      out5y.length,
    );
    const businessShort = currentRegionPct
      ? `${region.watcherRegionLabel}の街の景況感は、過去5年では${percentileLevelPlain(currentRegionPct.percentile)}`
      : `${region.watcherRegionLabel}の街の景況感は現状${curRegion.latest.value.toFixed(1)}`;
    lines.push({
      id: "business",
      group: "business",
      cardLabel: "景況感",
      title: "景況感",
      short: businessShort,
      text: `景気ウォッチャー${region.watcherRegionLabel}（${formatYearMonth(curRegion.latest.date)}）：${curPart}、${outPart}`,
      detailAnchor: "#economy",
      sources: [input.cabinetWatcher.data.source],
    });
  }

  // 7. estate（マンション価格指数＋住宅地地価）
  const housingOk = input.mlitHousing.ok;
  const housingRes = housingOk
    ? housingForPref(input.mlitHousing.data, region.prefCode)
    : null;
  const landOk = input.landPrice.ok && input.landPrice.data.years.length > 0;
  if (!housingOk && !landOk) {
    failed.push({ id: "estate", label: `${region.prefName}の不動産・地価` });
  } else {
    if (!housingOk) {
      failed.push({
        id: "estate-housing",
        label: `${region.prefName}マンション価格指数`,
      });
    }
    if (!landOk) {
      failed.push({ id: "estate-land-price", label: "この県の地価" });
    }

    const estateParts: string[] = [];
    const estateSources: SourceInfo[] = [];
    let housingShort: string | null = null;
    let landShort: string | null = null;

    if (housingOk && housingRes) {
      const condo = housingRes.condo;
      const yoy = condo.yoy;
      const scopeNote =
        housingRes.scope !== "pref"
          ? `（${housingRes.label}の値。この県の系列は公表されていません）`
          : "";
      const shortScopeNote =
        housingRes.scope !== "pref" ? `（${housingRes.label}の値）` : "";
      estateSources.push(input.mlitHousing.data.source);
      if (yoy.latestYoyPct !== null) {
        const hasPct = yoy.sampleCount >= 10 && yoy.percentile !== null;
        const pos = hasPct
          ? `・過去分布の${formatRankPosition(yoy.percentile!)}・n=${yoy.sampleCount}`
          : `・n=${yoy.sampleCount}`;
        estateParts.push(
          `${housingRes.label}マンション指数 ${condo.latest.value.toFixed(1)}（${formatYearMonth(condo.latest.date)}・前年同月比${formatSigned(yoy.latestYoyPct, 1, "%")}${pos}）${scopeNote}`,
        );
        const roundedYoy = Number(yoy.latestYoyPct.toFixed(1));
        const absYoy = Math.abs(roundedYoy).toFixed(1);
        const isHigh = hasPct && percentileLevel(yoy.percentile!) === "高め";
        if (isHigh) {
          housingShort = `${housingRes.label}のマンション価格は高い方（前年比${roundedYoy < 0 ? "−" : ""}${absYoy}%）${shortScopeNote}`;
        } else if (roundedYoy > 0) {
          housingShort = `${housingRes.label}のマンション価格は前年より高い（${absYoy}%）${shortScopeNote}`;
        } else if (roundedYoy < 0) {
          housingShort = `${housingRes.label}のマンション価格は前年より低い（${absYoy}%）${shortScopeNote}`;
        } else {
          housingShort = `${housingRes.label}のマンション価格は前年と同水準${shortScopeNote}`;
        }
      } else {
        estateParts.push(
          `${housingRes.label}マンション指数 ${condo.latest.value.toFixed(1)}（${formatYearMonth(condo.latest.date)}・n=${condo.n}）${scopeNote}`,
        );
        housingShort = `${housingRes.label}のマンション指数は${condo.latest.value.toFixed(1)}${shortScopeNote}`;
      }
    }

    if (landOk) {
      const lp = input.landPrice.data;
      const latestY = lp.years[lp.years.length - 1];
      estateSources.push(lp.source);
      if (latestY.pref.meanYoyPct !== null) {
        estateParts.push(
          `${region.prefName}住宅地地価 ${latestY.year}年前年変動率平均${formatSigned(latestY.pref.meanYoyPct, 1, "%")}（継続${latestY.pref.yoyCount}地点）`,
        );
        const roundedLand = Number(latestY.pref.meanYoyPct.toFixed(1));
        const absLand = Math.abs(roundedLand).toFixed(1);
        if (roundedLand > 0) {
          landShort = housingOk
            ? `地価も上がっている（${absLand}%）`
            : `${region.prefName}の地価は上がっている（${absLand}%）`;
        } else if (roundedLand < 0) {
          landShort = housingOk
            ? `地価は下がっている（${absLand}%）`
            : `${region.prefName}の地価は下がっている（${absLand}%）`;
        } else {
          landShort = housingOk
            ? "地価は前年と同水準"
            : `${region.prefName}の地価は前年と同水準`;
        }
      } else {
        estateParts.push(
          `${region.prefName}住宅地地価 ${latestY.year}年中央値${latestY.pref.medianPriceYenPerSqm.toLocaleString("ja-JP")}円/㎡（${latestY.pref.n}地点）`,
        );
        landShort = `${housingOk ? "" : `${region.prefName}の`}地価は${Math.round(latestY.pref.medianPriceYenPerSqm / 10000)}万円/㎡`;
      }
    }

    let estateShort: string;
    if (housingShort && landShort) {
      estateShort = `${housingShort}。${landShort}`;
    } else if (housingShort) {
      estateShort = housingShort;
    } else {
      estateShort = landShort ?? `${region.prefName}の地価`;
    }

    lines.push({
      id: "estate",
      group: "estate",
      cardLabel: "不動産",
      title: "マンション・地価",
      short: estateShort,
      text: `${region.prefName}の不動産・地価：${estateParts.join("／")}`,
      detailAnchor: "#estate",
      sources: estateSources,
    });
  }

  const loanUnusedSources = UNUSED_DECISION_SOURCES.filter(
    (s) => s.name.includes("フラット35") || s.name.includes("貸出約定平均金利"),
  );

  const details: DecisionDetails = {
    move: {
      primary: movePrimary,
      secondary: moveSecondary,
      candidates: moveCandidates,
      links: MOVEMENT_LINKS,
      note: MOVEMENT_NOTE,
    },
    asset: {
      reviewDates,
      moveHints,
      milestones,
    },
    loan: {
      latest: loanLatest,
      percentile5y: loanPercentile5y,
      periodFrom: win5y.from,
      periodTo: win5y.to,
      note: LOAN_NOTE,
      unusedSources: loanUnusedSources,
    },
    purchase: {
      items: input.cpiItems.ok ? input.cpiItems.data.items : [],
      from: input.cpiItems.ok ? input.cpiItems.data.from : null,
      to: input.cpiItems.ok ? input.cpiItems.data.to : null,
    },
    deadline: {
      verified: VERIFIED_DEADLINES,
      notShown: NOT_SHOWN_DEADLINES,
      status: deadlineStatus,
    },
    business: {
      regionLabel: region.watcherRegionLabel,
      currentRegion: watcherPair ? watcherPair.current : null,
      outlookRegion: watcherPair ? watcherPair.outlook : null,
      currentNational: input.cabinetWatcher.ok
        ? input.cabinetWatcher.data.current.national
        : null,
      outlookNational: input.cabinetWatcher.ok
        ? input.cabinetWatcher.data.outlook.national
        : null,
      currentRegionPercentile5y: currentRegionPct,
      outlookRegionPercentile5y: outlookRegionPct,
    },
    estate: {
      prefName: region.prefName,
      housing: housingRes
        ? { total: housingRes.total, condo: housingRes.condo }
        : null,
      housingScope: housingRes ? housingRes.scope : null,
      housingLabel: housingRes ? housingRes.label : null,
      housingNational: input.mlitHousing.ok
        ? input.mlitHousing.data.series.national
        : null,
      housingBaseLabel: input.mlitHousing.ok
        ? input.mlitHousing.data.baseLabel
        : null,
      landPriceYears: input.landPrice.ok ? input.landPrice.data.years : [],
      landPricePref: input.landPrice.ok ? input.landPrice.data.pref : null,
      landPriceNagoya: input.landPrice.ok ? input.landPrice.data.nagoya : null,
    },
  };

  return { lines, failed, details };
}
