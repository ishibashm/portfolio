import type { CorrelationCell } from "@/lib/bunseki/correlation";
import {
  RANGES,
  TIMELINE_SERIES,
  type RangeKey,
  type TimelineSeriesDef,
  type TimelineSeriesId,
} from "@/lib/bunseki/timeline";

interface CorrelationMatrixProps {
  range: RangeKey;
  from: string;
  to: string;
  matrix: readonly (readonly CorrelationCell[])[];
  failedIds: ReadonlySet<TimelineSeriesId>;
  series?: readonly TimelineSeriesDef[];
}

function formatSignedR(r: number): string {
  const abs = Math.abs(r).toFixed(2);
  if (r > 0) return `＋${abs}`;
  if (r < 0) return `−${abs}`;
  return "0.00";
}

function cellBgStyle(r: number | null): { backgroundColor?: string } {
  if (r === null || Math.abs(r) < 0.01) return {};
  const alpha = Math.min(0.45, Math.abs(r) * 0.45);
  if (r > 0) {
    return { backgroundColor: `rgba(212, 168, 67, ${alpha.toFixed(3)})` };
  }
  return { backgroundColor: `rgba(59, 102, 168, ${alpha.toFixed(3)})` };
}

export function CorrelationMatrix({
  range,
  from,
  to,
  matrix,
  failedIds,
  series = TIMELINE_SERIES,
}: CorrelationMatrixProps) {
  return (
    <div className="space-y-4">
      <div className="space-y-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="wg-chip">
            対象期間：{RANGES[range].label}（{from}〜{to}）
          </span>
          <span className="wg-chip">全{series.length}系列</span>
        </div>
        <p className="text-xs leading-relaxed text-ink-muted">
          水準そのものではなく変化どうしのピアソン相関係数 r（と件数
          n）です。日次どうしは日次変化、建玉・CP-ANX-W
          が絡む組は火曜基準の週次変化、月次系列（マンション価格指数・景気ウォッチャー・CPI）が絡む組は各月の最終観測値にそろえた月次変化、降水量は量そのもので計算しています。p
          は t 検定（両側）です。相関は因果ではありません。
        </p>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[760px] border-collapse text-xs">
          <thead>
            <tr className="border-b border-theme-border">
              <th
                scope="col"
                className="p-2 text-left font-semibold text-ink-muted"
              >
                系列
              </th>
              {series.map((col) => (
                <th
                  key={`col-${col.id}`}
                  scope="col"
                  className="p-2 text-center font-semibold text-ink-muted"
                >
                  {col.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-theme-border/60">
            {series.map((rowDef, i) => {
              const rowFailed = failedIds.has(rowDef.id);
              return (
                <tr key={`row-${rowDef.id}`}>
                  <th
                    scope="row"
                    className="whitespace-nowrap p-2 text-left font-semibold"
                  >
                    {rowDef.label}
                  </th>
                  {series.map((colDef, j) => {
                    if (i === j) {
                      return (
                        <td
                          key={`cell-${i}-${j}`}
                          className="p-2 text-center text-ink-muted"
                        >
                          —
                        </td>
                      );
                    }

                    const colFailed = failedIds.has(colDef.id);
                    if (rowFailed || colFailed) {
                      return (
                        <td
                          key={`cell-${i}-${j}`}
                          className="p-2 text-center text-ink-muted opacity-60"
                        >
                          <div>—</div>
                          <div className="text-xs">取得できませんでした</div>
                        </td>
                      );
                    }

                    const cell = matrix[i]?.[j];
                    if (!cell || cell.r === null) {
                      const basisPrefix =
                        cell?.basis === "monthly" ? "月次・" : "";
                      return (
                        <td
                          key={`cell-${i}-${j}`}
                          className="p-2 text-center text-ink-muted opacity-60"
                        >
                          <div>—</div>
                          <div className="text-xs">
                            件数不足（{basisPrefix}n={cell?.n ?? 0}）
                          </div>
                        </td>
                      );
                    }

                    return (
                      <td
                        key={`cell-${i}-${j}`}
                        style={cellBgStyle(cell.r)}
                        className={`p-2 text-center tabular-nums ${
                          cell.significant ? "font-semibold" : "opacity-40"
                        }`}
                      >
                        <div>{formatSignedR(cell.r)}</div>
                        <div className="text-xs text-ink-muted">n={cell.n}</div>
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="space-y-1 text-xs leading-relaxed text-ink-muted">
        <p>
          色の見方：正の相関（＋）は金、負の相関（−）は紺で、|r|
          が大きいほど濃くしています。p ≥ 0.05
          の組は有意でない目安として薄く表示しています。
        </p>
        <p>
          多数の組を同時に並べているため、偶然に p &lt; 0.05
          となる組が出やすくなります。相関は因果ではありません。
        </p>
      </div>
    </div>
  );
}
