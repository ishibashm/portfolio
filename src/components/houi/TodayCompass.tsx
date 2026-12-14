import Link from "next/link";
import {
  COMPASS_DIRECTIONS,
  DIRECTION_BEARINGS,
  DIRECTION_LABELS,
  directionAngleRange,
  type CompassDirection,
} from "@/utils/directionGeo";
import { practicalConditions, type DaylightWindow } from "@/lib/todayCompass";

type Hour = {
  branch: string;
  time: string;
  start: string;
  end: string;
  lucky: string[];
  unlucky: string[];
  common: { unlucky: string[] };
};
type Star = { star: number; name: string; hours: Hour[] };

export interface TodayCompassProps {
  date: string;
  generatedAt: string;
  stars: Star[];
  initialStar: number | null;
  birthYear: number | null;
  region: { prefCode: number; prefName: string; city: string };
  prefectures: readonly { code: number; name: string }[];
  weather: {
    text: string | null;
    pop: number | null;
    updatedAt: string | null;
  };
  daylight: DaylightWindow;
  calendar: { rokuyo: string; kanshiDay: string; labels: string[] };
  /**
   * URL で受け取る選択（JS なしで切り替えるため）。
   * koku は 0 始まりの刻の番号。無ければいまの刻。dir は八方位の記号（N, NE, …）。
   */
  selection?: {
    star?: number | null;
    koku?: number | null;
    dir?: string | null;
  };
}

const BRANCHES = [
  "子",
  "丑",
  "寅",
  "卯",
  "辰",
  "巳",
  "午",
  "未",
  "申",
  "酉",
  "戌",
  "亥",
];

function point(cx: number, cy: number, radius: number, bearing: number) {
  const a = ((bearing - 90) * Math.PI) / 180;
  return {
    x: Number((cx + radius * Math.cos(a)).toFixed(3)),
    y: Number((cy + radius * Math.sin(a)).toFixed(3)),
  };
}

function ringSector(start: number, end: number, inner: number, outer: number) {
  let span = (end - start + 360) % 360;
  if (span === 0) span = 360;
  const actualEnd = start + span;
  const a = point(160, 160, outer, start);
  const b = point(160, 160, outer, actualEnd);
  const c = point(160, 160, inner, actualEnd);
  const d = point(160, 160, inner, start);
  const large = span > 180 ? 1 : 0;
  return `M ${a.x} ${a.y} A ${outer} ${outer} 0 ${large} 1 ${b.x} ${b.y} L ${c.x} ${c.y} A ${inner} ${inner} 0 ${large} 0 ${d.x} ${d.y} Z`;
}

const directionKey = (label: string) => {
  const bare = label.split("（", 1)[0];
  return COMPASS_DIRECTIONS.find((key) => DIRECTION_LABELS[key] === bare);
};

export function TodayCompass(props: TodayCompassProps) {
  const initialStar = props.initialStar ?? props.stars[0]?.star ?? 1;
  const initialNow = Date.parse(props.generatedAt);
  const requestedStar = props.selection?.star;
  const star =
    requestedStar != null &&
    props.stars.some((item) => item.star === requestedStar)
      ? requestedStar
      : initialStar;
  const selectedStar =
    props.stars.find((item) => item.star === star) ?? props.stars[0];
  const hourCount = selectedStar?.hours.length ?? 0;
  const nowIndex = Math.max(
    0,
    selectedStar?.hours.findLastIndex(
      (item) => Date.parse(item.start) <= initialNow,
    ) ?? 0,
  );
  const requestedKoku = props.selection?.koku;
  const hourIndex =
    requestedKoku != null &&
    Number.isInteger(requestedKoku) &&
    requestedKoku >= 0 &&
    requestedKoku < hourCount
      ? requestedKoku
      : nowIndex;
  const hour = selectedStar?.hours[hourIndex] ?? selectedStar?.hours[0];
  const requestedDir = props.selection?.dir;
  const selectedDirection: CompassDirection =
    COMPASS_DIRECTIONS.find((direction) => direction === requestedDir) ?? "N";

  /*
    選択は URL のクエリで持つ。リンク・GET フォームだけで切り替えるので、
    この部品はサーバーで描くだけで、ブラウザへ JS を足さない。
    生まれ年から決まる本命星は birthYear が持つので、変えたときだけ star を付ける。
  */
  const hrefFor = (next: {
    star?: number;
    koku?: number;
    dir?: CompassDirection;
  }) => {
    const params = new URLSearchParams();
    if (props.birthYear) params.set("birthYear", String(props.birthYear));
    params.set("pref", String(props.region.prefCode));
    const nextStar = next.star ?? star;
    if (nextStar !== initialStar || requestedStar != null) {
      params.set("star", String(nextStar));
    }
    params.set("koku", String(next.koku ?? hourIndex));
    params.set("dir", next.dir ?? selectedDirection);
    return `/houi/today?${params.toString()}#today-compass-heading`;
  };

  const lucky = new Set((hour?.lucky ?? []).map(directionKey).filter(Boolean));
  const unlucky = new Set(
    (hour?.unlucky ?? []).map(directionKey).filter(Boolean),
  );
  const selectedLabel = DIRECTION_LABELS[selectedDirection];
  const activeBranchIndex = Math.max(0, BRANCHES.indexOf(hour?.branch ?? "子"));
  const currentBranchIndex = Math.max(
    0,
    BRANCHES.indexOf(selectedStar?.hours[nowIndex]?.branch ?? "子"),
  );
  const selectedState = unlucky.has(selectedDirection)
    ? "凶"
    : lucky.has(selectedDirection)
      ? "吉"
      : "平";
  const selectedReason =
    hour?.unlucky.find((label) => label.startsWith(selectedLabel)) ??
    (selectedState === "吉" ? "日盤の凶を除外した時盤の吉" : "吉凶の指定なし");
  const conditions = practicalConditions({
    weather: props.weather.text,
    precipitationProbability: props.weather.pop,
    daylight: props.daylight,
    selectedDirection,
    now: props.generatedAt,
    selectedStart: hour?.start ?? null,
    selectedEnd: hour?.end ?? null,
  });
  const alternativeLucky = COMPASS_DIRECTIONS.filter(
    (direction) => direction !== selectedDirection && lucky.has(direction),
  );

  const searchHref = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${props.region.city} ${selectedLabel} おでかけ`)}`;

  return (
    <section
      aria-labelledby="today-compass-heading"
      className="today-compass wg-card overflow-hidden p-4 sm:p-6"
    >
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.05fr)_minmax(20rem,.95fr)]">
        <div className="min-w-0">
          <p className="text-xs font-semibold tracking-[0.18em] text-theme-gold">
            TODAY COMPASS · TRUE NORTH
          </p>
          <h2
            id="today-compass-heading"
            className="mt-2 font-serif text-2xl font-bold"
          >
            今日の方位から、次の一歩へ
          </h2>
          <div className="mt-2 flex items-center gap-2 text-sm text-ink-muted">
            <picture className="shrink-0">
              <source
                type="image/avif"
                srcSet="/guide/shirube-pointing-96.avif"
              />
              <img
                src="/guide/shirube-pointing-96.webp"
                alt="案内するしるべ"
                width="48"
                height="48"
                className="h-12 w-12 object-contain"
              />
            </picture>
            <p>占いの吉凶と、天気・日照などの実用条件は合算せずに見ます。</p>
          </div>

          <svg
            viewBox="0 0 320 320"
            className="mx-auto mt-4 block aspect-square w-full max-w-[29rem]"
            aria-labelledby="compass-title compass-desc"
          >
            <title id="compass-title">十二支の刻と八方位の二重盤</title>
            <desc id="compass-desc">
              外周は十二支、内側は真北基準の八方位。選択中の方位を金、現在の刻を紺の印で示します。
            </desc>
            <circle
              cx="160"
              cy="160"
              r="151"
              fill="var(--theme-subtle)"
              stroke="var(--wg-gold)"
            />
            {BRANCHES.map((branch, index) => {
              const center = index * 30;
              const p = point(160, 160, 137, center);
              const active = index === activeBranchIndex;
              const current = index === currentBranchIndex;
              return (
                <g key={branch}>
                  <path
                    d={ringSector(center - 15, center + 15, 119, 149)}
                    fill={active ? "var(--wg-accent)" : "transparent"}
                    stroke={current ? "var(--wg-gold)" : "var(--theme-border)"}
                    strokeWidth={current ? 2.5 : 1}
                    strokeDasharray={current && !active ? "3 3" : undefined}
                  />
                  <text
                    x={p.x}
                    y={p.y}
                    textAnchor="middle"
                    dominantBaseline="central"
                    fontSize="12"
                    fontWeight={active ? 800 : 500}
                    fill={active ? "var(--wg-on-accent)" : "currentColor"}
                  >
                    {branch}
                  </text>
                  {current ? (
                    <circle
                      cx={point(160, 160, 125, center).x}
                      cy={point(160, 160, 125, center).y}
                      r="2.5"
                      fill="var(--wg-gold)"
                    />
                  ) : null}
                </g>
              );
            })}
            {COMPASS_DIRECTIONS.map((direction) => {
              const [start, end] = directionAngleRange(
                direction,
                "traditional",
              );
              const center = DIRECTION_BEARINGS[direction];
              const p = point(160, 160, 90, center);
              const isLucky = lucky.has(direction);
              const isUnlucky = unlucky.has(direction);
              const isSelected = direction === selectedDirection;
              return (
                <a
                  key={direction}
                  href={hrefFor({ dir: direction })}
                  aria-label={`${DIRECTION_LABELS[direction]}、${isUnlucky ? "凶" : isLucky ? "吉" : "平"}`}
                  aria-current={isSelected ? "true" : undefined}
                  className="cursor-pointer"
                >
                  <path
                    d={ringSector(start, end, 45, 117)}
                    fill={
                      isUnlucky
                        ? "var(--theme-bad-soft)"
                        : isLucky
                          ? "var(--theme-good-soft)"
                          : "var(--wg-surface)"
                    }
                    stroke={
                      isSelected ? "var(--wg-gold)" : "var(--theme-border)"
                    }
                    strokeWidth={isSelected ? 4 : 1.5}
                  />
                  <text
                    x={p.x}
                    y={p.y - 6}
                    textAnchor="middle"
                    dominantBaseline="central"
                    fontSize="14"
                    fontWeight="800"
                    fill={
                      isUnlucky
                        ? "var(--theme-bad)"
                        : isLucky
                          ? "var(--theme-good)"
                          : "currentColor"
                    }
                  >
                    {DIRECTION_LABELS[direction]}
                  </text>
                  <text
                    x={p.x}
                    y={p.y + 12}
                    textAnchor="middle"
                    dominantBaseline="central"
                    fontSize="10"
                    fill="currentColor"
                  >
                    {isUnlucky ? "凶" : isLucky ? "吉" : "平"}
                  </text>
                </a>
              );
            })}
            <circle
              cx="160"
              cy="160"
              r="39"
              fill="var(--wg-accent)"
              stroke="var(--wg-gold)"
              strokeWidth="2"
            />
            <text
              x="160"
              y="154"
              textAnchor="middle"
              fill="var(--wg-on-accent)"
              fontSize="11"
            >
              選択
            </text>
            <text
              x="160"
              y="171"
              textAnchor="middle"
              fill="var(--wg-on-accent)"
              fontSize="15"
              fontWeight="800"
            >
              {selectedLabel}・{selectedState}
            </text>
          </svg>
          <div className="mx-auto mt-2 max-w-[29rem] space-y-1 text-xs text-ink-muted">
            <p className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-3 w-5 rounded-sm bg-accent" aria-hidden />
                選択中の刻
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span
                  className="h-3 w-5 rounded-sm border-2 border-dotted border-theme-gold"
                  aria-hidden
                />
                現在の刻
              </span>
            </p>
            <p className="text-center leading-relaxed">
              真北を12時方向に固定。外周では同じ位置が子の刻（真太陽時23〜1時）です。実際のJSTは選択欄に表示します。
            </p>
          </div>
          <div className="mt-3 grid grid-cols-3 gap-2" aria-label="刻を選ぶ">
            {hourIndex > 0 ? (
              <a
                href={hrefFor({ koku: hourIndex - 1 })}
                aria-label="前の刻を選ぶ"
                className="flex min-h-11 items-center justify-center whitespace-nowrap rounded-full border border-theme-border px-2"
              >
                前
              </a>
            ) : (
              <span
                aria-disabled="true"
                aria-label="前の刻を選ぶ"
                className="flex min-h-11 items-center justify-center whitespace-nowrap rounded-full border border-theme-border px-2 opacity-40"
              >
                前
              </span>
            )}
            <a
              href={hrefFor({ koku: nowIndex })}
              aria-label="現在の刻に戻る"
              className="flex min-h-11 items-center justify-center whitespace-nowrap rounded-full bg-theme-accent-soft px-2 font-semibold"
            >
              今
            </a>
            {hourIndex < hourCount - 1 ? (
              <a
                href={hrefFor({ koku: hourIndex + 1 })}
                aria-label="次の刻を選ぶ"
                className="flex min-h-11 items-center justify-center whitespace-nowrap rounded-full border border-theme-border px-2"
              >
                次
              </a>
            ) : (
              <span
                aria-disabled="true"
                aria-label="次の刻を選ぶ"
                className="flex min-h-11 items-center justify-center whitespace-nowrap rounded-full border border-theme-border px-2 opacity-40"
              >
                次
              </span>
            )}
          </div>
          <p className="mt-2 text-center text-xs text-ink-muted">
            刻・方位・本命星は、リンクか「反映」で切り替えます。
          </p>
        </div>

        <div className="min-w-0 space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
            <form
              method="get"
              action="/houi/today#today-compass-heading"
              className="text-sm font-semibold"
            >
              {props.birthYear ? (
                <input type="hidden" name="birthYear" value={props.birthYear} />
              ) : null}
              <input type="hidden" name="pref" value={props.region.prefCode} />
              <input type="hidden" name="koku" value={hourIndex} />
              <input type="hidden" name="dir" value={selectedDirection} />
              <label>
                本命星
                <select
                  name="star"
                  defaultValue={star}
                  className="mt-1 block min-h-11 w-full rounded-xl border border-theme-border bg-theme-surface px-3"
                >
                  {props.stars.map((item) => (
                    <option key={item.star} value={item.star}>
                      {item.name}
                    </option>
                  ))}
                </select>
              </label>
              <button
                type="submit"
                className="mt-2 text-xs text-theme-link underline"
              >
                本命星を反映
              </button>
            </form>
            <form
              method="get"
              action="/houi/today"
              className="text-sm font-semibold"
            >
              {props.birthYear ? (
                <input type="hidden" name="birthYear" value={props.birthYear} />
              ) : null}
              {requestedStar != null ? (
                <input type="hidden" name="star" value={star} />
              ) : null}
              {requestedKoku != null ? (
                <input type="hidden" name="koku" value={hourIndex} />
              ) : null}
              {requestedDir ? (
                <input type="hidden" name="dir" value={selectedDirection} />
              ) : null}
              <label>
                地域
                <select
                  name="pref"
                  defaultValue={props.region.prefCode}
                  className="mt-1 block min-h-11 w-full rounded-xl border border-theme-border bg-theme-surface px-3"
                >
                  {props.prefectures.map((pref) => (
                    <option key={pref.code} value={pref.code}>
                      {pref.name}
                    </option>
                  ))}
                </select>
              </label>
              <button
                type="submit"
                className="mt-2 text-xs text-theme-link underline"
              >
                地域を反映
              </button>
            </form>
          </div>

          <div className="rounded-2xl bg-theme-subtle p-4" aria-live="polite">
            <p className="text-xs text-ink-muted">
              {props.date} · {hour?.branch}の刻
            </p>
            <p className="mt-1 font-bold">{hour?.time}</p>
            <p className="mt-3 text-lg font-bold">
              {selectedLabel}は「{selectedState}」
            </p>
            <p className="mt-1 text-sm">理由：{selectedReason}</p>
            <p className="mt-2 text-xs text-ink-muted">
              時盤が吉でも日盤の凶を優先。東京以外は地域の経度に応じた真太陽時を詳細画面で再確認してください。
            </p>
          </div>

          <div className="grid gap-2 sm:grid-cols-3 lg:grid-cols-1 xl:grid-cols-3">
            <article className="rounded-2xl border border-theme-border p-3">
              <h3 className="text-xs font-bold text-ink-muted">暦</h3>
              <p className="mt-1 text-sm font-semibold">
                {props.calendar.rokuyo || "欠測"}・
                {props.calendar.kanshiDay || "欠測"}
              </p>
              <p className="mt-1 text-xs">
                {props.calendar.labels.join("・") || "特記なし"}
              </p>
            </article>
            <article className="rounded-2xl border border-theme-border p-3">
              <h3 className="text-xs font-bold text-ink-muted">天気</h3>
              <p className="mt-1 text-sm font-semibold">
                {props.region.city}・{props.weather.text ?? "欠測"}
              </p>
              <p className="mt-1 text-xs">
                今日の残り時間帯予報の最大 {props.weather.pop ?? "—"}%
              </p>
            </article>
            <article className="rounded-2xl border border-theme-border p-3">
              <h3 className="text-xs font-bold text-ink-muted">日照</h3>
              <p className="mt-1 text-sm font-semibold">
                {props.daylight.sunrise ?? "—"} → {props.daylight.sunset ?? "—"}
              </p>
              <p className="mt-1 text-xs">代表地点・JST近似</p>
            </article>
          </div>

          <div>
            <h3 className="font-bold">次の行動</h3>
            {selectedState === "凶" ? (
              <div className="mt-2 rounded-xl border border-theme-bad bg-theme-bad-soft p-3 text-sm">
                <p className="font-bold">この方位の街検索は勧めません</p>
                {alternativeLucky.length ? (
                  <div className="mt-2 flex flex-wrap gap-2">
                    {alternativeLucky.map((direction) => (
                      <a
                        key={direction}
                        href={hrefFor({ dir: direction })}
                        className="inline-flex min-h-11 items-center rounded-full border border-theme-good bg-theme-good-soft px-3 font-semibold text-theme-good"
                      >
                        {DIRECTION_LABELS[direction]}（吉）へ切替
                      </a>
                    ))}
                  </div>
                ) : (
                  <p className="mt-1 text-xs">
                    この刻に吉の他方位はありません。前後の刻を比較してください。
                  </p>
                )}
              </div>
            ) : null}
            <ol className="mt-2 space-y-2">
              {conditions.map((condition, index) => (
                <li
                  key={condition.kind}
                  className="rounded-xl border border-theme-border p-3 text-sm"
                >
                  <span className="mr-2 font-bold text-theme-gold">
                    {index + 1}
                  </span>
                  <b>{condition.label}</b>
                  <p className="mt-1 text-xs leading-relaxed text-ink-muted">
                    {condition.detail}
                  </p>
                </li>
              ))}
            </ol>
          </div>
          <div className="flex flex-wrap gap-2">
            {selectedState !== "凶" ? (
              <a
                href={searchHref}
                target="_blank"
                rel="noopener noreferrer"
                className="wg-btn-primary"
              >
                {props.region.city}の{selectedLabel}方面を街検索
              </a>
            ) : null}
            <Link
              href={`/relocation/dashboard?pref=${props.region.prefCode}`}
              className="min-h-11 rounded-full border border-theme-border px-4 py-2.5 text-sm font-semibold"
            >
              出発地・目的地で計画
            </Link>
          </div>
          <details className="text-xs text-ink-muted">
            <summary className="cursor-pointer font-semibold">
              対象・更新・出典
            </summary>
            <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
              <dt>対象</dt>
              <dd>
                {props.date}・{props.region.prefName}（代表地点{" "}
                {props.region.city}）
              </dd>
              <dt>暦</dt>
              <dd>既存の九星・暦計算。占い上の目安</dd>
              <dt>天気</dt>
              <dd>
                気象庁 府県天気予報／更新{" "}
                {props.weather.updatedAt ?? "取得できず"}
              </dd>
              <dt>日照</dt>
              <dd>NOAA式による代表地点の近似計算</dd>
              <dt>画面生成</dt>
              <dd>{props.generatedAt}</dd>
            </dl>
          </details>
        </div>
      </div>
    </section>
  );
}
