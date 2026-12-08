import type { Metadata } from "next";
import Link from "next/link";
import { BaseRateExplainerCard } from "@/components/houi/BaseRateExplainerCard";
import { SatisficingFunnel } from "@/components/houi/SatisficingFunnel";
import { AREAS } from "@/lib/areaContent";
import { buildBase } from "@/lib/mcpDirections";
import { resolveRelocationOrigin } from "@/lib/relocationCalendarOrigin";
import { INDEXED_ROBOTS, NOINDEX_ROBOTS } from "@/lib/siteStructure";
import { pageOpenGraph } from "@/lib/siteUrl";
import { ALL_DIRECTIONS, DIRECTION_LABELS } from "@/utils/auspiciousDays";
import type { WeekdayFilter } from "@/utils/auspiciousDayFilter";
import { scanBaseRate } from "@/utils/baseRateBreakdown";
import type { EightDirection } from "@/utils/ephemerisEngine";
import { todayInJapan } from "@/utils/japanDate";
import {
  pickCandidates,
  relaxHint,
  satisficingFunnel,
  type Aspiration,
  type RealConstraints,
} from "@/utils/satisficingFilter";

const PATH = "/houi/bad-direction-breakdown";
const FORM_ID = "bad-direction-breakdown-form";
const PLACE_LIST_ID = "bad-direction-breakdown-places";
/** 入力候補。コード順（＝おおむね北から）に並べる。 */
const PLACE_OPTIONS = [...AREAS].sort((a, b) => a.code.localeCompare(b.code));
const TITLE = "凶の内訳と、無理のない候補日";
const DESCRIPTION =
  "凶方位が多く見える理由を『誰にでも同じ盤の凶』と『生年月日との組み合わせ』に分けて数え、期限・曜日など現実の都合から先に候補日を絞ります。";

const MONTHS_TO_DAYS: Record<number, number> = {
  3: 92,
  6: 183,
  12: 366,
};

type Props = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export const dynamic = "force-dynamic";

export async function generateMetadata({
  searchParams,
}: Props): Promise<Metadata> {
  const query = await searchParams;
  return {
    title: TITLE,
    description: DESCRIPTION,
    alternates: { canonical: PATH },
    openGraph: pageOpenGraph(PATH, TITLE, DESCRIPTION),
    robots: Object.keys(query).length === 0 ? INDEXED_ROBOTS : NOINDEX_ROBOTS,
  };
}

function isValidYmd(value: string | undefined): value is string {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(`${value}T12:00:00+09:00`);
  return !Number.isNaN(d.getTime());
}

function parseMonths(raw: string | undefined): 3 | 6 | 12 {
  if (raw === "3") return 3;
  if (raw === "12") return 12;
  return 6;
}

function parseWeekday(raw: string | undefined): WeekdayFilter {
  if (raw === "weekend" || raw === "weekday") return raw;
  return "all";
}

function parseDirection(raw: string | undefined): EightDirection | "all" {
  if (raw && (ALL_DIRECTIONS as readonly string[]).includes(raw)) {
    return raw as EightDirection;
  }
  return "all";
}

function parseLevel(raw: string | undefined): Aspiration {
  if (raw === "B" || raw === "S") return raw;
  return "C";
}

export default async function BadDirectionBreakdownPage({
  searchParams,
}: Props) {
  const query = await searchParams;
  const read = (key: string) =>
    typeof query[key] === "string" ? (query[key] as string) : undefined;

  // Personal query values are used only for this response, never echoed into form,
  // metadata, JSON-LD, links, logs, or persistent storage. 市区町村は、どこで
  // 計算したかを確かめられるよう正式名だけを表示する（座標は出さない）。
  const birthDate = read("birthDate");
  const hasBirthDate = Boolean(birthDate);

  const rawFrom = read("from");
  const from = isValidYmd(rawFrom) ? rawFrom : todayInJapan();
  const months = parseMonths(read("months"));
  const nDays = MONTHS_TO_DAYS[months];

  const rawDeadline = read("deadline");
  const deadline = isValidYmd(rawDeadline) ? rawDeadline : undefined;
  const weekday = parseWeekday(read("weekday"));
  const direction = parseDirection(read("direction"));
  const level = parseLevel(read("level"));
  const luckyToo = read("lucky") === "1";
  const hideBlocked = read("hideBlocked") === "1";

  const origin = hasBirthDate
    ? resolveRelocationOrigin({
        code: read("code"),
        place: read("place"),
        lon: read("lon"),
      })
    : null;

  const built =
    hasBirthDate && origin?.kind === "ok"
      ? buildBase({
          birthDate,
          birthTime: read("birthTime") || undefined,
          lon: origin.lon,
        })
      : null;

  const constraints: RealConstraints = {
    deadline,
    weekday,
    direction,
    hideBlocked,
  };

  const computed =
    built?.ok === true
      ? (() => {
          const { days, breakdown } = scanBaseRate(built.base, from, nDays);
          const funnel = satisficingFunnel(days, constraints);
          const picks = pickCandidates(days, constraints, level, luckyToo);
          const hint = relaxHint(funnel, level, picks.total);
          return { breakdown, funnel, picks, hint };
        })()
      : null;

  const resolvedPlace = origin?.kind === "ok" ? origin.place?.name : undefined;

  return (
    <main className="wg-page min-h-screen px-4 py-10">
      <div className="mx-auto max-w-[1700px] space-y-8">
        <header>
          <nav aria-label="パンくず" className="text-sm">
            <Link href="/">ホーム</Link> /{" "}
            <Link href="/houi">方位と引越し</Link> / {TITLE}
          </nav>
          <h1 className="mt-3 text-2xl font-bold">{TITLE}</h1>
          <p className="mt-2 max-w-[70ch]">{DESCRIPTION}</p>
        </header>

        <form
          id={FORM_ID}
          method="get"
          action={PATH}
          className="wg-card flex flex-wrap gap-4 p-6"
        >
          <label>
            生年月日（必須）
            <input
              className="block max-w-full border p-2"
              name="birthDate"
              type="date"
              required
            />
          </label>
          <label>
            出生時刻（任意・JST）
            <input
              className="block max-w-full border p-2"
              name="birthTime"
              type="time"
            />
          </label>
          <label>
            今住んでいる市区町村
            <input
              className="block max-w-full border p-2"
              name="place"
              type="text"
              list={PLACE_LIST_ID}
              autoComplete="off"
              maxLength={80}
              placeholder="例：名古屋市中川区"
            />
          </label>
          <datalist id={PLACE_LIST_ID}>
            {PLACE_OPTIONS.map((a) => (
              <option
                key={a.code}
                value={a.full}
                data-lat={a.lat.toFixed(2)}
                data-lon={a.lon.toFixed(2)}
              />
            ))}
          </datalist>
          <label>
            開始日（省略時は今日JST）
            <input
              className="block max-w-full border p-2"
              name="from"
              type="date"
              defaultValue={isValidYmd(rawFrom) ? rawFrom : undefined}
            />
          </label>
          <label>
            走査する期間
            <select
              className="block max-w-full border p-2"
              name="months"
              defaultValue={String(months)}
            >
              <option value="3">3か月（92日）</option>
              <option value="6">6か月（183日）</option>
              <option value="12">12か月（366日）</option>
            </select>
          </label>

          <fieldset className="flex w-full min-w-0 flex-wrap gap-4 border p-4">
            <legend className="px-2 text-sm font-semibold">
              現実の都合（任意）
            </legend>
            <label>
              期限（この日まで）
              <input
                className="block max-w-full border p-2"
                name="deadline"
                type="date"
                defaultValue={deadline}
              />
            </label>
            <label>
              曜日
              <select
                className="block max-w-full border p-2"
                name="weekday"
                defaultValue={weekday}
              >
                <option value="all">すべて</option>
                <option value="weekend">土日だけ</option>
                <option value="weekday">平日だけ</option>
              </select>
            </label>
            <label>
              方位
              <select
                className="block max-w-full border p-2"
                name="direction"
                defaultValue={direction}
              >
                <option value="all">全方位から</option>
                {ALL_DIRECTIONS.map((dir) => (
                  <option key={dir} value={dir}>
                    {DIRECTION_LABELS[dir]}
                  </option>
                ))}
              </select>
            </label>
            <label>
              求める段階
              <select
                className="block max-w-full border p-2"
                name="level"
                defaultValue={level}
              >
                <option value="C">凶が入らない日（C以上・おすすめ）</option>
                <option value="B">吉が1盤以上（B以上）</option>
                <option value="S">三盤吉（S）だけ</option>
              </select>
            </label>
            <label className="flex items-center gap-2 self-end pb-2 text-sm">
              <input
                type="checkbox"
                name="lucky"
                value="1"
                defaultChecked={luckyToo}
              />
              縁起日も重ねる
            </label>
            <label className="flex items-center gap-2 self-end pb-2 text-sm">
              <input
                type="checkbox"
                name="hideBlocked"
                value="1"
                defaultChecked={hideBlocked}
              />
              天中殺で塞がる日は外す
            </label>
          </fieldset>

          <p className="w-full text-sm">
            市区町村名は「中川区」「なごや」のように一部や読みでも探せます。入力内容はURLに含まれるため、結果URLの共有にご注意ください。
          </p>

          <details className="w-full text-sm">
            <summary>経度で詳しく指定（任意）</summary>
            <label className="mt-2 block">
              出発地の経度（122〜154。市区町村名が空のときに使います）
              <input
                className="block max-w-full border p-2"
                name="lon"
                type="number"
                min="122"
                max="154"
                step="any"
              />
            </label>
            <p className="mt-1">
              経度の例：東京139.69 / 名古屋136.91 / 大阪135.50
            </p>
          </details>

          <button className="wg-btn-primary" type="submit">
            内訳と候補を出す
          </button>
        </form>

        {origin?.kind === "error" && <p role="alert">{origin.message}</p>}

        {origin?.kind === "ambiguous" && (
          <section className="wg-card p-6" aria-labelledby="place-candidates">
            <h2 id="place-candidates" className="text-xl font-bold">
              市区町村を選んでください
            </h2>
            <p role="alert">
              「{origin.query}
              」に当てはまる市区町村がいくつかあります。今住んでいるところを選ぶと、その場所で計算し直します。
            </p>
            <ul className="mt-3 flex flex-wrap gap-2">
              {origin.candidates.map((c) => (
                <li key={c.code}>
                  <button
                    type="submit"
                    form={FORM_ID}
                    name="code"
                    value={c.code}
                    className="rounded-full border px-3 py-1.5 text-sm font-semibold"
                  >
                    {c.name}
                  </button>
                </li>
              ))}
            </ul>
            <p className="mt-2 text-sm">
              生年月日の欄が空のときは、入れ直してから選んでください。
            </p>
          </section>
        )}

        {built && !built.ok && <p role="alert">{built.error}</p>}

        {computed ? (
          <>
            <p>
              出発地：{resolvedPlace ?? "指定経度"}で計算しました（{from}から
              {nDays}日）。
            </p>
            <BaseRateExplainerCard breakdown={computed.breakdown} />
            <SatisficingFunnel
              funnel={computed.funnel}
              level={level}
              luckyToo={luckyToo}
              candidates={computed.picks.candidates}
              total={computed.picks.total}
              hint={computed.hint}
              calendarHref="/calendar"
            />
            <section className="wg-card space-y-2 p-6">
              <h2 className="text-xl font-bold">この画面について</h2>
              <p className="max-w-[70ch] text-sm">
                既存の判定（段階
                S〜X）は変えず、凶（X）の内訳の数え方と、現実の都合から先に絞る並べ方だけを足しています。天中殺は既定の扱い（吉凶を弱めるだけで禁止しない）で計算しています。
              </p>
              <p className="max-w-[70ch] text-sm">
                九星気学の伝統的な計算による占い上の目安であり、効果は科学的に確かめられていません。生活上の条件と合わせて判断してください。
              </p>
              <p className="text-sm underline underline-offset-2">
                <Link href="/houi/relocation-calendar">引越し期間の一覧</Link>
                {" / "}
                <Link href="/calendar">日取りカレンダー</Link>
              </p>
            </section>
          </>
        ) : (
          <section className="wg-card space-y-2 p-6">
            <h2 className="text-xl font-bold">この画面でわかること</h2>
            <p className="max-w-[70ch] text-sm">
              生年月日と出発地を入れると、指定した期間に並ぶ凶方位（X）を「誰にでも同じ盤の凶」と「生年月日との組み合わせ」に分けて数えます。そのうえで、期限・曜日・方位など現実の都合から先に候補日を絞り、直近の候補から見比べられるようにします。
            </p>
            <p className="max-w-[70ch] text-sm">
              九星気学の伝統的な計算による占い上の目安です。出来事を予測・保証するものではありません。
            </p>
          </section>
        )}
      </div>
    </main>
  );
}
