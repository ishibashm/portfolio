import { quantileSorted } from "@/lib/bunseki/hero/stats";
import {
  THERMO_INSUFFICIENT_LABEL,
  THERMO_NOTE,
  type ThermometerResult,
} from "@/lib/bunseki/thermo";

export interface ThermometerSectionProps {
  readonly thermometer: ThermometerResult | null;
  readonly failed?: boolean;
}

const CHART_W = 600;
const CHART_H = 144;
const PAD_LEFT = 8;
const PAD_RIGHT = 14;
const PAD_Y = 8;
const COLOR_NAVY_LINE = "var(--wg-accent, #1e3a6e)";
const COLOR_NAVY_BAND = "var(--hero-fan-fill, #1e3a6e)";
const COLOR_GOLD = "#c9a54a";
const COLOR_GOLD_DECOR = "var(--wg-gold-decor, #c9a54a)";
const HISTORY_STROKE_WIDTH = 2.8;

export const THERMO_METHOD_LINE =
  "方法：日次・週次の系列は月末値で月次に揃え、物価とマンション価格は前年同月比（他は水準）に変換したうえで各系列を平均0・標準偏差1に z 化し、主成分分析（第1主成分）の符号を「熱い」向きに揃えて、過去60か月の中の分位を求めています。";

export function nextYearMonth(ym: string): string {
  const year = Number(ym.slice(0, 4));
  const month = Number(ym.slice(5, 7));
  if (
    !Number.isInteger(year) ||
    !Number.isInteger(month) ||
    month < 1 ||
    month > 12
  ) {
    return ym;
  }
  if (month === 12) {
    return `${String(year + 1).padStart(4, "0")}-01`;
  }
  return `${String(year).padStart(4, "0")}-${String(month + 1).padStart(2, "0")}`;
}

export interface ThermoPendingNotice {
  readonly fromMonth: string;
  readonly toMonth: string;
  readonly text: string;
}

export function buildPendingMonthsReason(
  thermometer: ThermometerResult,
): ThermoPendingNotice | null {
  const { limitingSeries, latestOtherMonth } = thermometer;
  const latestCalcMonth = thermometer.period.to;
  if (
    !limitingSeries ||
    !latestOtherMonth ||
    latestOtherMonth <= latestCalcMonth ||
    limitingSeries.lastMonth > latestCalcMonth
  ) {
    return null;
  }
  const fromMonth = nextYearMonth(latestCalcMonth);
  const toMonth = latestOtherMonth;
  const rangeLabel =
    fromMonth === toMonth ? fromMonth : `${fromMonth}〜${toMonth}`;
  return {
    fromMonth,
    toMonth,
    text: `${rangeLabel} は${limitingSeries.label}の発表待ちのため、温度計はまだ計算できません`,
  };
}

function formatSigned(v: number, digits = 2): string {
  const rounded = Number(v.toFixed(digits));
  const absText = Math.abs(rounded).toFixed(digits);
  if (rounded > 0) return `+${absText}`;
  if (rounded < 0) return `−${absText}`;
  return absText;
}

function ScoreHistoryChart({
  thermometer,
}: {
  readonly thermometer: ThermometerResult;
}) {
  const history = thermometer.scoreHistory;
  if (history.length < 2) return null;

  const scores = history.map((p) => p.score);
  const sortedScores = [...scores].sort((a, b) => a - b);
  const p20 = quantileSorted(sortedScores, 0.2);
  const p80 = quantileSorted(sortedScores, 0.8);

  const rawMin = sortedScores[0];
  const rawMax = sortedScores[sortedScores.length - 1];
  const rawSpan = rawMax === rawMin ? 2 : rawMax - rawMin;
  // 上下に余白を取り、80%・20%の帯と曲線の上端・下端が重なって平らに見えないようにする
  const minVal = rawMin - rawSpan * 0.12;
  const maxVal = rawMax + rawSpan * 0.18;
  const span = maxVal - minVal;
  const plotW = CHART_W - PAD_LEFT - PAD_RIGHT;
  const plotH = CHART_H - PAD_Y * 2;

  const xOf = (idx: number): number =>
    PAD_LEFT + (idx / (history.length - 1)) * plotW;
  const yOf = (v: number): number => PAD_Y + ((maxVal - v) / span) * plotH;

  const y20 = yOf(p20);
  const y80 = yOf(p80);
  const polylinePts = history
    .map((p, i) => `${xOf(i).toFixed(1)},${yOf(p.score).toFixed(1)}`)
    .join(" ");

  const lastIdx = history.length - 1;
  const lastX = xOf(lastIdx);
  const lastY = yOf(history[lastIdx].score);
  const lastLeftPct = `${((lastX / CHART_W) * 100).toFixed(2)}%`;
  const lastTopPct = `${((lastY / CHART_H) * 100).toFixed(2)}%`;
  const placeLabelBelow = lastY < 28;

  const pending = buildPendingMonthsReason(thermometer);

  return (
    <div className="space-y-1">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-muted">
        <span className="font-semibold text-ink">
          スコアの推移（{thermometer.period.from}〜{thermometer.period.to}）
        </span>
        <span className="text-[11px]">
          上段の薄い金帯＝80%以上（熱い）／下段の薄い紺帯＝20%以下（冷えている）
        </span>
      </div>
      <div className="rounded border border-theme-border/70 bg-theme-subtle/20 p-2">
        <div className="flex flex-col overflow-hidden rounded border border-theme-border/45 sm:flex-row">
          {/* 計算済み区間の折れ線グラフ */}
          <div className="relative h-36 min-w-0 flex-1">
            <svg
              viewBox={`0 0 ${CHART_W} ${CHART_H}`}
              preserveAspectRatio="none"
              role="img"
              aria-label={`全体の温度計スコア推移（${thermometer.period.from}から${thermometer.period.to}）`}
              data-thermo-history-svg="true"
              className="block h-full w-full"
            >
              {/* 80% 以上の帯（熱い：薄い金） */}
              <rect
                data-thermo-band="upper-80"
                x={0}
                y={0}
                width={CHART_W}
                height={Math.max(0, y80).toFixed(1)}
                fill={COLOR_GOLD}
                fillOpacity={0.1}
              />
              {/* 20% 以下の帯（冷えている：薄い紺） */}
              <rect
                data-thermo-band="lower-20"
                x={0}
                y={y20.toFixed(1)}
                width={CHART_W}
                height={Math.max(0, CHART_H - y20).toFixed(1)}
                fill={COLOR_NAVY_BAND}
                fillOpacity={0.1}
              />
              {/* 80%・20% 分位の境界点線（細く薄く、スコア線より背面に描画） */}
              <line
                data-thermo-threshold="upper-80"
                x1={0}
                y1={y80.toFixed(1)}
                x2={CHART_W}
                y2={y80.toFixed(1)}
                stroke={COLOR_GOLD}
                strokeOpacity={0.32}
                strokeWidth={0.75}
                vectorEffect="non-scaling-stroke"
                strokeDasharray="3 4"
              />
              <line
                data-thermo-threshold="lower-20"
                x1={0}
                y1={y20.toFixed(1)}
                x2={CHART_W}
                y2={y20.toFixed(1)}
                stroke={COLOR_NAVY_BAND}
                strokeOpacity={0.3}
                strokeWidth={0.75}
                vectorEffect="non-scaling-stroke"
                strokeDasharray="3 4"
              />
              {/* スコアの折れ線（太く紺色でくっきり描画） */}
              <polyline
                data-thermo-history-line="true"
                points={polylinePts}
                fill="none"
                stroke={COLOR_NAVY_LINE}
                strokeWidth={HISTORY_STROKE_WIDTH}
                vectorEffect="non-scaling-stroke"
                strokeLinejoin="round"
                strokeLinecap="round"
              />
            </svg>

            {/* 帯ラベル（10px以上・HTML重ね描きで画面幅によらず文字が歪まない） */}
            <span
              aria-hidden="true"
              className="pointer-events-none absolute left-2 top-1 text-[10px] font-medium leading-none text-ink-muted/85"
            >
              80%以上（熱い）
            </span>
            <span
              aria-hidden="true"
              className="pointer-events-none absolute bottom-1 left-2 text-[10px] font-medium leading-none text-ink-muted/85"
            >
              20%以下（冷えている）
            </span>

            {/* 最新月の点（金）と「いま」ラベル */}
            <span
              data-thermo-latest-dot="true"
              aria-hidden="true"
              className="pointer-events-none absolute h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-[1.5px] border-[var(--wg-surface,#ffffff)]"
              style={{
                left: lastLeftPct,
                top: lastTopPct,
                backgroundColor: COLOR_GOLD_DECOR,
              }}
            />
            <span
              data-thermo-latest-label="true"
              className="pointer-events-none absolute whitespace-nowrap rounded bg-[var(--wg-surface,#ffffff)]/85 px-1 py-0.5 text-[10px] font-bold leading-none text-[var(--wg-gold)]"
              style={{
                right: "4px",
                top: lastTopPct,
                transform: placeLabelBelow
                  ? "translateY(8px)"
                  : "translateY(calc(-100% - 8px))",
              }}
            >
              いま
            </span>
          </div>

          {/* 最新月以降の発表待ち区間（斜線入りの薄いグレー帯） */}
          {pending && (
            <div
              data-thermo-pending="true"
              data-thermo-pending-from={pending.fromMonth}
              data-thermo-pending-to={pending.toMonth}
              className="flex shrink-0 items-center justify-center border-t border-dashed border-theme-border/80 px-2.5 py-2 text-center sm:h-36 sm:w-[29%] sm:min-w-[210px] sm:border-l sm:border-t-0"
              style={{
                backgroundImage:
                  "repeating-linear-gradient(-45deg, color-mix(in srgb, var(--wg-ink-muted) 11%, transparent) 0px, color-mix(in srgb, var(--wg-ink-muted) 11%, transparent) 5px, transparent 5px, transparent 10px)",
                backgroundColor:
                  "color-mix(in srgb, var(--wg-ink-muted) 6%, transparent)",
              }}
            >
              <span className="text-balance text-[11px] leading-snug text-ink-muted">
                {pending.text}
              </span>
            </div>
          )}
        </div>

        <div className="mt-1 flex flex-wrap items-center justify-between gap-x-2 text-[10px] text-ink-muted">
          <span>{thermometer.period.from}</span>
          <span>
            20%分位 {formatSigned(p20)} ／ 80%分位 {formatSigned(p80)}
          </span>
          <span>
            {pending
              ? `${thermometer.period.to}（他系列は ${pending.toMonth} まで）`
              : thermometer.period.to}
          </span>
        </div>
      </div>
    </div>
  );
}

export function ThermometerSection({
  thermometer,
  failed = false,
}: ThermometerSectionProps) {
  const metaById = new Map(
    (thermometer?.series ?? []).map((s) => [s.id, s] as const),
  );

  return (
    <details id="thermometer" className="wg-card min-w-0 p-4 sm:p-5">
      <summary className="cursor-pointer text-sm font-bold hover:text-accent sm:text-base">
        全体の温度計（構成）
        <span className="ml-2 text-xs font-normal text-ink-muted">
          {thermometer
            ? `${thermometer.latest.word}・${thermometer.series.length}系列・${thermometer.nMonths}か月`
            : failed
              ? "取得できませんでした"
              : THERMO_INSUFFICIENT_LABEL}
        </span>
      </summary>

      <div className="mt-4 min-w-0 space-y-4">
        {thermometer ? (
          <>
            <dl className="grid grid-cols-2 gap-2 rounded-lg border border-theme-border/70 bg-theme-subtle/30 p-3 text-xs sm:grid-cols-4">
              <div>
                <dt className="text-[11px] text-ink-muted">使った系列</dt>
                <dd className="font-bold text-ink">
                  {thermometer.series.length}系列
                </dd>
              </div>
              <div>
                <dt className="text-[11px] text-ink-muted">期間・月数</dt>
                <dd className="font-bold tabular-nums text-ink">
                  {thermometer.period.from}〜{thermometer.period.to}（
                  {thermometer.nMonths}か月）
                </dd>
              </div>
              <div>
                <dt className="text-[11px] text-ink-muted">
                  説明される分散の割合
                </dt>
                <dd className="font-bold tabular-nums text-ink">
                  {(thermometer.explained * 100).toFixed(1)}%
                </dd>
              </div>
              <div>
                <dt className="text-[11px] text-ink-muted">
                  いまの位置（{thermometer.latest.month}）
                </dt>
                <dd className="font-bold tabular-nums text-ink">
                  {thermometer.latest.word}（分位{" "}
                  {Math.round(thermometer.latest.percentile)}%）
                </dd>
              </div>
            </dl>

            <ScoreHistoryChart thermometer={thermometer} />

            <div className="min-w-0 space-y-1.5">
              <h2 className="text-sm font-bold text-accent">
                構成系列と負荷量
              </h2>
              <table
                data-thermo-loadings-table="true"
                className="block w-full min-w-0 border-collapse text-xs md:table"
              >
                <thead className="hidden md:table-header-group">
                  <tr className="border-b border-theme-border text-left text-ink-muted">
                    <th scope="col" className="p-2 font-semibold">
                      系列
                    </th>
                    <th scope="col" className="p-2 font-semibold">
                      データ元
                    </th>
                    <th scope="col" className="p-2 font-semibold">
                      変換
                    </th>
                    <th scope="col" className="p-2 text-right font-semibold">
                      負荷量
                    </th>
                    <th scope="col" className="p-2 text-right font-semibold">
                      いまの z
                    </th>
                  </tr>
                </thead>
                <tbody className="block space-y-2 md:table-row-group md:space-y-0 md:divide-y md:divide-theme-border/60">
                  {thermometer.loadings.map((row) => {
                    const meta = metaById.get(row.id);
                    const transformLabel =
                      meta?.transform === "yoy" ? "前年同月比" : "水準";
                    return (
                      <tr
                        key={row.id}
                        data-thermo-series={row.id}
                        className="block rounded-lg border border-theme-border bg-theme-subtle/20 p-2.5 md:table-row md:rounded-none md:border-0 md:bg-transparent md:p-0"
                      >
                        <th
                          scope="row"
                          className="block pb-1 text-left font-bold text-ink md:table-cell md:p-2"
                        >
                          {row.label}
                        </th>
                        <td className="block py-0.5 text-ink-muted md:table-cell md:p-2">
                          <span className="font-semibold md:hidden">
                            データ元：
                          </span>
                          {meta?.source ?? "—"}
                        </td>
                        <td className="block py-0.5 text-ink md:table-cell md:p-2">
                          <span className="font-semibold text-ink-muted md:hidden">
                            変換：
                          </span>
                          {transformLabel}
                        </td>
                        <td className="block py-0.5 tabular-nums text-ink md:table-cell md:p-2 md:text-right">
                          <span className="font-semibold text-ink-muted md:hidden">
                            負荷量：
                          </span>
                          {formatSigned(row.loading, 2)}
                        </td>
                        <td className="block py-0.5 tabular-nums font-medium text-accent md:table-cell md:p-2 md:text-right">
                          <span className="font-semibold text-ink-muted md:hidden">
                            いまの z：
                          </span>
                          {formatSigned(row.z, 2)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="text-xs text-ink-muted">
              <span className="font-semibold text-ink">除いた系列：</span>
              {thermometer.dropped.length > 0
                ? thermometer.dropped
                    .map((d) => `${d.label}（${d.reason}）`)
                    .join("・")
                : "なし（全7系列を使用）"}
            </div>
          </>
        ) : (
          <p className="text-xs text-ink-muted">
            {failed ? "取得できませんでした" : THERMO_INSUFFICIENT_LABEL}
          </p>
        )}

        <p
          data-thermo-method="true"
          className="border-t border-theme-border/60 pt-2.5 text-xs leading-relaxed text-ink-muted"
        >
          {THERMO_METHOD_LINE}
        </p>
        <p
          data-thermo-note="true"
          className="text-xs leading-relaxed text-ink-muted"
        >
          {THERMO_NOTE}
        </p>
      </div>
    </details>
  );
}
