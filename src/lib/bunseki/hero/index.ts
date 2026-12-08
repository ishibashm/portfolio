export const HERO_NOTE =
  "暦・方位・占星術は占い上の目安／市場・統計は投資助言ではありません／帯は過去の動きの幅で予測ではありません／相関は因果ではありません／テクニカル指標は過去の値動きの説明で、将来を示すものではありません";

export {
  axisTicks,
  buildAxis,
  effectiveRangeForTf,
  HERO_FUTURE_DAYS,
  HERO_TODAY_FRAC,
  HERO_WEEKLY_FUTURE_DAYS,
  rangeAutoExpandNote,
  type AxisTick,
  type BuildAxisInput,
  type HeroAxis,
  type HeroRangeKey,
} from "./axis";

export {
  positionWord,
  quantileSorted,
  regimeWords,
  sma,
  smaSlopeWord,
  volatilityWord,
  type PositionResult,
  type PositionWord,
  type RegimeResult,
  type SmaSlopeResult,
  type TrendWord,
  type VolatilityResult,
  type VolatilityWord,
} from "./stats";

export {
  buildFanBand,
  MIN_FAN_SAMPLE,
  type BuildFanBandInput,
  type FanBand,
  type FanBandPoint,
} from "./fan";

export {
  addWeekdays,
  anchorEventPath,
  businessDaysBetween,
  EVENT_AVG_LABEL,
  eventWindowAverage,
  findFutureEvents,
  MIN_EVENT_SAMPLE,
  nextOrSameWeekday,
  pastEventDates,
  type AnchoredEventPoint,
  type AnchorEventPathInput,
  type EventWindowAverageInput,
  type EventWindowAverageResult,
  type EventWindowPoint,
  type HeroEventItem,
  type HeroEventType,
} from "./events";

export {
  aggregateClimatologyBand,
  climatologyBand,
  MIN_SEASONAL_YEARS,
  monthlySeasonBand,
  type ClimatologyPoint,
  type DailyTempInput,
  type MonthlySeasonBand,
  type MonthlySeasonBandPoint,
} from "./seasonal";

export {
  buildHeroRows,
  MAX_HERO_CHANGEPOINTS_PER_ROW,
  type BuildHeroRowsInput,
  type BuildHeroRowsResult,
  type HeroBeyondItem,
  type HeroBollingerPoint,
  type HeroChangePoint,
  type HeroEventOverlay,
  type HeroFlag,
  type HeroIndicatorOverlay,
  type HeroMark,
  type HeroRegionInput,
  type HeroRow,
  type HeroRowId,
  type HeroRowKind,
  type HeroSeasonBand,
  type HeroSubSeries,
  type HeroTodaySummary,
  type HeroTone,
} from "./rows";
