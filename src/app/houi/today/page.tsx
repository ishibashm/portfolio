import { HomeDayRefresh } from "@/components/home/HomeDayRefresh";
import { CurrentDirections } from "@/components/houi/CurrentDirections";
import { MonthlyDirectionsLink } from "@/components/houi/MonthlyDirectionsLink";
import { LineFriendLink } from "@/components/LineFriendLink";
import { AiExportBox } from "@/components/AiExportBox";
import type { Metadata } from "next";
import Link from "next/link";
import { Fragment } from "react";
import { buildTodayAiExport } from "@/lib/aiExportPages";
import {
  buildCurrentDirections,
  buildTodayBoard,
  buildTodayDirections,
} from "@/lib/todayDirections";
import {
  HOUI_BREADCRUMB_LABEL,
  STAR_NAMES,
  getMonthlySummary,
} from "@/lib/kigakuContent";
import { isBoardStillValid } from "@/lib/houiYearStarMonths";
import { coreRouteLabel } from "@/lib/siteStructure";
import { pageOpenGraph, SITE_URL } from "@/lib/siteUrl";
import { BreadcrumbJsonLd } from "@/components/JsonLd";
import { TodayFortunePanel } from "@/components/houi/TodayFortunePanel";
import { parseBirthYearParam } from "@/lib/todayWeather/birthYear";
import { honmeiForBirthYear } from "@/lib/todayWeather/birthYear";
import { TodayCompass } from "@/components/houi/TodayCompass";
import { getPrefWeather } from "@/lib/todayWeather/prefForecast";
import { PREFECTURES } from "@/lib/todayWeather/prefectures";
import { buildTodayCalendarSummary } from "@/lib/bunseki/todayCalendar";
import {
  daylightWindow,
  parseCompassKoku,
  parseCompassStar,
} from "@/lib/todayCompass";
import { MUNICIPALITY_POINTS } from "@/lib/municipalityCoords";

// 生まれ年を searchParams から読むため、訪問ごとに描画される。
/*
  「今日の方位 時間別」「今日の吉方位 時間」で探す人の主ページ。
  検索語に合わせた言い方を題と説明文に置き、「真太陽時」は本文（刻の基準）へ回す。
  出発地と目的地で確かめる画面は /relocation/dashboard が受け持つ。
*/
const title = "今日の吉方位 時間別一覧｜十二支の時間帯と本命星別";
const description =
  "今日の吉方位と避けたい方位を、時間別（子〜亥の十二支の時間帯）と本命星別の一覧で確認できます。生まれ年を入れると自分の吉方位も表示。日本時間の日付で毎日切り替わります。吉凶は占い上の目安です。";
export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: "/houi/today" },
  openGraph: pageOpenGraph("/houi/today", title, description),
};
const list = (items: string[]) => items.join("・") || "なし";

type Props = {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
};

export default async function TodayPage({ searchParams }: Props) {
  const query = (await searchParams) ?? {};
  const birthYear = parseBirthYearParam(query.birthYear);
  const rawBirthYear = query.birthYear;
  const invalidBirthYear =
    birthYear === null &&
    typeof rawBirthYear === "string" &&
    rawBirthYear.trim() !== "";
  const data = buildTodayDirections();
  const rawPref = typeof query.pref === "string" ? Number(query.pref) : NaN;
  const prefCode =
    Number.isInteger(rawPref) && rawPref >= 1 && rawPref <= 47 ? rawPref : 13;
  const pref =
    PREFECTURES.find((item) => item.code === prefCode) ?? PREFECTURES[12];
  const coords = MUNICIPALITY_POINTS.find(
    (item) => item.pref === pref.name && item.city.startsWith(pref.city),
  ) ??
    MUNICIPALITY_POINTS.find((item) => item.pref === pref.name) ?? {
      lat: 35.6895,
      lon: 139.6917,
    };
  const [weather, calendar] = await Promise.all([
    getPrefWeather(pref.code).catch(() => null),
    Promise.resolve(buildTodayCalendarSummary()),
  ]);
  const generatedAt = new Date();
  const now = buildCurrentDirections(generatedAt);
  const year = Number(data.date.slice(0, 4));
  const [, monthNumber, dayNumber] = data.date.split("-").map(Number);
  const dateLabel = `${year}年${monthNumber}月${dayNumber}日`;
  // 立春までは前の年の年盤がまだ有効。
  const lastBoardValid = isBoardStillValid(year - 1, generatedAt);
  const commonBad = buildTodayBoard(generatedAt).common.map(
    (item) => `${item.label}（${item.reason}）`,
  );
  const markdown = buildTodayAiExport({
    date: data.date,
    tomorrow: data.tomorrow,
    stars: data.stars,
    generatedAt,
  });
  const shareUrl = `https://twitter.com/intent/tweet?url=${encodeURIComponent(`${SITE_URL}/houi/today`)}&text=${encodeURIComponent("今日の吉方位と時間別の方位｜本命星別の早見表")}`;
  return (
    <main className="wg-page px-4 py-10 text-ink">
      <HomeDayRefresh renderedOn={data.date} />
      <BreadcrumbJsonLd
        items={[
          { name: HOUI_BREADCRUMB_LABEL, path: "/houi" },
          { name: "今日の吉方位", path: "/houi/today" },
        ]}
      />
      <article className="mx-auto max-w-5xl space-y-6">
        <header className="space-y-3">
          <h1 className="font-serif text-3xl font-bold">
            今日の吉方位 時間別一覧
          </h1>
          <p className="text-sm text-ink-muted">
            <time dateTime={data.date}>{dateLabel}</time>
            （日本時間）の日盤。毎日0時に切り替わります。
          </p>
          <section
            aria-labelledby="today-answer-heading"
            data-testid="today-answer"
            className="wg-card space-y-3 p-4"
          >
            <h2 id="today-answer-heading" className="text-lg font-bold">
              今日の方位：本命星別の吉方位
            </h2>
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm sm:grid-cols-[auto_1fr_auto_1fr] lg:grid-cols-[auto_1fr_auto_1fr_auto_1fr]">
              {data.stars.map((star) => (
                <Fragment key={star.star}>
                  <dt className="font-bold">{star.name}</dt>
                  <dd className="text-theme-good">{list(star.today.lucky)}</dd>
                </Fragment>
              ))}
            </dl>
            <p className="text-sm">
              <b>全員が避けたい方位：</b>
              <span className="text-theme-bad">{list(commonBad)}</span>
            </p>
            <p className="text-sm">
              <a
                href="#hours-overview-heading"
                className="text-theme-link underline"
              >
                時間別の吉方位の表へ
              </a>
              <span className="mx-2">／</span>
              <Link href="/houi" className="text-theme-link underline">
                本命星が分からない方はこちら
              </Link>
            </p>
          </section>
          <CurrentDirections
            initial={{
              date: now.date,
              branch: now.branch,
              start: now.start,
              end: now.end,
              starName: now.starName,
              lucky: now.lucky,
              unlucky: now.unlucky,
            }}
          />
          <p className="text-sm leading-relaxed">
            今日の吉方位は、本命星ごとの日盤と、十二支の刻（約2時間）ごとの時盤で決まります。下の表で、十二支ごとの時間別の方位を、本命星を選ばずに一覧できます。明日の方位も掲載しています。これは占い上の目安で、効果を保証するものではありません。
          </p>
          <details className="wg-card p-3 text-sm">
            <summary className="cursor-pointer font-semibold">
              方位の判定と時間帯の基準
            </summary>
            <p className="mt-2 leading-relaxed">
              五黄殺・暗剣殺・日破は、本命星にかかわらず凶です。時盤が吉でも日盤の凶を優先します。時間帯は東京（東経139.6917度）の真太陽時で区切り、時刻は日本標準時で表示します。月命星と個人の天中殺は含みません。
            </p>
          </details>
          <p className="text-sm">
            出発地と目的地の組み合わせや、これからの吉方位取りの日程は
            <Link href="/houi/planner" className="text-theme-link underline">
              吉方位取りプランナー
            </Link>
            で確認できます。
          </p>
          <p className="text-sm">
            引越しで使う月盤は
            <MonthlyDirectionsLink className="text-theme-link underline" />
            に、年盤は
            {lastBoardValid && (
              <>
                <Link
                  href={`/houi/${year - 1}`}
                  className="text-theme-link underline"
                >
                  {year - 1}年の吉方位・凶方位（立春の前まで）
                </Link>
                と
              </>
            )}
            <Link href={`/houi/${year}`} className="text-theme-link underline">
              {year}年の吉方位・凶方位（本命星別）
            </Link>
            にまとめています。
          </p>
          <p className="text-sm leading-relaxed text-ink-muted">
            住まいの向きと本命卦から方位を見る場合は、九星気学とは別の
            <Link href="/houi/fengshui" className="text-theme-link underline">
              八宅風水の自動計算
            </Link>
            を使えます。
          </p>
        </header>
        <section
          aria-labelledby="hours-overview-heading"
          className="wg-card space-y-3 p-5"
        >
          <h2
            id="hours-overview-heading"
            className="scroll-mt-20 text-xl font-bold"
          >
            今日（{data.date}）の吉方位を時間別に見る
          </h2>
          <p className="text-sm leading-relaxed">
            十二支の時間帯ごとに、全員に避けたい方位と、本命星ごとの吉方位を並べました。本命星が分からない方は
            <Link href="/houi" className="text-theme-link underline">
              本命星の早見
            </Link>
            で確かめてください。日盤の凶は時盤の吉より優先するため、吉の欄には日盤で凶の方位を入れていません。
          </p>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1100px] border-collapse text-left text-xs">
              <caption className="sr-only">
                今日の時間帯別の方位（全員に避けたい方位と本命星別の吉方位）
              </caption>
              <thead>
                <tr className="border-b">
                  <th
                    scope="col"
                    className="sticky left-0 bg-theme-surface p-2"
                  >
                    刻・日本時間
                  </th>
                  <th scope="col" className="p-2">
                    時盤中宮
                  </th>
                  <th scope="col" className="min-w-[12rem] p-2">
                    全員に避けたい方位
                  </th>
                  {data.stars.map((star) => (
                    <th
                      key={star.star}
                      scope="col"
                      className="min-w-[7rem] whitespace-nowrap p-2"
                    >
                      {STAR_NAMES[star.star]}の吉
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.stars[0].hours.map((hour, index) => (
                  <tr
                    key={hour.branch}
                    className="border-b border-theme-border align-top"
                  >
                    <th
                      scope="row"
                      className="sticky left-0 whitespace-nowrap bg-theme-surface p-2"
                    >
                      {hour.branch}
                      <br />
                      {hour.time}
                    </th>
                    <td className="whitespace-nowrap p-2">{hour.center}</td>
                    <td className="p-2">{list(hour.common.unlucky)}</td>
                    {data.stars.map((star) => (
                      <td key={star.star} className="p-2">
                        {list(star.hours[index].lucky)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-xs leading-relaxed text-ink-muted">
            時間帯は東京（東経139.6917度）の真太陽時で区切り、時刻は日本標準時で表示します。子の刻は前日から始まります。吉・凶に挙げていない方位は平です。表は横にスクロールできます。
          </p>
        </section>
        <TodayCompass
          date={data.date}
          generatedAt={generatedAt.toISOString()}
          stars={data.stars.map((star) => ({
            star: star.star,
            name: star.name,
            hours: [...star.hours, ...star.lateHours].map((hour) => ({
              branch: hour.branch,
              time: hour.time,
              start: hour.start,
              end: hour.end,
              lucky: hour.lucky,
              unlucky: hour.unlucky,
              common: { unlucky: hour.common.unlucky },
            })),
          }))}
          initialStar={birthYear ? honmeiForBirthYear(birthYear).main : null}
          birthYear={birthYear}
          region={{ prefCode: pref.code, prefName: pref.name, city: pref.city }}
          prefectures={PREFECTURES.map(({ code, name }) => ({ code, name }))}
          weather={{
            text: weather?.today?.weather ?? null,
            pop: weather?.pop ?? null,
            updatedAt: weather?.reportDatetime ?? null,
          }}
          daylight={daylightWindow(data.date, coords.lat, coords.lon)}
          calendar={{
            rokuyo: calendar.rokuyo,
            kanshiDay: calendar.kanshiDay,
            labels: calendar.luckyLabels,
          }}
          selection={{
            star: parseCompassStar(query.star),
            koku: parseCompassKoku(query.koku),
            dir: typeof query.dir === "string" ? query.dir : null,
          }}
        />
        <TodayFortunePanel
          birthYear={birthYear}
          invalidBirthYear={invalidBirthYear}
          stars={data.stars}
        />
        <section aria-labelledby="stars-heading" className="space-y-3">
          <h2 id="stars-heading" className="text-xl font-bold">
            本命星別の日盤・時間帯
          </h2>
          <p className="text-sm">
            星の名前を押して開いてください。一般的な九星気学の本命星で見る早見表です。
          </p>
          {data.stars.map((star) => (
            <details key={star.star} name="honmei" className="wg-card p-4">
              <summary className="cursor-pointer font-bold">
                {star.name}
              </summary>
              <div className="mt-4 space-y-4 text-sm">
                <p>
                  <b>今日の吉：</b>
                  {list(star.today.lucky)}
                </p>
                <p>
                  <b>今日の凶：</b>
                  {list(star.today.unlucky)}
                </p>
                <p>
                  <b>平：</b>
                  {list(star.today.neutral)}
                </p>
                <h3 className="font-bold">十二支の時間帯と方位</h3>
                <p>
                  東京（東経139.6917度）の真太陽時で区切り、時刻は日本標準時で表示。子の刻は前日から始まります。時盤の吉でも、表示対象日の日盤が凶なら凶を優先します。
                </p>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[640px] text-left text-xs">
                    <caption className="sr-only">
                      {star.name}の時間帯別方位（東京基準）
                    </caption>
                    <thead>
                      <tr className="border-b">
                        <th scope="col" className="p-2">
                          刻・日本時間
                        </th>
                        <th scope="col" className="p-2">
                          時盤中宮
                        </th>
                        <th scope="col" className="p-2">
                          吉
                        </th>
                        <th scope="col" className="p-2">
                          凶
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {star.hours.map((hour) => (
                        <tr
                          key={hour.branch}
                          className="border-b border-theme-border align-top"
                        >
                          <th scope="row" className="p-2">
                            {hour.branch}
                            <br />
                            {hour.time}
                          </th>
                          <td className="p-2">{hour.center}</td>
                          <td className="p-2">{list(hour.lucky)}</td>
                          <td className="p-2">{list(hour.unlucky)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="text-xs text-ink-muted">
                  吉・凶に挙げていない方位は平です。時盤は真太陽時の簡易算出です。出発地から見た方位と街の確認は
                  <Link
                    href="/relocation/arbitrage"
                    className="text-theme-link underline"
                  >
                    {coreRouteLabel("/relocation/arbitrage")}
                  </Link>
                  で確認できます。
                </p>
                <h3 className="font-bold">{year}年の月ごとの吉方位・凶方位</h3>
                <p className="text-xs text-ink-muted">
                  月盤（節入り〜翌節入り前）の早見表です。五黄殺・暗剣殺は全員の凶に含みます。
                </p>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[480px] text-left text-xs">
                    <caption className="sr-only">
                      {star.name}の{year}年 月別の方位
                    </caption>
                    <thead>
                      <tr className="border-b">
                        <th scope="col" className="p-2">
                          月
                        </th>
                        <th scope="col" className="p-2">
                          吉
                        </th>
                        <th scope="col" className="p-2">
                          凶
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {getMonthlySummary(year, star.star).map((row) => (
                        <tr
                          key={row.month}
                          className="border-b border-theme-border align-top"
                        >
                          <th scope="row" className="p-2">
                            <Link
                              href={`/houi/${year}/${star.star}/${row.month}`}
                              className="text-theme-link underline"
                            >
                              {row.month}月
                            </Link>
                          </th>
                          <td className="p-2">{list(row.good)}</td>
                          <td className="p-2">{list(row.bad)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p>
                  <Link
                    prefetch={false}
                    href={`/houi/${year}/${star.star}`}
                    className="text-theme-link underline"
                  >
                    {year}年の{star.name}の吉方位と引越しに向く月
                  </Link>
                </p>
                <h3 className="font-bold">明日（{data.tomorrow}）の予告</h3>
                <p>
                  <b>吉：</b>
                  {list(star.tomorrow.lucky)}
                </p>
                <p>
                  <b>凶：</b>
                  {list(star.tomorrow.unlucky)}
                </p>
              </div>
            </details>
          ))}
        </section>
        <p className="text-sm text-ink-muted">
          引越しなど長期の移動は、年盤・月盤も合わせて
          <Link href="/houi/planner" className="text-theme-link underline">
            吉方位取りプランナー
          </Link>
          で確認できます。
        </p>
        <p className="text-sm">
          日盤と時間帯の表の関係、刻の境目が地域でずれる理由は
          <Link
            href="/blog/todays-lucky-direction-by-hour"
            className="text-theme-link underline"
          >
            今日の吉方位と時間帯はどう読むか
          </Link>
          にまとめています。
        </p>
        <AiExportBox markdown={markdown} />
        <nav
          aria-label="日取りと共有"
          className="wg-card flex flex-wrap gap-4 p-5 text-sm text-theme-link underline"
        >
          <Link href="/houi/planner">吉方位取りを計画する</Link>
          <Link href="/calendar">カレンダーで日取りを見る</Link>
          <a href={shareUrl} target="_blank" rel="noopener noreferrer">
            Xで共有する
          </a>
          <Link href="/mcp">AIから確認する（MCP設定）</Link>
        </nav>
        <p className="text-sm">
          <LineFriendLink />
        </p>
      </article>
    </main>
  );
}
