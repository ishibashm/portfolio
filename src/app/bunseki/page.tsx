import type { Metadata } from "next";
import Link from "next/link";
import { AnomalySection } from "@/components/bunseki/AnomalySection";
import { CalendarSection } from "@/components/bunseki/CalendarSection";
import { ChartReadingSection } from "@/components/bunseki/ChartReadingSection";
import { CorrelationMatrix } from "@/components/bunseki/CorrelationMatrix";
import { CpAnxWBreakdown } from "@/components/bunseki/CpAnxWBreakdown";
import { DecisionDetailsSections } from "@/components/bunseki/DecisionDetailsSections";
import { EventComparisonTables } from "@/components/bunseki/EventComparisonTables";
import { LicenseVerdictsSection } from "@/components/bunseki/LicenseVerdictsSection";
import { MarketTile } from "@/components/bunseki/MarketTile";
import { ParallelGrid } from "@/components/bunseki/ParallelGrid";
import {
  StlSection,
  type StlSectionItem,
} from "@/components/bunseki/StlSection";
import { SummaryCard } from "@/components/bunseki/SummaryCard";
import { ThermometerSection } from "@/components/bunseki/ThermometerSection";
import {
  TimelineChart,
  type TimelineSeriesData,
} from "@/components/bunseki/TimelineChart";
import { TimelineControls } from "@/components/bunseki/TimelineControls";
import { TodayStrip } from "@/components/bunseki/TodayStrip";
import { WeatherSection } from "@/components/bunseki/WeatherSection";
import { shortWeather } from "@/components/home/NationalWeather";
import { memoizedStl } from "@/lib/bunseki/advanced";
import { addDays } from "@/lib/bunseki/anomalyRules";
import {
  fetchCabinetWatcher,
  watcherForRegion,
} from "@/lib/bunseki/cabinetWatcher";
import { buildCalendarEvents } from "@/lib/bunseki/calendarEvents";
import { buildChartReadingData } from "@/lib/bunseki/chart";
import {
  correlationMatrix,
  type CorrelationSeriesInput,
  type DatePoint,
} from "@/lib/bunseki/correlation";
import { cpAnxWSeries, netRatio } from "@/lib/bunseki/cpAnxW";
import { fetchCpiItems, type CpiItemsData } from "@/lib/bunseki/cpiItems";
import { buildDecisionLines } from "@/lib/bunseki/decisionLines";
import {
  buildEventComparisons,
  DATE_ALIGNMENT_NOTE,
  type ComparisonTargetId,
} from "@/lib/bunseki/eventComparison";
import { buildAxis, buildHeroRows, type HeroAxis } from "@/lib/bunseki/hero";
import {
  buildHourSlots,
  fetchTodayHourly,
  JMA_HOURLY_FAIL_REASON,
} from "@/lib/bunseki/hourly";
import { fetchLandPrice } from "@/lib/bunseki/landPrice";
import {
  fetchJp10yHistory,
  fetchUs10yHistory,
  fetchUsdJpyHistory,
  fetchWtiHistory,
  getMarketSnapshot,
  SERIES,
  type MarketSnapshot,
} from "@/lib/bunseki/marketSources";
import type { CotRow, FetchResult } from "@/lib/bunseki/marketTypes";
import { METHODOLOGY_BASE } from "@/lib/bunseki/methodologyConfig";
import { fetchMlitHousing, housingForPref } from "@/lib/bunseki/mlitHousing";
import {
  coordsOfPref,
  HOUSING_SCOPE_OF_PREF,
  prefCodeFromLatLon,
  resolveRegion,
  watcherRegionOfPref,
} from "@/lib/bunseki/region";
import {
  monthlySeasonality,
  turnOfMonthStats,
} from "@/lib/bunseki/seasonalStats";
import { buildThermometer } from "@/lib/bunseki/thermo";
import {
  clipToWindow,
  parseStlQuery,
  parseTimelineQuery,
  RANGES,
  rangeWindow,
  TIMELINE_SERIES,
  withRegionLabels,
  type TimelineSeriesId,
} from "@/lib/bunseki/timeline";
import { buildTodayCalendarSummary } from "@/lib/bunseki/todayCalendar";
import { buildTodaySpotlight } from "@/lib/bunseki/todaySpotlight";
import {
  fetchDailyWeather,
  weatherHistorySource,
  type WeatherDay,
} from "@/lib/bunseki/weatherHistory";
import { NOINDEX_ROBOTS } from "@/lib/siteStructure";
import { pageOpenGraph } from "@/lib/siteUrl";
import { buildTodayDirections } from "@/lib/todayDirections";
import { getNationalWeather } from "@/lib/todayWeather/national";
import { getPrefWeather } from "@/lib/todayWeather/prefForecast";
import { getRegisteredProfile } from "@/lib/todayWeather/registeredOrigin";
import { getHonmeiStar } from "@/utils/ephemerisEngine";
import { parseJapanDateTime, todayInJapan } from "@/utils/japanDate";

// 取得結果は marketSources のメモリに最大24時間置く（県ごとのキー）。頁そのものは毎回描く（ビルド時には取りに行かない）。
// cookies()（登録地の読み取り）と searchParams を読むので動的描画になり、ログイン利用者の頁は共有キャッシュに載らない。
// force-dynamic は書かない（索引しない頁なので sitemap の見張りとも整合する）。
export const revalidate = 0;

const PAGE_TITLE = "多角的な分析（暦・方位・天気・市場・アノマリー）";
const PAGE_DESCRIPTION =
  "為替・国債利回り・原油・CFTC建玉・不動産・景況感・CPI・天気・暦と天文を同じ時間軸で重ね、変化どうしの相関やイベント日の差、次に決める時期の目安をまとめたダッシュボードです。";

export const metadata: Metadata = {
  title: PAGE_TITLE,
  description: PAGE_DESCRIPTION,
  alternates: { canonical: "/bunseki" },
  robots: NOINDEX_ROBOTS,
  openGraph: pageOpenGraph("/bunseki", PAGE_TITLE, PAGE_DESCRIPTION),
};

const MACRO_IDS = new Set(["usdjpy", "jp10y", "us10y"]);
const COT_IDS = new Set(["cot-vix", "cot-es", "cot-jpy"]);
const FETCH_FAIL = { ok: false as const, reason: "取得できませんでした" };

function emptyMarketSnapshot(): MarketSnapshot {
  return {
    tiles: SERIES.map((info) => ({ info, result: FETCH_FAIL })),
    cot: FETCH_FAIL,
  };
}

function cotRowsToPctPoints(rows: readonly CotRow[]): DatePoint[] {
  const out: DatePoint[] = [];
  for (const row of rows) {
    const r = netRatio(row);
    if (r === null) continue;
    out.push({ date: row.date, value: r * 100 });
  }
  return out;
}

function pickCpiCarPoints(cpiRes: FetchResult<CpiItemsData>): DatePoint[] {
  if (!cpiRes.ok) return [];
  const auto = cpiRes.data.items.find((it) => it.id === "automobiles");
  if (!auto) return [];
  // 2020年基準と2025年基準は連結せず、点数の多い単一基準の系列を使う
  return auto.base2020.n >= auto.base2025.n
    ? [...auto.base2020.points]
    : [...auto.base2025.points];
}

function shiftIsoYears(iso: string, deltaYears: number): string {
  const y = Number(iso.slice(0, 4)) + deltaYears;
  const m = iso.slice(5, 7);
  const d = iso.slice(8, 10);
  if (m === "02" && d === "29") {
    const isLeap = (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
    if (!isLeap) return `${String(y).padStart(4, "0")}-02-28`;
  }
  return `${String(y).padStart(4, "0")}-${m}-${d}`;
}

async function fetchWeatherWithClimatology(
  prefCode: number,
  axis: HeroAxis,
  now: Date,
): Promise<{
  windowRes: FetchResult<{ days: WeatherDay[]; missingMonths: string[] }>;
  allDays: WeatherDay[];
}> {
  const windowRes = await fetchDailyWeather(
    prefCode,
    axis.from,
    axis.today,
    now,
  ).catch(() => FETCH_FAIL);

  const byDate = new Map<string, WeatherDay>();
  if (windowRes.ok) {
    for (const d of windowRes.data.days) byDate.set(d.date, d);
  }

  // 季節の帯（平年の幅）には過去の同日付が最低3年分必要。
  // 5年表示では windowRes 自体が5年分を持つため追加取得は不要。
  if (axis.range === "3m") {
    const spanFrom = addDays(axis.from, -3);
    const spanTo = addDays(axis.to, 3);
    const pastSlices = await Promise.all(
      [-1, -2, -3].map((delta) => {
        const sliceFrom = shiftIsoYears(spanFrom, delta);
        const rawTo = shiftIsoYears(spanTo, delta);
        const sliceTo = rawTo < axis.today ? rawTo : axis.today;
        return fetchDailyWeather(prefCode, sliceFrom, sliceTo, now).catch(
          () => FETCH_FAIL,
        );
      }),
    );
    for (const res of pastSlices) {
      if (!res.ok) continue;
      for (const d of res.data.days) {
        if (!byDate.has(d.date)) byDate.set(d.date, d);
      }
    }
  } else if (axis.range === "1y") {
    const from3y = addDays(axis.today, -(366 * 3 + 7));
    const res3y = await fetchDailyWeather(
      prefCode,
      from3y,
      axis.today,
      now,
    ).catch(() => FETCH_FAIL);
    if (res3y.ok) {
      for (const d of res3y.data.days) {
        if (!byDate.has(d.date)) byDate.set(d.date, d);
      }
    }
  }

  const allDays = Array.from(byDate.values()).sort((a, b) =>
    a.date.localeCompare(b.date),
  );
  return { windowRes, allDays };
}

interface BunsekiPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function BunsekiDashboardPage({
  searchParams,
}: BunsekiPageProps) {
  const now = new Date();
  const today = todayInJapan(now);
  const resolvedSearchParams = await searchParams;
  const { range, selected, tf } = parseTimelineQuery(resolvedSearchParams);
  const stl = parseStlQuery(resolvedSearchParams);
  const window = rangeWindow(range, today);
  const heroAxis = buildAxis({ todayJst: today, range, tf });

  const profile = await getRegisteredProfile().catch(() => null);
  const registeredPrefCode = profile?.origin
    ? prefCodeFromLatLon(profile.origin.lat, profile.origin.lon)
    : null;
  const region = resolveRegion({
    registeredPrefCode,
    queryPref: resolvedSearchParams.pref,
  });
  const watcherRegion = watcherRegionOfPref(region.prefCode);
  const queryPref = region.source === "query" ? region.prefCode : undefined;
  const weatherSrc = weatherHistorySource(region.prefCode);

  const honmeiStar = (() => {
    if (!profile?.birthDate) return null;
    const birth = parseJapanDateTime(profile.birthDate);
    if (Number.isNaN(birth.getTime())) return null;
    try {
      return getHonmeiStar(birth).classical;
    } catch {
      return null;
    }
  })();

  const personalDirInfo = (() => {
    if (honmeiStar === null) return null;
    try {
      const dirs = buildTodayDirections(now);
      const found = dirs.stars.find((s) => s.star === honmeiStar);
      if (!found) return null;
      return {
        honmei: { star: found.star, name: found.name },
        personalDirections: {
          lucky: found.today.lucky,
          unlucky: found.today.unlucky,
        },
      };
    } catch {
      return null;
    }
  })();

  const [
    snapshot,
    prefWeather,
    weather,
    calendarSummary,
    jp10yHistRes,
    weatherBundle,
    wtiHistRes,
    mlitHousingRes,
    landPriceRes,
    cabinetWatcherRes,
    cpiItemsRes,
    hourlyRes,
  ] = await Promise.all([
    getMarketSnapshot().catch(() => emptyMarketSnapshot()),
    getPrefWeather(region.prefCode, undefined, now).catch(() => null),
    getNationalWeather().catch(() => null),
    Promise.resolve().then(() => buildTodayCalendarSummary(now)),
    fetchJp10yHistory().catch(() => FETCH_FAIL),
    fetchWeatherWithClimatology(region.prefCode, heroAxis, now),
    fetchWtiHistory(now).catch(() => FETCH_FAIL),
    fetchMlitHousing().catch(() => FETCH_FAIL),
    fetchLandPrice(region.prefCode, now).catch(() => FETCH_FAIL),
    fetchCabinetWatcher().catch(() => FETCH_FAIL),
    fetchCpiItems().catch(() => FETCH_FAIL),
    fetchTodayHourly({ prefCode: region.prefCode }).catch(() => ({
      ok: false as const,
      data: null,
      error: JMA_HOURLY_FAIL_REASON,
    })),
  ]);
  const weatherHistRes = weatherBundle.windowRes;
  const heroWeatherDays = weatherBundle.allDays;
  const hourlyData = hourlyRes.ok ? hourlyRes.data : null;
  const hourlyJikiban = (() => {
    try {
      const coords =
        region.source === "registered" && profile?.origin
          ? { lat: profile.origin.lat, lon: profile.origin.lon }
          : coordsOfPref(region.prefCode);
      return buildHourSlots({
        todayJst: hourlyData?.date ?? today,
        lat: coords.lat,
        lon: coords.lon,
        honmeiStar,
      });
    } catch {
      return null;
    }
  })();

  // FRB は同時アクセスで空応答になることがあるため、H10/H15 の通常取得後に直列で履歴を取得
  const usdJpyHistRes = await fetchUsdJpyHistory(now).catch(() => FETCH_FAIL);
  const us10yHistRes = await fetchUs10yHistory(now).catch(() => FETCH_FAIL);

  const calendarEvents = buildCalendarEvents(window.from, window.to);

  const weatherDays = weatherHistRes.ok
    ? clipToWindow(weatherHistRes.data.days, window.from, window.to)
    : [];
  const weatherMissingMonths = weatherHistRes.ok
    ? weatherHistRes.data.missingMonths
    : [];
  const rainDates = new Set<string>(
    weatherDays
      .filter((d) => d.precip !== null && d.precip >= 1)
      .map((d) => d.date),
  );

  const cotOk = snapshot.cot.ok;
  const cotData = snapshot.cot.ok ? snapshot.cot.data : null;
  const cpanxwFullPoints = cotOk && cotData ? cpAnxWSeries(cotData, 270) : [];
  const cotJpyFullPoints =
    cotOk && cotData ? cotRowsToPctPoints(cotData["097741"]) : [];

  const cpiCarAllPoints = pickCpiCarPoints(cpiItemsRes);

  const housingPair = mlitHousingRes.ok
    ? housingForPref(mlitHousingRes.data, region.prefCode)
    : null;
  const housingLabel =
    housingPair?.label ??
    HOUSING_SCOPE_OF_PREF[region.prefCode]?.label ??
    "全国";
  const watcherPair = cabinetWatcherRes.ok
    ? watcherForRegion(cabinetWatcherRes.data, watcherRegion.key)
    : null;

  const regionalSeries = withRegionLabels(TIMELINE_SERIES, {
    city: region.city,
    housingLabel,
    watcherRegionLabel: watcherRegion.label,
    weatherSource: weatherSrc,
  });

  const pointsById: Record<
    TimelineSeriesId,
    { ok: boolean; points: DatePoint[] }
  > = {
    usdjpy: usdJpyHistRes.ok
      ? {
          ok: true,
          points: clipToWindow(usdJpyHistRes.data, window.from, window.to),
        }
      : { ok: false, points: [] },
    us10y: us10yHistRes.ok
      ? {
          ok: true,
          points: clipToWindow(us10yHistRes.data, window.from, window.to),
        }
      : { ok: false, points: [] },
    jp10y: jp10yHistRes.ok
      ? {
          ok: true,
          points: clipToWindow(jp10yHistRes.data, window.from, window.to),
        }
      : { ok: false, points: [] },
    wti: wtiHistRes.ok
      ? {
          ok: true,
          points: clipToWindow(wtiHistRes.data, window.from, window.to),
        }
      : { ok: false, points: [] },
    "cot-vix":
      cotOk && cotData
        ? {
            ok: true,
            points: clipToWindow(
              cotRowsToPctPoints(cotData["1170E1"]),
              window.from,
              window.to,
            ),
          }
        : { ok: false, points: [] },
    "cot-es":
      cotOk && cotData
        ? {
            ok: true,
            points: clipToWindow(
              cotRowsToPctPoints(cotData["13874A"]),
              window.from,
              window.to,
            ),
          }
        : { ok: false, points: [] },
    "cot-jpy":
      cotOk && cotData
        ? {
            ok: true,
            points: clipToWindow(cotJpyFullPoints, window.from, window.to),
          }
        : { ok: false, points: [] },
    cpanxw:
      cotOk && cotData
        ? {
            ok: true,
            points: clipToWindow(cpanxwFullPoints, window.from, window.to),
          }
        : { ok: false, points: [] },
    temp: weatherHistRes.ok
      ? {
          ok: true,
          points: weatherDays
            .filter((d) => d.tempMean !== null)
            .map((d) => ({ date: d.date, value: d.tempMean as number })),
        }
      : { ok: false, points: [] },
    precip: weatherHistRes.ok
      ? {
          ok: true,
          points: weatherDays
            .filter((d) => d.precip !== null)
            .map((d) => ({ date: d.date, value: d.precip as number })),
        }
      : { ok: false, points: [] },
    "mansion-aichi": housingPair
      ? {
          ok: true,
          points: clipToWindow(
            housingPair.condo.points,
            window.from,
            window.to,
          ),
        }
      : { ok: false, points: [] },
    "watcher-tokai": watcherPair
      ? {
          ok: true,
          points: clipToWindow(
            watcherPair.current.points,
            window.from,
            window.to,
          ),
        }
      : { ok: false, points: [] },
    "cpi-car":
      cpiItemsRes.ok && cpiCarAllPoints.length > 0
        ? {
            ok: true,
            points: clipToWindow(cpiCarAllPoints, window.from, window.to),
          }
        : { ok: false, points: [] },
  };

  const seriesById = Object.fromEntries(
    regionalSeries.map((def) => [
      def.id,
      {
        def,
        ok: pointsById[def.id].ok,
        points: pointsById[def.id].points,
      } satisfies TimelineSeriesData,
    ]),
  ) as unknown as Record<TimelineSeriesId, TimelineSeriesData>;

  const failedIds = new Set<TimelineSeriesId>(
    regionalSeries.filter((def) => !seriesById[def.id].ok).map((def) => def.id),
  );

  const corrInputs: CorrelationSeriesInput[] = regionalSeries.map((def) => ({
    id: def.id,
    frequency: def.frequency,
    levels: seriesById[def.id].points,
    kind: def.changeKind,
    scale: def.changeScale,
  }));
  const corrMatrix = correlationMatrix(corrInputs);

  const eventComparisons = buildEventComparisons({
    usdjpy: seriesById.usdjpy.points,
    us10y: seriesById.us10y.points,
    jp10y: seriesById.jp10y.points,
    calendar: calendarEvents,
    weather: weatherHistRes.ok ? weatherDays : null,
  });

  const decision = buildDecisionLines({
    todayJst: today,
    region: {
      prefCode: region.prefCode,
      prefName: region.prefName,
      city: region.city,
      watcherRegionKey: watcherRegion.key,
      watcherRegionLabel: watcherRegion.label,
    },
    usdjpy: usdJpyHistRes,
    us10y: us10yHistRes,
    jp10y: jp10yHistRes,
    cpanxw:
      cotOk && cpanxwFullPoints.length > 0
        ? { ok: true, data: cpanxwFullPoints }
        : FETCH_FAIL,
    cotJpy:
      cotOk && cotJpyFullPoints.length > 0
        ? { ok: true, data: cotJpyFullPoints }
        : FETCH_FAIL,
    mlitHousing: mlitHousingRes,
    landPrice: landPriceRes,
    cabinetWatcher: cabinetWatcherRes,
    cpiItems: cpiItemsRes,
  });

  const heroResult = buildHeroRows({
    todayJst: today,
    range,
    tf,
    stl,
    region: {
      prefCode: region.prefCode,
      prefName: region.prefName,
      city: region.city,
      watcherRegionKey: watcherRegion.key,
      watcherRegionLabel: watcherRegion.label,
    },
    weatherDays: heroWeatherDays,
    prefWeather,
    usdjpy: usdJpyHistRes.ok ? usdJpyHistRes.data : undefined,
    us10y: us10yHistRes.ok ? us10yHistRes.data : undefined,
    jp10y: jp10yHistRes.ok ? jp10yHistRes.data : undefined,
    cotJpy: cotOk && cotJpyFullPoints.length > 0 ? cotJpyFullPoints : undefined,
    cabinetWatcher: cabinetWatcherRes,
    cpiItems: cpiItemsRes,
    mlitHousing: mlitHousingRes,
    decision,
  });
  const weatherSky = prefWeather
    ? shortWeather(prefWeather.today.weather)
    : null;

  const thermoUsdjpy = usdJpyHistRes.ok ? usdJpyHistRes.data : undefined;
  const thermoUs10y = us10yHistRes.ok ? us10yHistRes.data : undefined;
  const thermoJp10y = jp10yHistRes.ok ? jp10yHistRes.data : undefined;
  const thermoCotJpy =
    cotOk && cotJpyFullPoints.length > 0 ? cotJpyFullPoints : undefined;
  const thermoWatcher = watcherPair ? watcherPair.current.points : undefined;
  const thermoCpiCar = cpiCarAllPoints.length > 0 ? cpiCarAllPoints : undefined;
  const thermoHousing = housingPair ? housingPair.condo.points : undefined;

  const thermometerFailed =
    !thermoUsdjpy &&
    !thermoUs10y &&
    !thermoJp10y &&
    !thermoCotJpy &&
    !thermoWatcher &&
    !thermoCpiCar &&
    !thermoHousing;

  const thermometer = buildThermometer({
    todayJst: today,
    usdjpy: thermoUsdjpy,
    us10y: thermoUs10y,
    jp10y: thermoJp10y,
    cotJpy: thermoCotJpy,
    watcher: thermoWatcher,
    watcherRegionLabel: watcherRegion.label,
    cpiCar: thermoCpiCar,
    housing: thermoHousing,
    housingRegionLabel: housingLabel,
  });

  const stlItems: StlSectionItem[] = [
    {
      id: "watcher",
      label: `景況感（${watcherRegion.label}）`,
      rawPoints: thermoWatcher ?? [],
      stl: thermoWatcher
        ? memoizedStl({
            id: `watcher-${watcherRegion.key}`,
            points: thermoWatcher,
            todayJst: today,
          })
        : null,
    },
    {
      id: "cpi",
      label: "物価（自動車CPI）",
      rawPoints: thermoCpiCar ?? [],
      stl: thermoCpiCar
        ? memoizedStl({
            id: "cpi-car",
            points: thermoCpiCar,
            todayJst: today,
          })
        : null,
    },
    {
      id: "housing",
      label: `マンション価格（${housingLabel}）`,
      rawPoints: thermoHousing ?? [],
      stl: thermoHousing
        ? memoizedStl({
            id: `housing-${region.prefCode}`,
            points: thermoHousing,
            todayJst: today,
          })
        : null,
    },
  ];

  const chartReading = buildChartReadingData({
    todayJst: today,
    tf,
    city: region.city,
    watcherRegionLabel: watcherRegion.label,
    watcherRegionKey: watcherRegion.key,
    usdjpy: thermoUsdjpy,
    us10y: thermoUs10y,
    jp10y: thermoJp10y,
    cotJpy: thermoCotJpy,
    weatherDays: heroWeatherDays,
    watcherPoints: thermoWatcher,
  });

  const failedTargets = new Set<ComparisonTargetId>();
  if (!seriesById.usdjpy.ok) failedTargets.add("usdjpy");
  if (!seriesById.us10y.ok) failedTargets.add("us10y");
  if (!seriesById.jp10y.ok) failedTargets.add("jp10y");

  const seasonal = usdJpyHistRes.ok
    ? monthlySeasonality(usdJpyHistRes.data)
    : null;
  const tom = usdJpyHistRes.ok ? turnOfMonthStats(usdJpyHistRes.data) : null;
  const historyFailed = !usdJpyHistRes.ok;

  const latestObservedWeather = (() => {
    if (!weatherHistRes.ok || weatherDays.length === 0) return null;
    const valid = weatherDays.filter(
      (d) => d.date <= today && (d.tempMean !== null || d.precip !== null),
    );
    if (valid.length === 0) return null;
    valid.sort((a, b) => a.date.localeCompare(b.date));
    const last = valid[valid.length - 1];
    return { date: last.date, tempMean: last.tempMean, precip: last.precip };
  })();

  const todaySpotlight = buildTodaySpotlight({
    todayJst: today,
    calendar: calendarSummary,
    weather: prefWeather,
    observed: latestObservedWeather,
    region: { prefCode: region.prefCode, city: region.city },
    honmei: personalDirInfo?.honmei ?? null,
    personalDirections: personalDirInfo?.personalDirections ?? null,
  });

  const macroTiles = snapshot.tiles.filter((t) => MACRO_IDS.has(t.info.id));
  const cotTiles = snapshot.tiles.filter((t) => COT_IDS.has(t.info.id));

  return (
    <main className="wg-page min-h-screen px-2.5 py-2 sm:px-4 sm:py-2.5">
      <div className="mx-auto max-w-[1700px] min-w-0 space-y-3 sm:space-y-4">
        <SummaryCard
          range={range}
          tf={tf}
          stl={stl}
          selected={selected}
          region={region}
          hero={heroResult}
          thermometer={thermometer}
          thermometerFailed={thermometerFailed}
          weatherSky={weatherSky}
          hourly={hourlyData}
          hourlyJikiban={hourlyJikiban}
          today={todaySpotlight}
          decision={decision}
        />

        {/* 全指標を同じ期間・同じ横軸で格子に並べる（small multiples）。開いたまま */}
        <ParallelGrid
          range={range}
          from={window.from}
          to={window.to}
          series={regionalSeries}
          seriesById={seriesById}
        />

        {/* 詳細1：今日の天気（気象庁）— 既定でたたむ */}
        <details id="weather" className="wg-card p-4 sm:p-5">
          <summary className="cursor-pointer text-sm font-bold hover:text-accent sm:text-base">
            今日の天気（気象庁）
          </summary>
          <div className="mt-4">
            <WeatherSection
              weather={weather}
              prefWeather={prefWeather}
              region={region}
            />
          </div>
        </details>

        {/* 詳細2：今日の暦と方位 — 既定でたたむ */}
        <details id="calendar" className="wg-card p-4 sm:p-5">
          <summary className="cursor-pointer text-sm font-bold hover:text-accent sm:text-base">
            今日の暦と方位（占い上の目安）
          </summary>
          <div className="mt-4">
            <CalendarSection summary={calendarSummary} />
          </div>
        </details>

        {/* 詳細1：重ねて見る（グラフ）— 既定でたたむ */}
        <details id="timeline" className="wg-card p-4 sm:p-5">
          <summary className="cursor-pointer text-sm font-bold hover:text-accent sm:text-base">
            重ねて見る（グラフ）
            <span className="ml-2 text-xs font-normal text-ink-muted">
              対象期間：{RANGES[range].label}（{window.from}〜{window.to}）
            </span>
          </summary>

          <div className="mt-4 space-y-4">
            <TimelineControls
              range={range}
              tf={tf}
              stl={stl}
              selected={selected}
              series={regionalSeries}
              queryPref={queryPref}
            />

            <TimelineChart
              range={range}
              from={window.from}
              to={window.to}
              selected={selected}
              seriesById={seriesById}
              calendar={calendarEvents}
              rainDates={rainDates}
              weatherMissingMonths={weatherMissingMonths}
              weatherFailed={!weatherHistRes.ok}
            />
          </div>
        </details>

        {/* 詳細：チャートの読み方（足と手法）— 既定でたたむ */}
        <ChartReadingSection data={chartReading} />

        {/* 詳細：全体の温度計（構成）— 既定でたたむ */}
        <ThermometerSection
          thermometer={thermometer}
          failed={thermometerFailed}
        />

        {/* 詳細：季節と傾向（STL）— 既定でたたむ */}
        <StlSection items={stlItems} />

        {/* 詳細2〜7：意思決定の詳細（#move #asset #estate #economy #deadline #unused） */}
        <DecisionDetailsSections
          decision={decision}
          mlitHousing={mlitHousingRes}
          landPrice={landPriceRes}
          cabinetWatcher={cabinetWatcherRes}
          cpiItems={cpiItemsRes}
        />

        {/* 詳細8：相関の表（変化どうし） */}
        <details id="correlation" className="wg-card p-4 sm:p-5">
          <summary className="cursor-pointer text-sm font-bold hover:text-accent sm:text-base">
            相関の表（変化どうし）
            <span className="ml-2 text-xs font-normal text-ink-muted">
              全{TIMELINE_SERIES.length}系列のピアソン相関係数 r（
              {RANGES[range].label}）
            </span>
          </summary>
          <div className="mt-4">
            <CorrelationMatrix
              range={range}
              from={window.from}
              to={window.to}
              matrix={corrMatrix}
              failedIds={failedIds}
              series={regionalSeries}
            />
          </div>
        </details>

        {/* 詳細9：イベントの日とそれ以外の日 */}
        <details id="events" className="wg-card p-4 sm:p-5">
          <summary className="cursor-pointer text-sm font-bold hover:text-accent sm:text-base">
            イベントの日とそれ以外の日
            <span className="ml-2 text-xs font-normal text-ink-muted">
              暦・天文・アノマリー・天気の比較表（{RANGES[range].label}）
            </span>
          </summary>
          <div className="mt-4">
            <EventComparisonTables
              range={range}
              from={window.from}
              to={window.to}
              result={eventComparisons}
              failedTargets={failedTargets}
            />
          </div>
        </details>

        {/* 詳細10：今日の値の詳細 */}
        <details id="details" className="wg-card p-4 sm:p-5">
          <summary className="cursor-pointer text-sm font-bold hover:text-accent sm:text-base">
            今日の値の詳細（暦・天気・市場・アノマリーのタイル）
          </summary>

          <div className="mt-5 space-y-8">
            <TodayStrip
              calendar={calendarSummary}
              weather={weather}
              prefWeather={prefWeather}
              cityLabel={region.city}
              snapshot={snapshot}
              wti={wtiHistRes}
            />

            <section
              id="market"
              aria-labelledby="market-heading"
              className="space-y-6"
            >
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 id="market-heading" className="text-xl font-bold">
                    市場
                  </h2>
                  <span className="wg-chip">元データの実測</span>
                </div>
                <p className="text-xs leading-relaxed text-ink-muted">
                  合成した指標の数字ではなく、元になる市場データをそのまま並べます。
                </p>
              </div>

              <div className="space-y-4">
                <h3 className="text-lg font-bold">
                  元の市場データ（為替・金利）
                </h3>
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
                  {macroTiles.map((tile) => (
                    <MarketTile key={tile.info.id} tile={tile} />
                  ))}
                </div>
              </div>

              <div className="space-y-4">
                <h3 className="text-lg font-bold">
                  CP-ANX-W の元データ（CFTC 建玉）
                </h3>
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
                  {cotTiles.map((tile) => (
                    <MarketTile key={tile.info.id} tile={tile} />
                  ))}
                </div>
              </div>

              <div className="space-y-4">
                <h3 className="text-lg font-bold">
                  その元データから作った合成指標
                </h3>
                <CpAnxWBreakdown cot={snapshot.cot} />
              </div>
            </section>

            <AnomalySection
              today={today}
              seasonal={seasonal}
              tom={tom}
              historyFailed={historyFailed}
            />
          </div>
        </details>

        {/* 詳細11：出典と規約の判定 */}
        <LicenseVerdictsSection />

        {/* 詳細12：方法と注意 */}
        <details id="method" className="wg-card p-4 sm:p-5">
          <summary className="cursor-pointer text-sm font-bold hover:text-accent sm:text-base">
            方法と注意
            <span className="ml-2 text-xs font-normal text-ink-muted">
              前提と限界・日付のそろえ方・検定・ものさしの作り方
            </span>
          </summary>

          <div className="mt-4 space-y-4 text-xs leading-relaxed text-ink-muted">
            <div className="space-y-1.5">
              <h2 className="text-sm font-bold text-ink">前提と限界</h2>
              <ul className="list-disc space-y-1.5 pl-5">
                <li>
                  暦・方位は占いの枠であり、市場・天気・公的統計の実測値とは切り分けて並べています。
                </li>
                <li>
                  相関やイベント日の差は因果を示しません。多数の組を同時に検定しているため偶然の偏りが出やすく、将来の値動きを示すものではありません。
                </li>
                <li>
                  取得に失敗した項目は推測で埋めず「取得できませんでした」と表示します。市場・公的データはサーバーメモリに最大24時間キャッシュします。
                </li>
              </ul>
            </div>

            <div className="space-y-1">
              <h2 className="text-sm font-bold text-ink">日付のそろえ方</h2>
              <p>{DATE_ALIGNMENT_NOTE}</p>
            </div>

            <div className="space-y-1">
              <h2 className="text-sm font-bold text-ink">検定の方法</h2>
              <p>
                相関表は変化どうしのピアソン相関係数 r に対する両側 t
                検定、イベント比較は Welch の t 検定と並べ替え検定（2,000回）に
                FDR（Benjamini–Hochberg、q=0.05）の多重比較補正を組み合わせています。
              </p>
            </div>

            <div className="flex flex-wrap gap-4 pt-1 text-sm">
              <Link
                href={`${METHODOLOGY_BASE}/cp-anx-w`}
                className="font-semibold text-accent hover:underline"
              >
                CP-ANX-W の定義と計算方法 →
              </Link>
              <Link
                href={METHODOLOGY_BASE}
                className="font-semibold text-accent hover:underline"
              >
                ものさしの作り方 →
              </Link>
            </div>

            <div className="space-y-1 border-t border-theme-border pt-3">
              <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="font-semibold text-ink">主な出典：</span>
                <a
                  href="https://www.jma.go.jp/bosai/forecast/"
                  rel="noopener"
                  className="text-accent hover:underline"
                >
                  気象庁（天気予報）
                </a>
                <a
                  href={weatherSrc.url}
                  rel="noopener"
                  className="text-accent hover:underline"
                >
                  {weatherSrc.name}（加工して作成）
                </a>
                <a
                  href="https://eco.mtk.nao.ac.jp/koyomi/yoko/2026/rekiyou262.html"
                  rel="noopener"
                  className="text-accent hover:underline"
                >
                  国立天文台
                </a>
                <a
                  href="https://www.federalreserve.gov/releases/h10/"
                  rel="noopener"
                  className="text-accent hover:underline"
                >
                  米連邦準備制度理事会（FRB）
                </a>
                <a
                  href="https://www.mof.go.jp/jgbs/reference/interest_rate/index.htm"
                  rel="noopener"
                  className="text-accent hover:underline"
                >
                  財務省（加工して作成）
                </a>
                <a
                  href="https://www.cftc.gov/MarketReports/CommitmentsofTraders/index.htm"
                  rel="noopener"
                  className="text-accent hover:underline"
                >
                  米商品先物取引委員会（CFTC）
                </a>
                <a
                  href="https://www.eia.gov/dnav/pet/hist/RWTCD.htm"
                  rel="noopener"
                  className="text-accent hover:underline"
                >
                  米エネルギー情報局（EIA・FRED経由）
                </a>
              </p>
              <p>{weatherSrc.licenseNote}</p>
            </div>
          </div>
        </details>
      </div>
    </main>
  );
}
