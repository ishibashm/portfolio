import type { Metadata } from "next";
import Link from "next/link";
import { AnomalySection } from "@/components/bunseki/AnomalySection";
import { CalendarSection } from "@/components/bunseki/CalendarSection";
import { CorrelationMatrix } from "@/components/bunseki/CorrelationMatrix";
import { CpAnxWBreakdown } from "@/components/bunseki/CpAnxWBreakdown";
import { EventComparisonTables } from "@/components/bunseki/EventComparisonTables";
import { MarketTile } from "@/components/bunseki/MarketTile";
import {
  TimelineChart,
  type TimelineSeriesData,
} from "@/components/bunseki/TimelineChart";
import { TimelineControls } from "@/components/bunseki/TimelineControls";
import { TodayStrip } from "@/components/bunseki/TodayStrip";
import { WeatherSection } from "@/components/bunseki/WeatherSection";
import { buildCalendarEvents } from "@/lib/bunseki/calendarEvents";
import {
  correlationMatrix,
  type CorrelationSeriesInput,
  type DatePoint,
} from "@/lib/bunseki/correlation";
import { cpAnxWSeries, netRatio } from "@/lib/bunseki/cpAnxW";
import {
  buildEventComparisons,
  type ComparisonTargetId,
} from "@/lib/bunseki/eventComparison";
import {
  LICENSE_CHECKED_AT,
  LICENSE_VERDICTS,
} from "@/lib/bunseki/licenseVerdicts";
import {
  fetchJp10yHistory,
  fetchUs10yHistory,
  fetchUsdJpyHistory,
  fetchWtiHistory,
  getMarketSnapshot,
  SERIES,
  type MarketSnapshot,
} from "@/lib/bunseki/marketSources";
import type { CotRow } from "@/lib/bunseki/marketTypes";
import { METHODOLOGY_BASE } from "@/lib/bunseki/methodologyConfig";
import {
  monthlySeasonality,
  turnOfMonthStats,
} from "@/lib/bunseki/seasonalStats";
import {
  clipToWindow,
  parseTimelineQuery,
  rangeWindow,
  TIMELINE_SERIES,
  type TimelineSeriesId,
} from "@/lib/bunseki/timeline";
import { buildTodayCalendarSummary } from "@/lib/bunseki/todayCalendar";
import {
  fetchNagoyaDailyWeather,
  WEATHER_HISTORY_SOURCE,
} from "@/lib/bunseki/weatherHistory";
import { NOINDEX_ROBOTS } from "@/lib/siteStructure";
import { pageOpenGraph } from "@/lib/siteUrl";
import { getNationalWeather } from "@/lib/todayWeather/national";
import { todayInJapan } from "@/utils/japanDate";

// 取得結果は marketSources のメモリに最大24時間置く。頁そのものは毎回描く（ビルド時には取りに行かない）
export const revalidate = 0;

const PAGE_TITLE = "多角的な分析（暦・方位・天気・市場・アノマリー）";
const PAGE_DESCRIPTION =
  "為替・国債利回り・CFTC建玉・名古屋の天気・暦とアノマリーを同じ時間軸で重ね、変化どうしの相関やイベント日の差を検証するダッシュボードです。";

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

interface BunsekiPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function BunsekiDashboardPage({
  searchParams,
}: BunsekiPageProps) {
  const now = new Date();
  const today = todayInJapan(now);
  const resolvedSearchParams = await searchParams;
  const { range, selected } = parseTimelineQuery(resolvedSearchParams);
  const window = rangeWindow(range, today);

  const [
    snapshot,
    weather,
    calendarSummary,
    jp10yHistRes,
    weatherHistRes,
    wtiHistRes,
  ] = await Promise.all([
    getMarketSnapshot().catch(() => emptyMarketSnapshot()),
    getNationalWeather().catch(() => null),
    Promise.resolve().then(() => buildTodayCalendarSummary(now)),
    fetchJp10yHistory().catch(() => FETCH_FAIL),
    fetchNagoyaDailyWeather(window.from, window.to, now).catch(
      () => FETCH_FAIL,
    ),
    fetchWtiHistory(now).catch(() => FETCH_FAIL),
  ]);

  // FRB は同時アクセスで空応答になることがあるため、H10/H15 の通常取得後に直列で履歴を取得
  const usdJpyHistRes = await fetchUsdJpyHistory(now).catch(() => FETCH_FAIL);
  const us10yHistRes = await fetchUs10yHistory(now).catch(() => FETCH_FAIL);

  const calendarEvents = buildCalendarEvents(window.from, window.to);

  const weatherDays = weatherHistRes.ok ? weatherHistRes.data.days : [];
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
            points: clipToWindow(
              cotRowsToPctPoints(cotData["097741"]),
              window.from,
              window.to,
            ),
          }
        : { ok: false, points: [] },
    cpanxw:
      cotOk && cotData
        ? {
            ok: true,
            points: clipToWindow(
              cpAnxWSeries(cotData, 270),
              window.from,
              window.to,
            ),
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
    "mansion-aichi": { ok: false, points: [] },
    "watcher-tokai": { ok: false, points: [] },
    "cpi-car": { ok: false, points: [] },
  };

  const seriesById = Object.fromEntries(
    TIMELINE_SERIES.map((def) => [
      def.id,
      {
        def,
        ok: pointsById[def.id].ok,
        points: pointsById[def.id].points,
      } satisfies TimelineSeriesData,
    ]),
  ) as unknown as Record<TimelineSeriesId, TimelineSeriesData>;

  const failedIds = new Set<TimelineSeriesId>(
    TIMELINE_SERIES.filter((def) => !seriesById[def.id].ok).map(
      (def) => def.id,
    ),
  );

  const corrInputs: CorrelationSeriesInput[] = TIMELINE_SERIES.map((def) => ({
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

  const failedTargets = new Set<ComparisonTargetId>();
  if (!seriesById.usdjpy.ok) failedTargets.add("usdjpy");
  if (!seriesById.us10y.ok) failedTargets.add("us10y");
  if (!seriesById.jp10y.ok) failedTargets.add("jp10y");

  const seasonal = usdJpyHistRes.ok
    ? monthlySeasonality(usdJpyHistRes.data)
    : null;
  const tom = usdJpyHistRes.ok ? turnOfMonthStats(usdJpyHistRes.data) : null;
  const historyFailed = !usdJpyHistRes.ok;

  const macroTiles = snapshot.tiles.filter((t) => MACRO_IDS.has(t.info.id));
  const cotTiles = snapshot.tiles.filter((t) => COT_IDS.has(t.info.id));

  return (
    <main className="wg-page min-h-screen px-4 py-8 sm:py-10">
      <div className="mx-auto max-w-[1700px] min-w-0 space-y-6">
        <header className="wg-card space-y-3 p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="wg-chip">暦・方位・天気・市場・アノマリー</span>
              <span className="wg-chip">市場データは最大24時間キャッシュ</span>
            </div>
            <Link
              href={METHODOLOGY_BASE}
              className="text-sm font-semibold text-accent hover:underline"
            >
              ものさしの作り方 →
            </Link>
          </div>

          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
            {PAGE_TITLE}
          </h1>

          <p className="text-sm leading-relaxed text-ink-muted">
            しるべより：暦と方位は占い上の目安、市場は投資助言ではありません。相関は因果を示しません。
          </p>
        </header>

        <nav
          aria-label="ダッシュボードの区分"
          className="flex flex-wrap items-center gap-2"
        >
          <a
            href="#timeline"
            className="wg-chip font-medium text-accent hover:underline"
          >
            同じ時間軸で重ねて見る
          </a>
          <a
            href="#correlation"
            className="wg-chip font-medium text-accent hover:underline"
          >
            変化どうしの相関
          </a>
          <a
            href="#events"
            className="wg-chip font-medium text-accent hover:underline"
          >
            イベントの日とそれ以外の日
          </a>
          <a
            href="#details"
            className="wg-chip font-medium text-accent hover:underline"
          >
            今日の値の詳細
          </a>
        </nav>

        <TodayStrip
          calendar={calendarSummary}
          weather={weather}
          snapshot={snapshot}
        />

        <section
          id="timeline"
          aria-labelledby="timeline-heading"
          className="wg-card space-y-5 p-5 sm:p-6"
        >
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <h2 id="timeline-heading" className="text-xl font-bold">
                同じ時間軸で重ねて見る
              </h2>
              <span className="wg-chip">投資助言ではありません</span>
            </div>
            <p className="text-xs leading-relaxed text-ink-muted">
              上段は選択系列を z
              スコアで重ねた推移、中段は元の単位の水準、最下段は暦・アノマリー・雨の日のレーンです。横軸（日付）をそろえて見比べられます。
            </p>
          </div>

          <TimelineControls range={range} selected={selected} />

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
        </section>

        <CorrelationMatrix
          range={range}
          from={window.from}
          to={window.to}
          matrix={corrMatrix}
          failedIds={failedIds}
        />

        <EventComparisonTables
          range={range}
          from={window.from}
          to={window.to}
          result={eventComparisons}
          failedTargets={failedTargets}
        />

        <details id="details" className="wg-card p-5 sm:p-6">
          <summary className="cursor-pointer text-base font-bold hover:text-accent">
            今日の値の詳細（暦・天気・市場・アノマリーのタイル）
          </summary>

          <div className="mt-6 space-y-8">
            <CalendarSection summary={calendarSummary} />

            <WeatherSection weather={weather} />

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
                  <span className="wg-chip">投資助言ではありません</span>
                </div>
                <p className="text-xs leading-relaxed text-ink-muted">
                  投資助言ではありません。合成した指標の数字ではなく、元になる市場データをそのまま並べます。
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

        <section
          aria-labelledby="omitted-heading"
          className="wg-card space-y-4 p-5 sm:p-6"
        >
          <h2 id="omitted-heading" className="text-xl font-bold">
            掲載していない指標
          </h2>
          <p className="text-sm leading-relaxed text-ink-muted">
            次の指標は、配信元の利用条件で無償の掲載が確認できない、または許諾が必要なため、数値を載せていません（確認日：
            {LICENSE_CHECKED_AT}
            ）。日経平均・S&amp;P500・VIX指数の値や、それを使った統計は載せていません。
          </p>
          <ul className="divide-y divide-theme-border/60 text-sm">
            {LICENSE_VERDICTS.filter((item) => item.verdict === "載せない").map(
              (item) => (
                <li
                  key={item.name}
                  className="space-y-1 py-3 first:pt-0 last:pb-0"
                >
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <span className="font-semibold">{item.name}</span>
                    {item.basis[0] && (
                      <a
                        href={item.basis[0].url}
                        rel="noopener"
                        className="text-xs font-medium text-accent hover:underline"
                      >
                        {item.basis[0].label}
                      </a>
                    )}
                  </div>
                  <p className="text-xs leading-relaxed text-ink-muted">
                    {item.condition}
                  </p>
                </li>
              ),
            )}
          </ul>
        </section>

        <section
          aria-labelledby="principles-heading"
          className="wg-card space-y-3 p-5 sm:p-6"
        >
          <h2 id="principles-heading" className="text-xl font-bold">
            見方の前提と限界
          </h2>
          <ul className="list-disc space-y-2 pl-5 text-sm leading-relaxed text-ink-muted">
            <li>
              暦・方位は占い上の目安で、市場・天気の実測値とは別の枠です。
            </li>
            <li>
              相関やイベント日の差は因果を示しません。多数の組を同時に検定しているため偶然の偏りが出やすく、将来を示すものではありません。
            </li>
            <li>
              投資助言ではありません。取得に失敗したときは数値を出さず「取得できませんでした」と表示します。
            </li>
          </ul>
          <div className="pt-2">
            <Link
              href={METHODOLOGY_BASE}
              className="text-sm font-semibold text-accent hover:underline"
            >
              詳しい定義と計算方法は「ものさしの作り方」へ →
            </Link>
          </div>
        </section>

        <footer className="border-t border-theme-border pt-4 text-xs text-ink-muted space-y-1.5">
          <p className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span className="font-semibold">出典一覧：</span>
            <a
              href="https://www.jma.go.jp/bosai/forecast/"
              rel="noopener"
              className="text-accent hover:underline"
            >
              気象庁（天気予報）
            </a>
            <a
              href={WEATHER_HISTORY_SOURCE.url}
              rel="noopener"
              className="text-accent hover:underline"
            >
              {WEATHER_HISTORY_SOURCE.name}（加工して作成）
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
          </p>
          <p>{WEATHER_HISTORY_SOURCE.licenseNote}</p>
        </footer>
      </div>
    </main>
  );
}
