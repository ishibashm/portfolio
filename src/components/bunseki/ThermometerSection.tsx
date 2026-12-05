import { quantileSorted } from "@/lib/bunseki/hero/stats";
import {
  THERMO_INSUFFICIENT_LABEL,
  THERMO_NOTE,
  thermoColor,
  type ThermometerResult,
} from "@/lib/bunseki/thermo";

export interface ThermometerSectionProps {
  readonly thermometer: ThermometerResult | null;
  readonly failed?: boolean;
}

const CHART_W = 600;
const CHART_H = 104;
const PAD_X = 8;
const PAD_Y = 10;
const COLOR_NAVY = "#1e3a6e";
const COLOR_GOLD = "#c9a54a";

export const THERMO_METHOD_LINE =
  "方法：日次・週次の系列は月末値で月次に揃え、物価とマンション価格は前年同月比（他は水準）に変換したうえで各系列を平均0・標準偏差1に z 化し、主成分分析（第1主成分）の符号を「熱い」向きに揃えて、過去60か月の中の分位を求めています。";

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

  let minVal = sortedScores[0];
  let maxVal = sortedScores[sortedScores.length - 1];
  if (minVal === maxVal) {
    minVal -= 1;
    maxVal += 1;
  }
  const span = maxVal - minVal;
  const plotW = CHART_W - PAD_X * 2;
  const plotH = CHART_H - PAD_Y * 2;

  const xOf = (idx: number): number =>
    PAD_X + (idx / (history.length - 1)) * plotW;
  const yOf = (v: number): number => PAD_Y + ((maxVal - v) / span) * plotH;

  const y20 = yOf(p20);
  const y80 = yOf(p80);
  const polylinePts = history
    .map((p, i) => `${xOf(i).toFixed(1)},${yOf(p.score).toFixed(1)}`)
    .join(" ");

  const lastIdx = history.length - 1;
  const lastX = xOf(lastIdx);
  const lastY = yOf(history[lastIdx].score);
  const latestColor = thermoColor(thermometer.latest.level);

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
        <svg
          viewBox={`0 0 ${CHART_W} ${CHART_H}`}
          role="img"
          aria-label={`全体の温度計スコア推移（${thermometer.period.from}から${thermometer.period.to}）`}
          data-thermo-history-svg="true"
          className="block h-24 w-full"
        >
          {/* 80% 以上の帯（熱い：薄い金） */}
          <rect
            data-thermo-band="upper-80"
            x={PAD_X}
            y={PAD_Y}
            width={plotW}
            height={Math.max(0, y80 - PAD_Y).toFixed(1)}
            fill={COLOR_GOLD}
            fillOpacity={0.14}
          />
          {/* 20% 以下の帯（冷えている：薄い紺） */}
          <rect
            data-thermo-band="lower-20"
            x={PAD_X}
            y={y20.toFixed(1)}
            width={plotW}
            height={Math.max(0, CHART_H - PAD_Y - y20).toFixed(1)}
            fill={COLOR_NAVY}
            fillOpacity={0.1}
          />
          {/* 80%・20% 分位の点線 */}
          <line
            x1={PAD_X}
            y1={y80.toFixed(1)}
            x2={CHART_W - PAD_X}
            y2={y80.toFixed(1)}
            stroke={COLOR_GOLD}
            strokeOpacity={0.65}
            strokeWidth={1}
            strokeDasharray="3 3"
          />
          <line
            x1={PAD_X}
            y1={y20.toFixed(1)}
            x2={CHART_W - PAD_X}
            y2={y20.toFixed(1)}
            stroke={COLOR_NAVY}
            strokeOpacity={0.5}
            strokeWidth={1}
            strokeDasharray="3 3"
          />
          {/* スコアの細い線 */}
          <polyline
            data-thermo-history-line="true"
            points={polylinePts}
            fill="none"
            stroke={COLOR_NAVY}
            strokeWidth={1.6}
          />
          {/* 最新月の点（液面と同じ色） */}
          <circle
            data-thermo-latest-dot="true"
            cx={lastX.toFixed(1)}
            cy={lastY.toFixed(1)}
            r={3.5}
            fill={latestColor}
            stroke="var(--wg-surface, #ffffff)"
            strokeWidth={1}
          />
        </svg>
        <div className="mt-1 flex items-center justify-between text-[10px] text-ink-muted">
          <span>{thermometer.period.from}</span>
          <span>
            20%分位 {formatSigned(p20)} ／ 80%分位 {formatSigned(p80)}
          </span>
          <span>{thermometer.period.to}</span>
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
