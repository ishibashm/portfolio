import type { Metadata } from "next";
import Link from "next/link";
import { AnomalySection } from "@/components/bunseki/AnomalySection";
import { CalendarSection } from "@/components/bunseki/CalendarSection";
import { CpAnxWBreakdown } from "@/components/bunseki/CpAnxWBreakdown";
import { MarketTile } from "@/components/bunseki/MarketTile";
import { WeatherSection } from "@/components/bunseki/WeatherSection";
import {
  fetchUsdJpyHistory,
  getMarketSnapshot,
  OMITTED_SERIES,
  SERIES,
  type MarketSnapshot,
} from "@/lib/bunseki/marketSources";
import { METHODOLOGY_BASE } from "@/lib/bunseki/methodologyConfig";
import {
  monthlySeasonality,
  turnOfMonthStats,
} from "@/lib/bunseki/seasonalStats";
import { buildTodayCalendarSummary } from "@/lib/bunseki/todayCalendar";
import { NOINDEX_ROBOTS } from "@/lib/siteStructure";
import { pageOpenGraph } from "@/lib/siteUrl";
import { getNationalWeather } from "@/lib/todayWeather/national";
import { todayInJapan } from "@/utils/japanDate";

// 取得結果は marketSources のメモリに最大24時間置く。頁そのものは毎回描く（ビルド時には取りに行かない）
export const revalidate = 0;

const PAGE_TITLE = "多角的な分析（暦・方位・天気・市場・アノマリー）";
const PAGE_DESCRIPTION =
  "今日の暦と方位、気象庁の天気予報、為替・国債利回り・CFTC建玉などの市場実測、季節のアノマリーを区分を分けて1つのダッシュボードに並べます。";

export const metadata: Metadata = {
  title: PAGE_TITLE,
  description: PAGE_DESCRIPTION,
  alternates: { canonical: "/bunseki" },
  robots: NOINDEX_ROBOTS,
  openGraph: pageOpenGraph("/bunseki", PAGE_TITLE, PAGE_DESCRIPTION),
};

const MACRO_IDS = new Set(["usdjpy", "jp10y", "us10y"]);
const COT_IDS = new Set(["cot-vix", "cot-es", "cot-jpy"]);

function emptyMarketSnapshot(): MarketSnapshot {
  const failed = { ok: false as const, reason: "取得できませんでした" };
  return {
    tiles: SERIES.map((info) => ({ info, result: failed })),
    cot: failed,
  };
}

export default async function BunsekiDashboardPage() {
  const now = new Date();
  const today = todayInJapan(now);

  const [snapshot, weather, calendarSummary] = await Promise.all([
    getMarketSnapshot().catch(() => emptyMarketSnapshot()),
    getNationalWeather().catch(() => null),
    Promise.resolve().then(() => buildTodayCalendarSummary(now)),
  ]);

  const historyRes = await fetchUsdJpyHistory(now).catch(() => ({
    ok: false as const,
    reason: "取得できませんでした",
  }));

  const seasonal = historyRes.ok ? monthlySeasonality(historyRes.data) : null;
  const tom = historyRes.ok ? turnOfMonthStats(historyRes.data) : null;
  const historyFailed = !historyRes.ok;

  const macroTiles = snapshot.tiles.filter((t) => MACRO_IDS.has(t.info.id));
  const cotTiles = snapshot.tiles.filter((t) => COT_IDS.has(t.info.id));

  return (
    <main className="wg-page min-h-screen px-4 py-10">
      <div className="mx-auto max-w-[1700px] min-w-0 space-y-8">
        <header className="wg-card space-y-4 p-6">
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
            しるべより：暦と方位は占い上の目安、市場とアノマリーは投資助言ではありません。区分を分けて並べます。
          </p>

          <div className="space-y-1.5 rounded-xl border border-accent/40 bg-theme-accent-soft p-4 text-sm leading-relaxed">
            <p className="font-semibold">投資助言ではありません。</p>
            <p className="text-xs text-ink-muted">
              色は上げ下げの区別だけで、良し悪しを表しません。
            </p>
          </div>
        </header>

        <nav
          aria-label="ダッシュボードの区分"
          className="flex flex-wrap items-center gap-2"
        >
          <a
            href="#calendar"
            className="wg-chip font-medium text-accent hover:underline"
          >
            今日の暦と方位
          </a>
          <a
            href="#weather"
            className="wg-chip font-medium text-accent hover:underline"
          >
            天気
          </a>
          <a
            href="#market"
            className="wg-chip font-medium text-accent hover:underline"
          >
            市場
          </a>
          <a
            href="#anomaly"
            className="wg-chip font-medium text-accent hover:underline"
          >
            アノマリー
          </a>
        </nav>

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
              投資助言ではありません。合成した指標の数字ではなく、元になる市場データをそのまま並べます。引越し・住まい・不安に関わるものだけを選びました。
            </p>
          </div>

          <div className="space-y-4">
            <h3 className="text-lg font-bold">元の市場データ（為替・金利）</h3>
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

            <div className="wg-card flex flex-col justify-between gap-3 p-5 sm:flex-row sm:items-center">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="wg-chip font-mono">CP-ANX-M</span>
                  <span className="wg-chip">月次</span>
                </div>
                <p className="text-sm text-ink-muted">
                  CP-ANX-M（月次）は元データ（内閣府の月次統計3系列）の取り込みが未完了のため、まだ値を出していません。
                </p>
              </div>
              <Link
                href={`${METHODOLOGY_BASE}/cp-anx-m`}
                className="shrink-0 text-sm font-semibold text-accent hover:underline"
              >
                定義を見る（v1.0）→
              </Link>
            </div>
          </div>
        </section>

        <AnomalySection
          today={today}
          seasonal={seasonal}
          tom={tom}
          historyFailed={historyFailed}
        />

        <section
          aria-labelledby="omitted-heading"
          className="wg-card space-y-4 p-6"
        >
          <h2 id="omitted-heading" className="text-xl font-bold">
            掲載していない指標
          </h2>
          <p className="text-sm leading-relaxed text-ink-muted">
            次の指標は、配信元の利用条件で無償の掲載が確認できない、または許諾が必要なため、数値を載せていません。日経平均・S&amp;P500・VIX指数の値や、それを使った統計は載せていません。
          </p>
          <ul className="divide-y divide-theme-border/60 text-sm">
            {OMITTED_SERIES.map((item) => (
              <li
                key={item.name}
                className="space-y-1 py-3 first:pt-0 last:pb-0"
              >
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="font-semibold">{item.name}</span>
                  <a
                    href={item.url}
                    rel="noopener"
                    className="text-xs font-medium text-accent hover:underline"
                  >
                    {item.urlLabel}
                  </a>
                </div>
                <p className="text-xs leading-relaxed text-ink-muted">
                  {item.reason}
                </p>
              </li>
            ))}
          </ul>
        </section>

        <section
          aria-labelledby="principles-heading"
          className="wg-card space-y-3 p-6"
        >
          <h2 id="principles-heading" className="text-xl font-bold">
            見方の前提と限界
          </h2>
          <ul className="list-disc space-y-2 pl-5 text-sm leading-relaxed text-ink-muted">
            <li>
              暦・方位は占い上の目安で、市場・天気の実測値とは別の枠です。
            </li>
            <li>
              アノマリーは経験則で、将来を示すものではない。統計は掲載できるデータ（FRBのドル円など）から自分で計算したものだけです。
            </li>
            <li>
              頻度を混ぜない（日次・週次は別の枠）:
              更新頻度の異なるデータを1つの枠に混ぜず、日次・週次を分けて表示します。
            </li>
            <li>
              相関は因果ではない:
              ある動きと別の動きが重なって見えても、原因と結果を示すものではありません。
            </li>
            <li>
              投資助言ではない:
              将来の相場や売買の判断材料を提供するものではなく、個別銘柄や金融商品の売買を勧めるものではありません。
            </li>
            <li>
              取得に失敗したときは数値を出さず「取得できませんでした」と表示します。
            </li>
            <li>
              各タイルの基準日が実際のデータの日付で、公表元の更新頻度により数日前になることがあります。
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

        <section aria-labelledby="upcoming-heading" className="space-y-4">
          <h2 id="upcoming-heading" className="text-lg font-bold">
            準備中
          </h2>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="wg-card space-y-2 p-5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="wg-chip">日次</span>
                <span className="wg-chip">準備中</span>
              </div>
              <h3 className="text-base font-bold">一宮・名勝 関心指数</h3>
              <p className="text-xs text-ink-muted">
                公開データの取り込みと定義ページの準備中です。
              </p>
            </div>

            <div className="wg-card space-y-2 p-5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="wg-chip">月次集計</span>
                <span className="wg-chip">準備中</span>
              </div>
              <h3 className="text-base font-bold">暦区分 関心差</h3>
              <p className="text-xs text-ink-muted">
                公開データの取り込みと定義ページの準備中です。
              </p>
            </div>
          </div>
        </section>

        <footer className="border-t border-theme-border pt-4 text-xs text-ink-muted">
          <p className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span className="font-semibold">出典一覧：</span>
            <a
              href="https://www.jma.go.jp/bosai/forecast/"
              rel="noopener"
              className="text-accent hover:underline"
            >
              気象庁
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
        </footer>
      </div>
    </main>
  );
}
