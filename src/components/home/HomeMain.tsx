import { HOME_H2, HOME_H3 } from "@/components/home/headings";
import { TodayShirubeBanner } from "@/components/houi/TodayShirubeBanner";
import {
  TOKYO_ORIGIN,
  arbitrageHref,
  type Origin,
} from "@/lib/todayWeather/origin";
import { TodayOverview } from "@/components/home/TodayOverview";
import { OriginPicker } from "@/components/home/OriginPicker";
import { originChoiceGroups } from "@/lib/home/homeOrigin";
import { AgentEntry } from "@/components/home/AgentEntry";
import { PurposeLinks } from "@/components/home/PurposeLinks";
import { MonthlyDirectionsLink } from "@/components/houi/MonthlyDirectionsLink";
import { HonmeiStarLinks } from "@/components/houi/HonmeiStarLinks";
import { featuredMovingYear } from "@/lib/homePage";
import { ScrollReset } from "@/components/home/ScrollReset";
import { HomeDayRefresh } from "@/components/home/HomeDayRefresh";
import { todayInJapan } from "@/utils/japanDate";
import Link from "next/link";
import { Compass, ArrowRight } from "lucide-react";
import { AdBanner } from "@/components/ads/AdBanner";
import { QuickProfileBar } from "@/components/home/QuickProfileBar";
import { CompassDial } from "@/components/motion/CompassDial";
import {
  CORE_ROUTES,
  ROUTE_GROUPS,
  SITE_NAME,
  SITE_TAGLINE,
  SITE_DESCRIPTION,
} from "@/lib/siteStructure";

/**
 * ホームの中身。cookies も searchParams も読まない。
 * 起点は呼び出し側が渡す。渡さないときは東京（匿名の ISR）。
 *
 * 先読みするのは見出しの 2 つのボタン（物件の地図・今日の吉方位）だけ。
 * 残りのリンクまで先読みすると、下へ送る間に数十件の要求が重なり、ログイン中は
 * 1 件ごとに認証の確認が走って、画面の API と CPU を取り合う。
 */
export function HomeMain({
  origin = TOKYO_ORIGIN,
  registered = null,
  birthDate,
  digestBudgetMs,
}: {
  origin?: Origin;
  registered?: Origin | null;
  birthDate?: string;
  /** 指標の集計を待つ上限。リクエストごとに描く頁だけ短くする */
  digestBudgetMs?: number;
}) {
  // 中身より先に読む。描いている途中で 0 時をまたいだら、古い側に倒して
  // 画面で取り直させる
  const renderedOn = todayInJapan();
  const year = featuredMovingYear();
  return (
    // スマホの main には、しるべの通り道として右に 52px の余白がある。左右が
    // そろわず見出しも細く折れたので、ここで打ち消して横幅いっぱいに使う。
    // 代わりに、どの区画にも data-shirube-wander-away="mobile" を付け、見えて
    // いる間はしるべが退く（付けないと、右下のしるべが札の文字に重なる）。
    // 以前は下の区画にだけ余白を付け直していて、上下の札の右端が 52px ずれた。
    <div className="home-mobile-text min-h-screen bg-background text-ink relative flex flex-col items-center justify-start overflow-y-auto pb-5 lg:pt-5 px-4 md:px-8 gap-3 md:gap-4 font-sans max-sm:-mr-[var(--shirube-mobile-content-gutter)]">
      <ScrollReset />
      <HomeDayRefresh renderedOn={renderedOn} />
      {/* Background Soft Glow Auras */}
      <div className="fixed top-[-10vw] left-[-10vw] w-[40vw] h-[40vw] bg-theme-accent-soft rounded-full blur-[100px] pointer-events-none -z-10" />
      <div className="fixed bottom-[-10vw] right-[-10vw] w-[40vw] h-[40vw] bg-theme-gold-soft rounded-full blur-[100px] pointer-events-none -z-10" />

      {/* サイトが何をするところかを最初に言い切る。
          以前は「知性と感性をかさねるポータル」で、3つのサブドメイン
          （占い・株トレンド・ナレッジベース）へのランチャーになっていた。 */}
      {/* 各ブロックの幅の上限。以前は 1000px で、4K を縦置きした画面
          （幅 1800px 前後）では左右に 400px ずつ余っていた。中身の主役は
          下のダッシュボードなので、そこが収まる幅まで広げる。
          本文の行長は段落側の max-w-[70ch] が守る。 */}
      {/* 見出しの帯。最初の画面に「今日の要点」が収まるよう、1〜2 行に詰めた
          （以前は大きな横断幕で 1440px の画面の上半分を使っていた）。h1・説明文・
          リンクはそのまま。しるべの絵は右端の丸いアイコンにした（同じ絵・同じ行き先）。 */}
      <header
        data-shirube-wander-away="mobile"
        className="relative overflow-hidden w-full max-w-[1700px] bg-theme-surface backdrop-blur-xl border border-theme-border px-4 py-3 md:px-5 rounded-3xl shadow-sm dark:border-[#C9A45C]/35 dark:bg-[#0B1222]"
      >
        {/* 金の羅盤の線画（飾り）。h1 とは重ねず、右上の余白に小さく置く。 */}
        <CompassDial className="pointer-events-none absolute -right-6 -top-8 hidden h-24 w-24 opacity-30 md:block" />
        <div className="relative flex flex-wrap items-center gap-x-4 gap-y-1.5">
          {/* 768px 未満は、名前と起点／見出し／ボタンの 3 行に分ける。1 行に
              並べると、縮まないボタンに押されて見出しが 1 行 2 文字になった。 */}
          <div className="flex min-w-0 basis-full flex-wrap items-center gap-x-3 gap-y-1.5 md:flex-1 md:basis-0 md:gap-y-1">
            <span className="inline-flex items-center gap-1.5">
              <span className="rounded-xl bg-accent p-1.5 text-on-accent">
                <Compass className="h-4 w-4" width={16} height={16} />
              </span>
              <span className="text-xs font-bold tracking-widest text-ink-muted uppercase">
                {SITE_NAME}
              </span>
            </span>
            <h1 className="order-1 w-full text-balance md:order-none md:w-auto text-lg md:text-2xl font-bold tracking-tight text-ink font-serif leading-snug">
              引越しの吉方位と日取りを決める
            </h1>
            <OriginPicker
              id="origin-picker-header"
              groups={originChoiceGroups(registered)}
              value={origin.slug}
            />
          </div>
          <div className="flex shrink-0 items-center gap-3">
            <Link
              href={arbitrageHref(origin)}
              data-primary-cta
              className="inline-flex px-4 py-2 rounded-full border border-theme-gold bg-accent text-on-accent hover:brightness-110 font-bold text-sm items-center gap-2 transition-all shadow-sm active:scale-95 dark:bg-transparent dark:text-[#D8B76E]"
            >
              {CORE_ROUTES[0].label}
              <ArrowRight className="w-4 h-4" width={16} height={16} />
            </Link>
            <Link
              href="/houi/today"
              aria-label="しるべ：今日の吉方位と時間を見る"
              className="block shrink-0 rounded-full focus-visible:outline-2 focus-visible:outline-accent"
            >
              <TodayShirubeBanner round sizes="220px" />
            </Link>
          </div>
          <div className="basis-full">
            <p className="text-xs font-semibold text-ink">{SITE_TAGLINE}</p>
            <p className="text-xs text-ink-muted leading-snug max-w-[70ch] md:inline">
              {SITE_DESCRIPTION}
            </p>
          </div>
          <div className="flex basis-full flex-wrap items-baseline gap-x-3 gap-y-0.5">
            <h2 className={`w-full md:w-auto ${HOME_H2}`}>
              <Link
                href={`/houi/${year}`}
                prefetch={false}
                className="text-accent underline underline-offset-4 dark:text-[#D8B76E]"
              >
                {year}年の引越し吉方位
              </Link>
            </h2>
            <Link
              href="/houi#honmei-lookup"
              prefetch={false}
              className="text-xs font-semibold text-accent underline underline-offset-4 hover:text-accent dark:text-[#D8B76E]"
            >
              今年の引越しの方位を本命星別に見る
            </Link>
            <MonthlyDirectionsLink className="text-xs font-semibold text-accent underline underline-offset-4 hover:text-accent dark:text-[#D8B76E]" />
            <Link
              href="/houi/fengshui"
              prefetch={false}
              className="text-xs font-semibold text-accent underline underline-offset-4 hover:text-accent dark:text-[#D8B76E]"
            >
              八宅風水で本命卦と吉方位を見る
            </Link>
          </div>
        </div>
      </header>
      {/* 生年月日・現在地・生まれたところ。**このサイトの答えはこの 3 つで
          決まる**ので、見出しのすぐ下に置く。1〜3 行に収め、今日の要点を
          押し下げない（残りの欄は同じ場所で開く）。 */}
      <QuickProfileBar />
      <nav
        aria-label="ホームの近道"
        className="flex w-full max-w-[1700px] flex-wrap gap-1.5 md:hidden"
      >
        {(
          [
            ["#today-tiles", "今日の方位"],
            ["#today-weather", "天気"],
            ["#today-decisions", "経済指標"],
            ["/bunseki#life-calculators", "暮らしの試算"],
          ] as const
        ).map(([href, label]) => (
          <a
            key={href}
            href={href}
            className="inline-flex min-h-11 flex-auto items-center justify-center whitespace-nowrap rounded-xl border border-theme-gold/60 bg-theme-surface px-1.5 text-sm font-bold text-accent shadow-sm dark:bg-[#0B1222] dark:text-[#D8B76E]"
          >
            {label}
          </a>
        ))}
      </nav>
      {/* 「今日の要点」の札（暦・天気・温度計・為替・判断ライン）と、その下の
          天気と方位の詳細。札はスマホ幅では見出しより上に見せる（CSS の
          order。DOM の順は見出しが先のまま）。 */}
      <TodayOverview
        origin={origin}
        registered={registered}
        birth={birthDate}
        digestBudgetMs={digestBudgetMs}
      />

      <div
        data-shirube-wander-away="mobile"
        className="flex w-full flex-col items-center gap-4"
      >
        <AgentEntry />
        <PurposeLinks />
        <HonmeiStarLinks year={year} withNextYear headingClassName={HOME_H2} />

        {/* 中核ページへの導線。siteStructure の定義がそのまま並ぶので、
          ナビ・メタデータ・llms.txt と説明がずれない。

          10 枚をフラットに並べると、似た名前の道具（時期を分析する／
          日取りを選ぶ など）の区別が付かない。意思決定の 3 つの問い
          （どこへ・いつ・いくら）で群にして、見出しを立てる。群の定義は
          siteStructure（サイドバーと同じもの）。 */}
        <div className="w-full max-w-[1700px] space-y-5 sm:space-y-8">
          {ROUTE_GROUPS.map((g) => (
            <section key={g.key}>
              <h2 className={HOME_H2}>{g.label}</h2>
              <p className="text-xs text-ink-muted mt-1">{g.note}</p>
              {/* 幅を広げたぶん、2 列のままだと 1 枚が 800px を超えて説明文が
                2 行しかない札が間延びする。広い画面では列を増やして、札の
                縦横比を今までの見え方に近づける。 */}
              <div className="mt-3 grid gap-3 sm:gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
                {CORE_ROUTES.filter((r) => r.group === g.key).map((r) => (
                  <Link
                    key={r.href}
                    href={r.href}
                    prefetch={false}
                    className="group bg-theme-surface backdrop-blur-xl border border-theme-border dark:border-theme-border rounded-3xl p-4 sm:p-6 shadow-sm hover:shadow-lg hover:border-accent transition-all"
                  >
                    <h3 className={`flex items-center gap-2 ${HOME_H3}`}>
                      {r.label}
                      <ArrowRight className="w-4 h-4 text-accent opacity-0 group-hover:opacity-100 transition-opacity" />
                    </h3>
                    <p
                      className="line-clamp-2 text-xs text-ink-muted mt-1 sm:mt-2 leading-relaxed"
                      title={r.summary}
                    >
                      {r.summary}
                    </p>
                  </Link>
                ))}
              </div>
            </section>
          ))}
        </div>

        {/* 「いまの方位と時刻」（SolarTimeClock）はここに埋め込んであったが、
          /relocation/dashboard に頁として移した。CORE_ROUTES の札から辿る。
          下までスクロールした人に約 1.2MB の JS（lunar-javascript を含む）を
          必ず配っていたのと、利用者の「重いし使い勝手が良くない」の指摘による。 */}

        {/* Monetization Native Ad Banner Unit */}
        <div className="w-full max-w-[1700px]">
          <AdBanner />
        </div>
      </div>

      {/* 著作権表示と案内リンクは全頁共通の SiteFooter（layout）へ移した。 */}
    </div>
  );
}
