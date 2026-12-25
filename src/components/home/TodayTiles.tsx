/**
 * ホームの最初の画面に置く「今日の要点」。
 *
 * - PC は panel で方位と判断材料を独立した列に分ける。片方の高さがもう片方を
 *   引き伸ばさない
 * - スマホは「ミニ方位盤＋タップで切り替わる詳細カード」の後、天気・恋愛を
 *   挟んで 8 指標と「いつ動くか」が続く（並びは TodayOverview が決める）
 * - 暦（伝統的な見方）と、天気・経済（実測）は別の札に置く。足し合わせない
 * - 方位盤・暦・天気はすぐ出す（暦は手元の計算、天気は上の地図と同じ取得、
 *   家賃・空き家は同梱の統計）。温度計・為替・判断ラインだけ Suspense で
 *   後から流す。頁の最初の 1 バイトを待たせない
 * - 後から流す側は digestBudgetMs まで待ち、間に合わなければ /bunseki
 *   への案内に落ちる（取得は裏で続けてキャッシュを温める）
 * - /bunseki への入口は先読みしない（prefetch={false}）。重い頁なので
 * - 色は紺と金。緑・赤は吉凶の判定にだけ使う
 */
import { Suspense } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { DirectionGeoBoard } from "@/components/home/DirectionGeoBoard";
import { EconomicDecisionGrid } from "@/components/home/EconomicDecisionGrid";
import { MobileCompass } from "@/components/home/MobileCompass";
import {
  formatTemps,
  shortWeather,
  weatherEmoji,
} from "@/components/home/NationalWeather";
import { OriginPicker } from "@/components/home/OriginPicker";
import { STAR_NAMES } from "@/lib/kigakuContent";
import {
  compassCells,
  defaultCompassSelection,
  type DirectionPlace,
} from "@/lib/home/directionGeo";
import type { OriginChoiceGroup } from "@/lib/home/homeOrigin";
import {
  bunsekiHrefFor,
  getHomeDigestWithin,
  getHomeKoyomi,
  type HomeDigest,
  type HomeDigestLine,
} from "@/lib/home/todayDigest";
import type { TodayBoard } from "@/lib/todayDirections";
import { distanceFromOrigin } from "@/lib/todayWeather/cityDirections";
import type {
  NationalCityWeather,
  NationalWeather,
} from "@/lib/todayWeather/national";
import { arbitrageHref, type Origin } from "@/lib/todayWeather/origin";
import { DIRECTION_LABELS, type CompassDirection } from "@/utils/directionGeo";

/** 静的な頁（5 分おきの ISR）は作り直しを誰も待たないので長めに待つ。短いと
 * 「時間がかかっています」の札が焼かれ、次の作り直しまで全員に出る。 */
const DIGEST_BUDGET_MS = 10_000;

export const TODAY_TILES_HEADING_ID = "today-tiles-heading";

/** 右列の札。ダークは深い紺の面に金の細線 */
const CARD =
  "min-w-0 rounded-xl border border-theme-border bg-background px-3 py-2 dark:border-[#2a3a5c] dark:bg-[#13203C]";
const CARD_TITLE = "text-sm font-bold text-ink";
const GOLD_LINK =
  "font-semibold text-accent hover:underline dark:text-[#D8B76E]";

/** 起点の都市（地図の 10 都市のうち、起点の県、無ければいちばん近い都市）。 */
export function originCityWeather(
  data: NationalWeather | null,
  origin: Origin,
  prefCode: number,
): { city: NationalCityWeather; exact: boolean } | null {
  const cities = data?.cities ?? [];
  const exact = cities.find((c) => c.prefectureCode === prefCode);
  if (exact) return { city: exact, exact: true };
  const nearest = [...cities].sort(
    (a, b) =>
      distanceFromOrigin(a.prefectureCode, origin) -
      distanceFromOrigin(b.prefectureCode, origin),
  )[0];
  return nearest ? { city: nearest, exact: false } : null;
}

/** 「くもり時々雨」→「くもり」。狭いマスでは主な天気だけ。 */
function mainWeather(text: string): string {
  const short = shortWeather(text);
  return short.match(/^(晴れ|晴|くもり|曇り|雨|雪)/)?.[0] ?? short.slice(0, 3);
}

function LineRow({ line }: { line: HomeDigestLine }) {
  return (
    <li className="grid min-w-0 grid-cols-[3.75rem_minmax(0,1fr)_auto] items-baseline gap-x-2 border-t border-theme-border py-1 first:border-t-0 dark:border-[#2a3a5c]">
      <span className="whitespace-nowrap text-xs font-semibold text-ink-muted">
        {line.label}
      </span>
      <span className="min-w-0 text-xs leading-snug text-ink">
        {line.text}
        {line.next ? (
          <Link
            href={line.next.href}
            className={`ml-1.5 whitespace-nowrap ${GOLD_LINK}`}
          >
            {line.next.label} →
          </Link>
        ) : null}
      </span>
      <Link
        href={line.detailHref}
        prefetch={false}
        className={`whitespace-nowrap text-xs ${GOLD_LINK}`}
      >
        詳しく →
      </Link>
    </li>
  );
}

/** 暦の目安（伝統の見方）。取得を待たない。 */
function KoyomiCard({ prefCode }: { prefCode: number }) {
  const { koyomi, koyomiLines } = getHomeKoyomi(new Date(), prefCode);
  return (
    <div
      role="group"
      aria-labelledby="today-tiles-koyomi"
      className={`${CARD} border-l-2 border-l-theme-gold`}
    >
      <h4 id="today-tiles-koyomi" className={CARD_TITLE}>
        暦の目安
        <span className="ml-1 font-normal text-ink-muted">（伝統の見方）</span>
      </h4>
      {koyomi ? (
        <div className="mt-1 flex flex-wrap items-start gap-x-3 gap-y-1">
          <ul className="flex flex-wrap gap-1 text-xs">
            <li className="rounded-full bg-theme-gold-soft px-2 py-0.5 font-bold text-ink">
              {koyomi.rokuyo}
            </li>
            {koyomi.luckyLabels.map((label) => (
              <li
                key={label}
                className="rounded-full bg-theme-gold-soft px-2 py-0.5 font-semibold text-ink"
              >
                {label}
              </li>
            ))}
          </ul>
          {koyomi.upcoming.length > 0 ? (
            <ul className="min-w-0 flex-1 text-xs leading-snug text-ink">
              {koyomi.upcoming.map((u) => (
                <li key={u}>{u}</li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : (
        <p className="text-xs text-ink-muted">暦を計算できませんでした</p>
      )}
      {koyomiLines.length > 0 ? (
        <ul className="mt-1">
          {koyomiLines.map((line) => (
            <LineRow key={line.id} line={line} />
          ))}
        </ul>
      ) : null}
    </div>
  );
}

function ThermoBar({ percentile }: { percentile: number }) {
  const at = Math.max(0, Math.min(100, percentile));
  return (
    <div
      aria-hidden="true"
      className="relative h-2 w-full rounded-full bg-gradient-to-r from-[#1e3a6e] via-slate-300 to-[#C9A45C] dark:via-[#2a3a5c]"
    >
      <span
        className="absolute top-1/2 block h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-[#C9A45C] shadow dark:border-[#0B1222]"
        style={{ left: `${at}%`, width: 14, height: 14 }}
      />
    </div>
  );
}

/** 経済と暮らし（実測）と、次に決める時期。後から流れてくる。 */
export function WhenEconomyView({
  digest,
  bunsekiHref,
}: {
  digest: HomeDigest;
  bunsekiHref: string;
}) {
  return (
    <>
      <div
        role="group"
        aria-labelledby="today-tiles-life"
        data-shirube-avoid
        className={`${CARD} border-l-2 border-l-accent`}
      >
        <h4 id="today-tiles-life" className={CARD_TITLE}>
          経済と暮らし
          <span className="ml-1 font-normal text-ink-muted">（実測）</span>
        </h4>
        <p
          data-shirube-avoid
          className="mt-0.5 text-xs leading-snug text-ink-muted"
        >
          過去の中での位置の目安で、将来の値動きを示すものではありません。ドル円は
          FRB H.10（週1回・月曜更新）のため、日付が数日前になります。
        </p>
        <div className="mt-1 min-w-0 space-y-1">
          {digest.thermometer ? (
            <>
              <ThermoBar percentile={digest.thermometer.percentile} />
              <p className="text-xs text-ink">
                全体の温度計：
                <span className="font-bold">{digest.thermometer.word}</span>
                （分位{Math.round(digest.thermometer.percentile)}%・
                {digest.thermometer.month}時点）
              </p>
            </>
          ) : (
            <p className="text-xs text-ink-muted">
              温度計：例が少ない・取得なし
            </p>
          )}
        </div>
        <EconomicDecisionGrid indicators={digest.indicators} />
      </div>
      {/* 右下のしるべはこの札（行ごとの「詳しく」）の上に立たない */}
      <div className={CARD} data-shirube-avoid>
        <div className="flex items-baseline justify-between gap-2">
          <h4 className={CARD_TITLE}>次に決める時期</h4>
          <Link
            href={bunsekiHref}
            prefetch={false}
            className={`whitespace-nowrap text-xs ${GOLD_LINK}`}
          >
            多角的な分析へ →
          </Link>
        </div>
        {digest.lifeLines.length > 0 ? (
          <ul className="mt-0.5">
            {digest.lifeLines.map((line) => (
              <LineRow key={line.id} line={line} />
            ))}
          </ul>
        ) : null}
        {digest.failed.length > 0 ? (
          <p className="mt-0.5 text-xs text-ink-muted">
            {digest.failed.join("・")}
            ：取得できませんでした（推測で埋めていません）
          </p>
        ) : null}
      </div>
    </>
  );
}

function Pending({ message }: { message: string }) {
  return (
    // 後から流れてくる札と同じ場所・同じくらいの高さに、しるべが避ける印を
    // 最初から置く（流れてきた直後に、しるべが注記の上に立っていることがあった）
    <div className={`${CARD} min-h-[14rem]`} role="status" data-shirube-avoid>
      <p className="text-xs text-ink-muted">{message}</p>
    </div>
  );
}

async function WhenEconomyLoader({
  prefCode,
  bunsekiHref,
  budgetMs,
}: {
  budgetMs: number;
  prefCode: number;
  bunsekiHref: string;
}) {
  const digest = await getHomeDigestWithin(prefCode, budgetMs);
  if (!digest) {
    return (
      <Pending message="温度計・為替・判断ラインの集計に時間がかかっています。しばらくして開き直すか、多角的な分析の頁で見てください。" />
    );
  }
  return <WhenEconomyView digest={digest} bunsekiHref={bunsekiHref} />;
}

/** スマホの帯の経済の 1 行（温度計・ドル円・日本10年債）。 */
export function MobileEconomyLine({ digest }: { digest: HomeDigest }) {
  const parts = [
    digest.thermometer ? `温度計：${digest.thermometer.word}` : null,
    ...digest.markets
      .filter((m) => m.id !== "us10y")
      .map((m) => `${m.label} ${m.valueText}`),
  ].filter(Boolean);
  return (
    <span className="min-w-0 text-xs text-ink">
      {parts.length ? parts.join("｜") : "取得できませんでした"}
    </span>
  );
}

export function TodayTiles({
  data,
  board,
  origin,
  prefCode,
  date,
  places,
  personal,
  originGroups,
  panel = "both",
  digestBudgetMs = DIGEST_BUDGET_MS,
}: {
  digestBudgetMs?: number;
  data: NationalWeather | null;
  board: TodayBoard;
  origin: Origin;
  prefCode: number;
  date: string;
  places: readonly DirectionPlace[];
  personal: { star: number; name: string; lucky: CompassDirection[] } | null;
  originGroups: readonly OriginChoiceGroup[];
  /** PC の独立した左右列に分ける。both は既存利用向け。 */
  panel?: "direction" | "decision" | "both";
}) {
  const showDirection = panel !== "decision";
  const showDecision = panel !== "direction";
  const bunsekiHref = bunsekiHrefFor(prefCode);
  const picked = originCityWeather(data, origin, prefCode);
  const stars = Object.fromEntries(
    Object.keys(DIRECTION_LABELS).map((d) => [
      d,
      STAR_NAMES[board.board[d as CompassDirection]].slice(0, 2),
    ]),
  ) as Record<CompassDirection, string>;
  const cells = compassCells({
    places,
    labels: DIRECTION_LABELS,
    stars,
    common: board.common,
    lucky: personal?.lucky ?? [],
    fallbackHref: arbitrageHref(origin),
  });
  const centerWeather = picked
    ? {
        text: picked.city.today.weather,
        short: shortWeather(picked.city.today.weather),
        temps: formatTemps(
          picked.city.today,
          picked.city.tomorrow,
          "range",
          picked.city.pop,
        ),
        nearestCity: picked.exact ? null : picked.city.city,
      }
    : null;
  const centerName =
    origin.slug === "registered" && origin.name.length > 6
      ? "登録地"
      : origin.name;

  return (
    <section
      id={showDirection ? "today-tiles" : "today-decisions"}
      aria-labelledby={
        showDirection ? TODAY_TILES_HEADING_ID : "today-decisions-heading"
      }
      data-shirube-wander-away
      data-home-panel={showDirection ? "direction" : "decision"}
      className="scroll-mt-20 w-full min-w-0 space-y-2 rounded-3xl border border-theme-border bg-theme-surface p-3 shadow-sm md:p-4 dark:border-[#C9A45C]/35 dark:bg-[#0B1222]"
    >
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
        <div className="flex min-w-0 flex-wrap items-baseline gap-x-1.5 md:gap-x-2">
          <h2
            id={
              showDirection ? TODAY_TILES_HEADING_ID : "today-decisions-heading"
            }
            className="font-serif text-base font-bold text-ink md:text-xl"
          >
            <span data-shirube-avoid>
              {showDirection ? "今日の吉方位" : "8指標と次に決める時期"}
            </span>
          </h2>
          <time dateTime={date} className="text-xs text-ink-muted">
            <span className="md:hidden">
              {Number(date.slice(5, 7))}/{Number(date.slice(8, 10))}
            </span>
            <span className="hidden md:inline">{date}</span>
          </time>
          {showDirection ? (
            <>
              <OriginPicker
                id="origin-picker-tiles"
                groups={originGroups}
                value={origin.slug}
                prefix=""
                suffix="起点"
                asForm={false}
                className="md:hidden"
              />
              <span className="hidden text-xs text-ink-muted md:inline">
                ・方位は{origin.name}から
              </span>
            </>
          ) : null}
        </div>
        {showDecision ? (
          <Link
            href={bunsekiHref}
            prefetch={false}
            className={`inline-flex shrink-0 items-center gap-1 text-xs ${GOLD_LINK}`}
          >
            多角的な分析へ
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        ) : null}
      </div>

      <div
        className={`grid min-w-0 gap-3 ${showDirection && showDecision ? "md:grid-cols-[minmax(0,58fr)_minmax(0,42fr)]" : "grid-cols-1"}`}
      >
        {showDirection ? (
          <div className="hidden min-w-0 md:block">
            <DirectionGeoBoard
              board={board}
              cells={cells}
              places={places}
              origin={origin}
              centerWeather={centerWeather}
              personal={personal}
            />
          </div>
        ) : null}

        {showDirection ? (
          <div className="min-w-0 space-y-2 md:hidden">
            <MobileCompass
              // 起点が変わったら選択中の方位も初めからにする
              key={origin.slug}
              cells={cells}
              initial={defaultCompassSelection(cells)}
              center={{
                name: centerName,
                star: STAR_NAMES[board.center].slice(0, 2),
                weather: picked ? mainWeather(picked.city.today.weather) : null,
                emoji: picked ? weatherEmoji(picked.city.today.weather) : "",
                temp: picked
                  ? formatTemps(picked.city.today, picked.city.tomorrow)
                  : null,
                nearestCity: picked && !picked.exact ? picked.city.city : null,
              }}
            />
          </div>
        ) : null}

        {showDecision ? (
          <div
            id="today-when"
            role="group"
            aria-labelledby="today-when-heading"
            data-shirube-avoid
            className="relative min-w-0 space-y-2 md:rounded-2xl md:border md:border-theme-border md:p-3 md:dark:border-[#C9A45C]/35"
          >
            {/* 絵の剣先は当たり判定より横へ出るため、PCでは札の左にも安全域を置く。 */}
            <span
              aria-hidden="true"
              data-shirube-avoid
              className="pointer-events-none absolute inset-y-0 -left-24 hidden w-24 lg:block"
            />
            <h3
              id="today-when-heading"
              className="font-serif text-base font-bold text-ink lg:text-lg"
            >
              いつ動くか
            </h3>
            <KoyomiCard prefCode={prefCode} />
            <Suspense
              fallback={
                <Pending message="温度計・為替・判断ラインを読み込んでいます…" />
              }
            >
              <WhenEconomyLoader
                prefCode={prefCode}
                bunsekiHref={bunsekiHref}
                budgetMs={digestBudgetMs}
              />
            </Suspense>
          </div>
        ) : null}
      </div>
    </section>
  );
}
