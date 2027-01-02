import { HOME_H2 } from "@/components/home/headings";
import { OriginLinks } from "./OriginLinks";
import { TOKYO_ORIGIN, type Origin } from "@/lib/todayWeather/origin";
/**
 * ホーム上部の「今日の天気と方位」。全国の天気の地図に、全国共通の日盤と
 * 本命星別の今日の吉方位を重ねて 1 枚にする。
 *
 * サーバーで描くだけで、入力・位置情報・ブラウザの JavaScript を使わない。
 */
import { TodayLoveOutlook } from "./TodayLoveOutlook";
import { TodayHoursPanel } from "./TodayHoursPanel";
import { TodayTiles } from "./TodayTiles";
import { prefCodeForOrigin } from "@/lib/home/todayDigest";
import { directionPlaces } from "@/lib/home/directionGeo";
import { originChoiceGroups } from "@/lib/home/homeOrigin";
import { getHonmeiStar } from "@/utils/ephemerisEngine";
import { parseJapanDateTime } from "@/utils/japanDate";
import Link from "next/link";
import {
  NationalWeatherMap,
  NationalWeatherTable,
  formatTemps,
  noWeatherText,
  reportLabel,
  shortWeather,
  weatherEmoji,
  type CityDirections,
} from "@/components/home/NationalWeather";
import { buildLoveFortuneFromBoard } from "@/lib/loveFortune";
import { buildTodayBoard, type TodayBoard } from "@/lib/todayDirections";
import {
  directionFromOrigin,
  distanceFromOrigin,
} from "@/lib/todayWeather/cityDirections";
import {
  getNationalWeather,
  type NationalCityWeather,
  type NationalWeather,
} from "@/lib/todayWeather/national";
import { DIRECTION_LABELS, type CompassDirection } from "@/utils/directionGeo";

/** 都市ごとの起点から見た方位と、その方位が全員共通の凶かどうか。 */
export function cityDirectionsFor(
  data: NationalWeather | null,
  board: TodayBoard,
  origin: Origin = TOKYO_ORIGIN,
): CityDirections {
  const result: CityDirections = {};
  for (const city of data?.cities ?? []) {
    const direction = directionFromOrigin(city.prefectureCode, origin);
    if (!direction) {
      result[city.prefectureCode] = {
        label: city.prefectureCode === origin.code ? "起点" : "起点付近",
      };
      continue;
    }
    const common = board.common.find((item) => item.direction === direction);
    result[city.prefectureCode] = {
      label: DIRECTION_LABELS[direction],
      ...(common ? { unlucky: common.reason } : {}),
    };
  }
  return result;
}

/** 方位ごとの代表都市（起点から近い順）。 */
export function citiesByDirection(
  data: NationalWeather | null,
  origin: Origin = TOKYO_ORIGIN,
) {
  const groups = new Map<CompassDirection, NationalCityWeather[]>();
  for (const city of data?.cities ?? []) {
    const direction = directionFromOrigin(city.prefectureCode, origin);
    if (!direction) continue;
    groups.set(direction, [...(groups.get(direction) ?? []), city]);
  }
  for (const list of groups.values())
    list.sort(
      (a, b) =>
        distanceFromOrigin(a.prefectureCode, origin) -
        distanceFromOrigin(b.prefectureCode, origin),
    );
  return groups;
}

function luckyWeather(
  lucky: CompassDirection[],
  groups: ReturnType<typeof citiesByDirection>,
) {
  const parts = lucky.flatMap((direction) => {
    const cities = groups.get(direction);
    if (!cities?.length) return [];
    const [city] = cities;
    return [
      `${DIRECTION_LABELS[direction]} ${city.city}${weatherEmoji(city.today.weather) || shortWeather(city.today.weather)}${formatTemps(city.today, city.tomorrow, "compact")}${cities.length > 1 ? ` ほか${cities.length - 1}` : ""}`,
    ];
  });
  return parts;
}

export function TodayOverviewCard({
  data,
  board,
  origin = TOKYO_ORIGIN,
  registered,
}: {
  data: NationalWeather | null;
  board: TodayBoard;
  origin?: Origin;
  registered?: Origin | null;
}) {
  const directions = cityDirectionsFor(data, board, origin);
  const groups = citiesByDirection(data, origin);
  // 0 時から 5 時の発表までは、前の日の 17 時の発表にある今日の予報を出している
  const hasWeather = Boolean(data?.cities.length);
  const reported = hasWeather ? reportLabel(data!.reportDatetime) : "";
  const loveFortune = buildLoveFortuneFromBoard(board);
  const loveByStar = new Map(
    loveFortune.items.map((item) => [item.star, item]),
  );
  const redCities = (data?.cities ?? []).filter(
    (city) => directions[city.prefectureCode]?.unlucky,
  );
  return (
    <section
      id="today-weather"
      aria-labelledby="today-overview-heading"
      className="@container scroll-mt-20 w-full max-w-[1700px] space-y-3 rounded-3xl border border-slate-300 dark:border-theme-border bg-white/95 dark:bg-theme-surface p-4 text-slate-900 dark:text-ink shadow-lg shadow-slate-200/50 dark:shadow-black/20 md:p-5 min-[1400px]:space-y-2 min-[1400px]:p-4"
    >
      <div className="flex flex-wrap items-baseline gap-x-2">
        <h2 id="today-overview-heading" className={HOME_H2}>
          <span data-shirube-avoid>今日の天気と方位</span>
        </h2>
        <p className="text-xs text-slate-600 dark:text-ink-muted">
          <time dateTime={board.date}>{board.date}</time>
          （日本時間）・方位は{origin.name}から見たもの
          {reported ? `・天気は気象庁の${reported}の発表` : ""}
        </p>
      </div>
      <OriginLinks origin={origin} registered={registered} />
      {/* 全員に共通の避けたい方位。日盤そのもの（3×3）は上の「今日の要点」の
          札に移した。ここには理由つきの一覧と、地図で赤くした都市を残す。 */}
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
        <p className="font-semibold">全員に共通の避けたい方位</p>
        <ul className="flex flex-wrap gap-1">
          {board.common.map((item) => (
            <li
              key={item.direction}
              className="rounded-full bg-theme-accent-soft px-2 py-0.5 font-semibold text-accent"
            >
              {item.label}（{item.reason}）
            </li>
          ))}
        </ul>
        <p className="basis-full text-slate-700 dark:text-ink">
          {redCities.length
            ? `地図では${redCities.map((city) => city.city).join("・")}を赤くしています。`
            : "今日は地図の代表都市に当たりません。"}
        </p>
      </div>
      {/* 地図は大きく、開いてすぐ指標が見えなかった（利用者の指摘）。
          要点は上の札に出したので、地図本体はたたんでおく。中身は
          サーバーで描いたまま HTML に入る（開かなくても読める）。 */}
      {data && hasWeather ? (
        <details className="group rounded-2xl border border-theme-border">
          <summary className="cursor-pointer px-3 py-2 text-sm font-semibold text-accent hover:underline min-[1400px]:py-1.5">
            全国の天気の地図を開く（10都市・方位つき）
          </summary>
          <div className="space-y-2 px-2 pb-3">
            <NationalWeatherMap data={data} directions={directions} />
            <p className="text-xs text-slate-700 dark:text-ink">
              避けたい方位は全員に共通。太い青枠は残りの降水確率50%以上。
            </p>
          </div>
        </details>
      ) : (
        <p className="text-sm text-slate-700 dark:text-ink">
          {noWeatherText(data)}
        </p>
      )}
      {/* 長い表はたたむ。開かなくても中身は HTML に入り、summary は
          Tab と Enter・Space で開ける。 */}
      <details className="rounded-2xl border border-theme-border text-xs">
        <summary className="cursor-pointer px-3 py-2 text-sm font-semibold text-accent hover:underline min-[1400px]:py-1.5">
          本命星別の今日の吉方位と天気を開く（9星）
        </summary>
        {/* 狭い画面では吉方位の天気の列が札の枠を越えていた。表だけ横に送る。 */}
        <div className="overflow-x-auto px-2 pb-3">
          <table className="w-full text-left text-xs">
            <caption className="pb-1 text-left font-semibold">
              本命星別の今日の吉方位と、その先の天気
            </caption>
            <thead>
              <tr>
                {["本命星", "今日の吉", "吉方位の天気"].map((label) => (
                  <th
                    key={label}
                    scope="col"
                    className="whitespace-nowrap px-1.5 py-1"
                  >
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {board.stars.map((star) => {
                const weather = luckyWeather(star.lucky, groups);
                const love = loveByStar.get(star.star);
                return (
                  <tr
                    key={star.star}
                    className="border-t border-slate-200 dark:border-theme-border"
                  >
                    <th scope="row" className="whitespace-nowrap px-1.5 py-1">
                      {love ? (
                        <Link
                          href={love.href}
                          className="underline decoration-slate-300 dark:decoration-theme-border hover:text-accent"
                        >
                          {star.name}
                        </Link>
                      ) : (
                        star.name
                      )}
                    </th>
                    <td className="whitespace-nowrap px-1.5 py-1">
                      {star.lucky.length
                        ? star.lucky
                            .map((direction) => DIRECTION_LABELS[direction])
                            .join("・")
                        : "なし"}
                    </td>
                    <td className="px-1.5 py-1">
                      {weather.length ? (
                        weather.map((part) => (
                          <span key={part} className="block whitespace-nowrap">
                            {part}
                          </span>
                        ))
                      ) : (
                        <span className="text-slate-500 dark:text-ink-muted">
                          地図の都市なし
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </details>
      {data && hasWeather ? (
        <NationalWeatherTable data={data} directions={directions} />
      ) : null}
    </section>
  );
}

/**
 * 天気・地図・画像の出典と注記。2 列の下に横幅いっぱいで置く。
 * 左の札の中にあったころは細い列で縦に伸び、右列の下を空けていた。
 */
export function TodaySources() {
  return (
    <section
      aria-label="天気と画像の出典"
      className="w-full min-w-0 space-y-1 rounded-3xl border border-theme-border bg-theme-surface px-4 py-3 md:px-5"
    >
      <p className="text-xs text-slate-600 dark:text-ink-muted">
        今日の最低は5時・11時発表で予報に出ないため、当日0時以降の観測値（アメダス）を表示します。観測の取得時点までの最低で、欠測時は表示しません。
      </p>
      <p className="text-xs text-slate-600 dark:text-ink-muted">
        出典：
        <a
          className="underline"
          href="https://www.jma.go.jp/bosai/forecast/"
          target="_blank"
          rel="noopener noreferrer"
        >
          気象庁
        </a>
        （府県天気予報）・
        <a className="underline" href="https://www.jma.go.jp/bosai/amedas/">
          アメダス（実況）
        </a>
        を加工して作成。
        <a
          className="underline"
          href="https://www.jma.go.jp/jma/kishou/info/coment.html"
        >
          気象庁データの利用規約（政府標準利用規約を継承する公共データ利用規約）
        </a>
        。地図：
        <a
          className="underline"
          href="https://www.naturalearthdata.com/"
          target="_blank"
          rel="noopener noreferrer"
        >
          Natural Earth（パブリックドメイン）
        </a>
        。衛星画像は
        <a
          className="underline"
          href="https://maps.gsi.go.jp/development/ichiran.html#modis"
        >
          地理院タイル（世界衛星モザイク画像）
        </a>
        を加工して作成。
        <a
          className="underline"
          href="https://www.gsi.go.jp/kikakuchousei/kikakuchousei40182.html"
        >
          国土地理院コンテンツ利用規約
        </a>
        。方位の吉凶は伝統的な見方で、効果を保証しません。位置情報は使わず、入力も保存しません。
      </p>
      <p className="text-xs text-slate-600 dark:text-ink-muted" lang="en">
        Images on 世界衛星モザイク画像 obtained from site{" "}
        <a className="underline" href="https://lpdaac.usgs.gov/data_access">
          https://lpdaac.usgs.gov/data_access
        </a>{" "}
        maintained by the NASA Land Processes Distributed Active Archive Center
        (LP DAAC), USGS/Earth Resources Observation and Science (EROS) Center,
        Sioux Falls, South Dakota, (2015). Source of image data product: MODIS
        (NASA).
      </p>
    </section>
  );
}

/**
 * 「今日の要点」の札（最初の画面）と、その下の天気と方位の詳細。
 * 天気の取得は 1 回で、両方に同じものを渡す。
 */
/** 登録の生年月日から本命星（古典）。読めなければ null。 */
export function honmeiFromBirthDate(birthDate?: string): number | null {
  if (!birthDate) return null;
  const birth = parseJapanDateTime(birthDate);
  if (Number.isNaN(birth.getTime())) return null;
  try {
    return getHonmeiStar(birth).classical;
  } catch {
    return null;
  }
}

export async function TodayOverview({
  origin = TOKYO_ORIGIN,
  registered,
  birth,
  digestBudgetMs,
}: {
  origin?: Origin;
  registered?: Origin | null;
  digestBudgetMs?: number;
  /** 登録の生年月日（本命星の吉方位を盤に出す）。無ければ全員共通の判定だけ */
  birth?: string;
} = {}) {
  const data = await getNationalWeather();
  const board = buildTodayBoard();
  const loveFortune = buildLoveFortuneFromBoard(board);
  const honmei = honmeiFromBirthDate(birth);
  const mine =
    honmei === null ? undefined : board.stars.find((s) => s.star === honmei);
  const tileProps = {
    data,
    board,
    origin,
    prefCode: prefCodeForOrigin(origin),
    date: board.date,
    places: directionPlaces(origin, data),
    originGroups: originChoiceGroups(registered),
    digestBudgetMs,
    personal: mine
      ? { star: mine.star, name: mine.name, lucky: mine.lucky }
      : null,
  };
  return (
    <div
      data-home-dashboard
      data-shirube-wander-away="mobile"
      className="w-full max-w-[1700px] min-w-0 space-y-4"
    >
      {/* 左右の下端がそろうよう、恋愛の目安は左列の 3 枚目に置く。右列に
          置くと右が 1,900px ほど長くなり、左の下が空く（2026-12-14 実測。
          この置き方なら 1280px 以上で差は 100px ほど）。
          1280px 未満はサイドバーぶん狭く、2 列だと左が 304px になって
          中身が縦に伸びるので 1 列にする。
          見張りは scripts/check_home_layout.mjs。 */}
      <div className="grid min-w-0 items-start gap-4 xl:grid-cols-[minmax(0,58fr)_minmax(24rem,42fr)]">
        <div data-home-column="left" className="min-w-0 space-y-4">
          <TodayTiles {...tileProps} panel="direction" />
          <TodayOverviewCard
            data={data}
            board={board}
            origin={origin}
            registered={registered}
          />
          <TodayLoveOutlook
            items={loveFortune.items}
            date={loveFortune.date}
            center={loveFortune.center}
          />
        </div>
        <div data-home-column="right" className="min-w-0 space-y-4">
          <TodayTiles {...tileProps} panel="decision" />
          <TodayHoursPanel origin={origin} birthDate={birth} />
        </div>
      </div>
      <TodaySources />
    </div>
  );
}
