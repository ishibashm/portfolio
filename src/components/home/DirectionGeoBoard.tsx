/**
 * PC（768px 以上）の「方位×地理コンパス盤」。今日の日盤（北が上の 3×3）の
 * 各マスに、起点から見たその方位の最寄りの街・距離・借家の家賃の目安・
 * 空き家率を重ね、盤の下に各方向の地図都市の天気を細い帯で置く。
 *
 * - マスの判定（避けたい／吉）は暦（伝統的な見方）、街と数字は実測。**同じ
 *   マスに置くが合算しない**（点数にしない。赤と緑は判定の札だけ）
 * - 方位は判定と同じ真北・伝統区分（`housingStatsByDirection` と
 *   `directionFromOrigin` が `directionFromBearing` を通る）
 * - マスを押すと、その方位の街を探す画面へ（起点と方位を渡す）
 * - 枠と放射線は軽いインライン SVG（飾り。aria-hidden）
 * - 大きさは HTML の属性とインラインでも決めておく。CSS が古いまま届いても
 *   縦書きや巨大化に崩れない
 */
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { weatherEmoji } from "@/components/home/NationalWeather";
import { STAR_NAMES } from "@/lib/kigakuContent";
import {
  HOUSING_STATS_YEAR,
  summarizeDirectionGeo,
  type CompassCell,
  type DirectionPlace,
} from "@/lib/home/directionGeo";
import type { TodayBoard } from "@/lib/todayDirections";
import { coreRouteLabel } from "@/lib/siteStructure";
import { arbitrageHref, type Origin } from "@/lib/todayWeather/origin";
import { DIRECTION_LABELS, type CompassDirection } from "@/utils/directionGeo";

/** 縦書きに落ちないための保険（CSS の writing-mode を明示しておく）。 */
const HORIZONTAL = { writingMode: "horizontal-tb" } as const;

/** 「暗剣殺」→「暗剣」。札は 2 字にそろえる。 */
export function avoidShort(reason: string): string {
  return reason.replace(/殺$/, "");
}

function CellCard({ cell }: { cell: CompassCell }) {
  return (
    <Link
      href={cell.href}
      prefetch={false}
      data-compass-cell={cell.direction}
      aria-label={`${cell.label}（${cell.star}）${cell.avoid ? `・避けたい方位（${cell.avoid}）` : cell.lucky ? "・あなたの吉方位" : ""}${cell.place ? `・${cell.place.full} ${cell.place.km}km` : ""}${cell.rentFull ? `・家賃の目安${cell.rentFull}` : ""}${cell.vacancy ? `・空き家${cell.vacancy}` : ""}。この方位の街を探す`}
      style={HORIZONTAL}
      className={`relative block min-w-0 rounded-lg border px-2.5 py-2 text-left leading-snug transition-colors hover:border-theme-gold focus-visible:outline-2 focus-visible:outline-theme-gold ${
        cell.avoid
          ? "border-theme-bad/70 bg-theme-bad-soft/60 dark:bg-[#3a1620]/70"
          : cell.lucky
            ? "border-theme-good/70 bg-theme-good-soft/50"
            : "border-theme-border bg-background dark:border-[#2a3a5c] dark:bg-[#13203C]"
      }`}
    >
      <span className="flex min-w-0 flex-wrap items-center gap-x-1.5">
        <span className="whitespace-nowrap text-sm font-bold text-ink">
          {cell.label} {cell.star}
        </span>
        {cell.avoid ? (
          <span className="whitespace-nowrap rounded-full bg-theme-bad-soft px-1.5 text-xs font-semibold text-theme-bad">
            避 {avoidShort(cell.avoid)}
          </span>
        ) : cell.lucky ? (
          <span className="whitespace-nowrap rounded-full bg-theme-good-soft px-1.5 text-xs font-semibold text-theme-good">
            吉
          </span>
        ) : null}
      </span>
      {cell.place ? (
        <>
          <span className="mt-0.5 flex flex-wrap gap-x-1 text-xs text-ink">
            <span className="whitespace-nowrap">{cell.place.full}</span>
            <span className="whitespace-nowrap text-ink-muted">
              {cell.place.km}km
            </span>
          </span>
          <span className="flex flex-wrap gap-x-1.5 text-xs tabular-nums text-ink">
            <span className="whitespace-nowrap">
              {cell.rentFull ?? "家賃—"}
            </span>
            <span className="whitespace-nowrap text-ink-muted">
              空{cell.vacancy ?? "—"}
            </span>
          </span>
        </>
      ) : (
        <span className="mt-0.5 block text-xs text-ink-muted">
          150km圏の統計なし
        </span>
      )}
    </Link>
  );
}

/** 八角形の金の細線と、中央から伸びる放射線・目盛り（飾り）。 */
function CompassFrame() {
  const rays = Array.from({ length: 16 }, (_, i) => (i * Math.PI) / 8);
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 100 100"
      preserveAspectRatio="none"
      width="100%"
      height="100%"
      className="pointer-events-none absolute inset-0 text-theme-gold"
      fill="none"
      stroke="currentColor"
    >
      <polygon
        points="6,0 94,0 100,6 100,94 94,100 6,100 0,94 0,6"
        strokeWidth="1"
        vectorEffect="non-scaling-stroke"
        opacity="0.75"
      />
      <g opacity="0.18" strokeWidth="1" vectorEffect="non-scaling-stroke">
        {rays.map((a) => (
          <line
            key={a}
            x1="50"
            y1="48"
            x2={50 + Math.cos(a) * 60}
            y2={48 + Math.sin(a) * 60}
            vectorEffect="non-scaling-stroke"
          />
        ))}
        <ellipse
          cx="50"
          cy="48"
          rx="36"
          ry="34"
          vectorEffect="non-scaling-stroke"
        />
        <ellipse
          cx="50"
          cy="48"
          rx="30"
          ry="28"
          strokeDasharray="1 2"
          vectorEffect="non-scaling-stroke"
        />
      </g>
    </svg>
  );
}

export function DirectionGeoBoard({
  board,
  cells,
  places,
  origin,
  centerWeather,
  personal,
}: {
  board: TodayBoard;
  cells: readonly CompassCell[];
  places: readonly DirectionPlace[];
  origin: Origin;
  /** 中央のマスの天気（起点の都市。地図に無ければいちばん近い都市） */
  centerWeather: {
    text: string;
    short: string;
    temps: string;
    nearestCity: string | null;
  } | null;
  /** 登録済みの本命星。無ければ null（吉の札は出さない） */
  personal: { star: number; name: string; lucky: CompassDirection[] } | null;
}) {
  const summary = summarizeDirectionGeo({
    places,
    labels: DIRECTION_LABELS,
    common: board.common,
    personal,
  });
  const byDir = new Map(cells.map((c) => [c.direction, c]));
  const focusHref =
    (summary.focus && byDir.get(summary.focus)?.href) ?? arbitrageHref(origin);
  const weatherStrip = cells.flatMap((c) =>
    c.weather
      ? [
          `${c.label} ${c.weather.city}${weatherEmoji(c.weather.text)}${c.weather.pop !== undefined ? ` ☂${c.weather.pop}%` : ""}`,
        ]
      : [],
  );
  const grid: (CompassCell | "CENTER")[] = [
    ...cells.slice(0, 4),
    "CENTER",
    ...cells.slice(4),
  ];

  return (
    <div
      role="group"
      aria-labelledby="today-geo-heading"
      className="min-w-0 space-y-2"
    >
      <div
        role="img"
        aria-label={`今日の日盤（全国共通、北が上）。中宮は${STAR_NAMES[board.center]}。${board.common.map((item) => `${item.label}は${item.reason}`).join("、")}。`}
        className="sr-only"
      />
      <div className="relative px-4 pb-3 pt-3 lg:px-6">
        <CompassFrame />
        <div className="relative space-y-2">
          <div>
            <h3
              id="today-geo-heading"
              className="font-serif text-base font-bold text-ink lg:text-lg"
            >
              方位×地理コンパス盤
            </h3>
            <p className="text-xs text-ink-muted">
              伝統の見方と実測は分離（判定は暦、街と数字は統計・予報。足し合わせていません）
            </p>
            <p
              className="text-xs leading-snug text-ink-muted"
              data-shirube-avoid
            >
              家賃は借家1戸の月額の目安（中央値）、空は空き家率。e-Stat
              住宅・土地統計調査（{HOUSING_STATS_YEAR}
              年）を加工。天気は気象庁の予報で、その方位にある地図の都市のもの。マスを押すとその方位で街を探せます。
            </p>
          </div>
          <div
            className="grid gap-2"
            style={{ gridTemplateColumns: "repeat(3, minmax(0, 1fr))" }}
          >
            {grid.map((cell) =>
              cell === "CENTER" ? (
                <div
                  key="CENTER"
                  style={HORIZONTAL}
                  className="min-w-0 rounded-lg border-2 border-theme-gold bg-theme-gold-soft px-2.5 py-2 leading-snug shadow-sm dark:bg-[#13203C]"
                >
                  <span className="flex flex-wrap gap-x-1 text-sm font-bold text-ink">
                    <span className="whitespace-nowrap text-amber-800 dark:text-[#D8B76E]">
                      起点
                    </span>
                    <span className="whitespace-nowrap">
                      中宮{STAR_NAMES[board.center].slice(0, 2)}
                    </span>
                  </span>
                  <span
                    data-center-name
                    className="mt-0.5 block truncate text-xs font-semibold text-ink"
                  >
                    {origin.name}
                  </span>
                  <span className="block text-xs text-ink">
                    {centerWeather ? (
                      <>
                        <span aria-hidden="true">
                          {weatherEmoji(centerWeather.text)}
                        </span>
                        {centerWeather.short} {centerWeather.temps}
                      </>
                    ) : (
                      "天気を取得できません"
                    )}
                  </span>
                  {centerWeather?.nearestCity ? (
                    <span className="block whitespace-nowrap text-xs text-ink-muted">
                      最寄りの{centerWeather.nearestCity}の予報
                    </span>
                  ) : null}
                </div>
              ) : (
                <CellCard key={cell.direction} cell={cell} />
              ),
            )}
          </div>
          <p className="rounded-md border border-theme-border bg-background/70 px-2.5 py-1 text-xs text-ink dark:border-[#2a3a5c] dark:bg-[#13203C]/80">
            <span className="text-ink-muted">各方向の地図都市天気：</span>
            {weatherStrip.length
              ? weatherStrip.join("｜")
              : "その方向に地図の都市がありません"}
          </p>
        </div>
      </div>
      <div className="space-y-0.5 px-1 text-xs leading-snug">
        <p className="text-ink">{summary.koyomi}</p>
        {summary.facts.map((fact) => (
          <p key={fact} className="text-ink">
            {fact}。
          </p>
        ))}
        <p className="flex flex-wrap gap-x-3 gap-y-0.5 font-semibold">
          <Link
            href={focusHref}
            prefetch={false}
            className="inline-flex items-center gap-0.5 text-accent hover:underline dark:text-[#D8B76E]"
          >
            {summary.focus
              ? `${DIRECTION_LABELS[summary.focus]}で街を探す`
              : coreRouteLabel("/relocation/arbitrage")}
            <ArrowRight width={14} height={14} aria-hidden="true" />
          </Link>
          <Link
            href="/calendar"
            className="text-accent hover:underline dark:text-[#D8B76E]"
          >
            日取りを選ぶ →
          </Link>
          {personal ? null : (
            <Link
              href="/profile"
              className="text-accent hover:underline dark:text-[#D8B76E]"
            >
              生年月日を登録して吉方位を出す →
            </Link>
          )}
        </p>
      </div>
    </div>
  );
}
