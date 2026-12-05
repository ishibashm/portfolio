import {
  stlMonthlyProfile,
  stlTrendDirection,
  type StlResult,
  type StlTrendDirection,
} from "@/lib/bunseki/advanced";
import type { DatePoint } from "@/lib/bunseki/correlation";

export interface StlSectionItem {
  readonly id: "watcher" | "cpi" | "housing";
  readonly label: string;
  readonly rawPoints: readonly DatePoint[];
  readonly stl: StlResult | null;
}

export interface StlSectionProps {
  readonly items: readonly StlSectionItem[];
}

export const STL_METHOD_LINE =
  "方法：月次系列（24か月以上・欠測月なし）に対し、Loess による STL 分解（周期12か月）で元の系列を「傾向」「季節」「残り」に分け、季節の強さと直近6か月の傾向の向きを示しています。過去の動きの分解であり、将来を示すものではありません。";

const COLOR_NAVY = "#1e3a6e";
const COLOR_GOLD = "#c9a54a";
const SPARK_W = 280;
const SPARK_H = 60;
const SPARK_PAD_X = 6;
const SPARK_PAD_Y = 6;
const BAR_W = 280;
const BAR_H = 60;

function StlSparkline({
  rawPoints,
  stl,
  label,
}: {
  readonly rawPoints: readonly DatePoint[];
  readonly stl: StlResult;
  readonly label: string;
}) {
  // stl.trend の日付に一致する元系列を揃える
  const rawByDate = new Map(rawPoints.map((p) => [p.date, p.value] as const));
  const alignedRaw = stl.trend.map((p, idx) => ({
    date: p.date,
    value:
      rawByDate.get(p.date) ??
      p.value + stl.seasonal[idx].value + stl.remainder[idx].value,
  }));

  if (alignedRaw.length < 2) return null;

  let minVal = Number.POSITIVE_INFINITY;
  let maxVal = Number.NEGATIVE_INFINITY;
  for (let i = 0; i < alignedRaw.length; i++) {
    const rv = alignedRaw[i].value;
    const tv = stl.trend[i].value;
    if (rv < minVal) minVal = rv;
    if (rv > maxVal) maxVal = rv;
    if (tv < minVal) minVal = tv;
    if (tv > maxVal) maxVal = tv;
  }
  if (minVal === maxVal) {
    minVal -= 1;
    maxVal += 1;
  }
  const span = maxVal - minVal;
  const plotW = SPARK_W - SPARK_PAD_X * 2;
  const plotH = SPARK_H - SPARK_PAD_Y * 2;
  const xOf = (i: number) =>
    SPARK_PAD_X + (i / (alignedRaw.length - 1)) * plotW;
  const yOf = (v: number) => SPARK_PAD_Y + ((maxVal - v) / span) * plotH;

  const rawPts = alignedRaw
    .map((p, i) => `${xOf(i).toFixed(1)},${yOf(p.value).toFixed(1)}`)
    .join(" ");
  const trendPts = stl.trend
    .map((p, i) => `${xOf(i).toFixed(1)},${yOf(p.value).toFixed(1)}`)
    .join(" ");

  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-[11px] text-ink-muted">
        <span>元の系列（淡い紺）と傾向（濃い紺）</span>
        <span className="tabular-nums">
          {alignedRaw[0].date.slice(0, 7)}〜
          {alignedRaw[alignedRaw.length - 1].date.slice(0, 7)}
        </span>
      </div>
      <svg
        viewBox={`0 0 ${SPARK_W} ${SPARK_H}`}
        role="img"
        aria-label={`${label}の元系列と傾向の推移`}
        data-stl-sparkline="true"
        className="block h-[60px] w-full rounded border border-theme-border/60 bg-theme-surface/50"
      >
        <polyline
          data-stl-line="raw"
          points={rawPts}
          fill="none"
          stroke={COLOR_NAVY}
          strokeOpacity={0.32}
          strokeWidth={1.2}
        />
        <polyline
          data-stl-line="trend"
          points={trendPts}
          fill="none"
          stroke={COLOR_NAVY}
          strokeOpacity={0.95}
          strokeWidth={1.8}
        />
      </svg>
    </div>
  );
}

function SeasonalProfileBars({
  stl,
  label,
}: {
  readonly stl: StlResult;
  readonly label: string;
}) {
  const profile = stlMonthlyProfile(stl);
  let maxAbs = 0;
  for (const p of profile) {
    const a = Math.abs(p.value);
    if (a > maxAbs) maxAbs = a;
  }
  const safeMax = maxAbs > 1e-9 ? maxAbs : 1;
  const padX = 8;
  const padTop = 6;
  const padBottom = 16;
  const innerH = BAR_H - padTop - padBottom;
  const zeroY = padTop + innerH / 2;
  const slotW = (BAR_W - padX * 2) / 12;
  const barW = Math.max(8, slotW * 0.62);

  return (
    <div className="space-y-1">
      <div className="text-[11px] text-ink-muted">
        季節成分の12か月の形（正＝金／負＝紺）
      </div>
      <svg
        viewBox={`0 0 ${BAR_W} ${BAR_H}`}
        role="img"
        aria-label={`${label}の12か月の季節成分`}
        data-stl-seasonal-bars="true"
        className="block h-[60px] w-full rounded border border-theme-border/60 bg-theme-surface/50"
      >
        <line
          x1={padX}
          y1={zeroY.toFixed(1)}
          x2={BAR_W - padX}
          y2={zeroY.toFixed(1)}
          stroke="rgba(30, 58, 110, 0.25)"
          strokeWidth={1}
        />
        {profile.map((item, idx) => {
          const cx = padX + idx * slotW + slotW / 2;
          const h = (Math.abs(item.value) / safeMax) * (innerH / 2 - 2);
          const isPos = item.value >= 0;
          const y = isPos ? zeroY - h : zeroY;
          return (
            <g key={item.month}>
              <rect
                data-stl-month={String(item.month)}
                x={(cx - barW / 2).toFixed(1)}
                y={y.toFixed(1)}
                width={barW.toFixed(1)}
                height={Math.max(1, h).toFixed(1)}
                fill={isPos ? COLOR_GOLD : COLOR_NAVY}
                fillOpacity={isPos ? 0.85 : 0.6}
              />
              <text
                x={cx.toFixed(1)}
                y={BAR_H - 3}
                textAnchor="middle"
                fontSize={10}
                fill="currentColor"
                opacity={0.7}
              >
                {item.month}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

function directionBadgeText(dir: StlTrendDirection): string {
  return `直近6か月の傾向：${dir}`;
}

export function StlSection({ items }: StlSectionProps) {
  return (
    <details id="stl" className="wg-card min-w-0 p-4 sm:p-5">
      <summary className="cursor-pointer text-sm font-bold hover:text-accent sm:text-base">
        季節と傾向（STL）
        <span className="ml-2 text-xs font-normal text-ink-muted">
          月次3系列（景況感・物価・マンション）の季節と傾向の分解
        </span>
      </summary>

      <div className="mt-4 min-w-0 space-y-4">
        <div className="grid min-w-0 grid-cols-1 gap-3 lg:grid-cols-3">
          {items.map((item) => {
            const direction = item.stl ? stlTrendDirection(item.stl) : null;
            return (
              <section
                key={item.id}
                data-stl-series={item.id}
                className="min-w-0 space-y-2.5 rounded-lg border border-theme-border bg-theme-subtle/20 p-3"
              >
                <div className="flex flex-wrap items-baseline justify-between gap-1">
                  <h2 className="text-xs font-bold text-ink">{item.label}</h2>
                  {item.stl && (
                    <span className="text-[11px] tabular-nums text-ink-muted">
                      {item.stl.trend.length}か月
                    </span>
                  )}
                </div>

                {item.rawPoints.length === 0 ? (
                  <p className="text-xs text-ink-muted">取得できませんでした</p>
                ) : !item.stl ? (
                  <p className="text-xs text-ink-muted">例が少ない</p>
                ) : (
                  <>
                    <div className="flex flex-wrap items-center gap-1.5 text-xs">
                      <span className="rounded border border-theme-border bg-theme-surface px-2 py-0.5 text-[11px] font-medium text-ink">
                        {item.stl.seasonalWord}
                      </span>
                      {direction && (
                        <span className="rounded border border-theme-border bg-theme-surface px-2 py-0.5 text-[11px] font-medium text-accent">
                          {directionBadgeText(direction)}
                        </span>
                      )}
                    </div>

                    <StlSparkline
                      rawPoints={item.rawPoints}
                      stl={item.stl}
                      label={item.label}
                    />

                    <SeasonalProfileBars stl={item.stl} label={item.label} />
                  </>
                )}
              </section>
            );
          })}
        </div>

        <p
          data-stl-method="true"
          className="border-t border-theme-border/60 pt-2.5 text-xs leading-relaxed text-ink-muted"
        >
          {STL_METHOD_LINE}
        </p>
      </div>
    </details>
  );
}
