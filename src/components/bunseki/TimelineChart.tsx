import type { CalendarEventDay } from "@/lib/bunseki/calendarEvents";
import type { DatePoint } from "@/lib/bunseki/correlation";
import { DATE_ALIGNMENT_NOTE } from "@/lib/bunseki/eventComparison";
import {
  NORMALIZATION_NOTE,
  RANGES,
  TIMELINE_SERIES,
  zScores,
  type RangeKey,
  type TimelineSeriesDef,
  type TimelineSeriesId,
} from "@/lib/bunseki/timeline";
import {
  buildBands,
  buildSetsuiriLines,
  buildXTicks,
  dateToX,
  frequencyLabel,
  LANE_GAP,
  LANE_HEIGHT,
  maxGapDaysForFrequency,
  PANEL_GAP,
  PLOT_LEFT,
  PLOT_RIGHT,
  PLOT_WIDTH,
  SERIES_STYLES,
  shouldDrawPoints,
  splitByGap,
  SUB_PANEL_HEIGHT,
  SVG_WIDTH,
  TOP_HEADER_HEIGHT,
  valueToY,
  X_AXIS_HEIGHT,
  Z_PANEL_HEIGHT,
  type PolylinePoint,
} from "@/lib/bunseki/timelineLayout";

export interface TimelineSeriesData {
  readonly def: TimelineSeriesDef;
  readonly ok: boolean;
  readonly points: readonly DatePoint[];
}

interface TimelineChartProps {
  range: RangeKey;
  from: string;
  to: string;
  selected: readonly TimelineSeriesId[];
  seriesById: Record<TimelineSeriesId, TimelineSeriesData>;
  calendar: readonly CalendarEventDay[];
  rainDates: ReadonlySet<string>;
  weatherMissingMonths: readonly string[];
  weatherFailed: boolean;
}

const Z_MIN = -3.2;
const Z_MAX = 3.2;
const Z_GUIDES = [-3, 0, 3] as const;

function formatCompact(v: number): string {
  if (Math.abs(v) >= 100) return v.toFixed(0);
  if (Math.abs(v) >= 10) return v.toFixed(1);
  return v.toFixed(2);
}

function pointsAttr(pts: readonly PolylinePoint[]): string {
  return pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");
}

interface EventLaneDef {
  readonly id: string;
  readonly label: string;
  readonly gold?: boolean;
  readonly dates: readonly { date: string; text?: string }[];
}

export function TimelineChart({
  range,
  from,
  to,
  selected,
  seriesById,
  calendar,
  rainDates,
  weatherMissingMonths,
  weatherFailed,
}: TimelineChartProps) {
  const selectedSeries = selected.map((id) => seriesById[id]);

  const bands = buildBands(calendar, from, to);
  const setsuiriLines = buildSetsuiriLines(calendar, from, to);
  const xTicks = buildXTicks(range, from, to);

  const zPanelTop = TOP_HEADER_HEIGHT;
  const subStartTop = zPanelTop + Z_PANEL_HEIGHT + PANEL_GAP;
  const subStep = SUB_PANEL_HEIGHT + PANEL_GAP;
  const lanesStartTop = subStartTop + selectedSeries.length * subStep + 6;

  const lanes: EventLaneDef[] = [
    {
      id: "ichiryu",
      label: "一粒万倍日",
      dates: calendar.filter((d) => d.ichiryu).map((d) => ({ date: d.date })),
    },
    {
      id: "tensha",
      label: "天赦日",
      gold: true,
      dates: calendar.filter((d) => d.tensha).map((d) => ({ date: d.date })),
    },
    {
      id: "taian",
      label: "大安",
      dates: calendar.filter((d) => d.taian).map((d) => ({ date: d.date })),
    },
    {
      id: "solarTerm",
      label: "二十四節気",
      dates: calendar
        .filter((d) => d.solarTerm !== null)
        .map((d) => ({ date: d.date, text: d.solarTerm ?? undefined })),
    },
    {
      id: "turnOfMonth",
      label: "月末月初",
      dates: calendar
        .filter((d) => d.turnOfMonth)
        .map((d) => ({ date: d.date })),
    },
    {
      id: "sqWeek",
      label: "SQ週",
      dates: calendar.filter((d) => d.sqWeek).map((d) => ({ date: d.date })),
    },
    {
      id: "rain",
      label: "雨の日(1mm+)",
      dates: weatherFailed
        ? []
        : calendar
            .filter((d) => rainDates.has(d.date))
            .map((d) => ({ date: d.date })),
    },
  ];

  const lanesTotalHeight = lanes.length * (LANE_HEIGHT + LANE_GAP);
  const xAxisTop = lanesStartTop + lanesTotalHeight + 6;
  const totalHeight = xAxisTop + X_AXIS_HEIGHT;
  const plotBottom = lanesStartTop + lanesTotalHeight;

  const ariaLabel = `同じ時間軸で重ねた時系列グラフ（${RANGES[range].label}：${from}〜${to}、選択系列：${selectedSeries.map((s) => s.def.label).join("・")}）`;

  return (
    <div className="space-y-4">
      <div className="overflow-x-auto rounded-xl border border-theme-border bg-theme-subtle/40 p-2">
        <svg
          viewBox={`0 0 ${SVG_WIDTH} ${totalHeight}`}
          role="img"
          aria-label={ariaLabel}
          className="h-auto w-full min-w-[680px]"
        >
          <title>{ariaLabel}</title>

          {/* 背景の帯（全パネル貫通） */}
          <g aria-hidden="true">
            {bands.map((b) => {
              let fillClass = "text-ink-muted";
              let opacity = 0.06;
              if (b.kind === "yearEndRally") {
                fillClass = "text-theme-gold";
                opacity = 0.14;
              } else if (b.kind === "majorSq") {
                fillClass = "text-accent";
                opacity = 0.16;
              } else if (b.kind === "sqWeek") {
                fillClass = "text-accent";
                opacity = 0.08;
              } else if (b.kind === "sellInMay") {
                fillClass = "text-ink-muted";
                opacity = 0.05;
              }
              return (
                <rect
                  key={`${b.kind}-${b.startDate}`}
                  x={b.x}
                  y={zPanelTop}
                  width={b.width}
                  height={plotBottom - zPanelTop}
                  fill="currentColor"
                  fillOpacity={opacity}
                  className={fillClass}
                />
              );
            })}
          </g>

          {/* 節入りの縦補助線（全パネル貫通） */}
          <g aria-hidden="true">
            {setsuiriLines.map((line) => (
              <g key={`setsuiri-${line.date}`}>
                <line
                  x1={line.x}
                  x2={line.x}
                  y1={zPanelTop}
                  y2={plotBottom}
                  stroke="currentColor"
                  strokeOpacity={0.28}
                  strokeWidth={1}
                  strokeDasharray="2 3"
                  className="text-ink-muted"
                />
                {range === "3m" && (
                  <text
                    x={line.x + 2}
                    y={TOP_HEADER_HEIGHT - 6}
                    fontSize={9}
                    fill="currentColor"
                    className="text-ink-muted"
                  >
                    {line.name}
                  </text>
                )}
              </g>
            ))}
          </g>

          {/* 上段：z スコアの重ね描きパネル */}
          <g>
            <title>
              選択した系列を期間内の z スコア（平均0・標準偏差1）で重ねたパネル
            </title>
            <rect
              x={PLOT_LEFT}
              y={zPanelTop}
              width={PLOT_WIDTH}
              height={Z_PANEL_HEIGHT}
              fill="none"
              stroke="currentColor"
              strokeOpacity={0.22}
              className="text-ink-muted"
            />
            <text
              x={PLOT_LEFT - 8}
              y={zPanelTop + 14}
              textAnchor="end"
              fontSize={10}
              fontWeight="600"
              fill="currentColor"
              className="text-ink-muted"
            >
              zスコア重ね描き
            </text>
            {Z_GUIDES.map((zv) => {
              const y = valueToY(
                zv,
                Z_MIN,
                Z_MAX,
                zPanelTop,
                Z_PANEL_HEIGHT,
                10,
              );
              return (
                <g key={`z-guide-${zv}`}>
                  <line
                    x1={PLOT_LEFT}
                    x2={PLOT_RIGHT}
                    y1={y}
                    y2={y}
                    stroke="currentColor"
                    strokeOpacity={zv === 0 ? 0.45 : 0.22}
                    strokeWidth={zv === 0 ? 1.1 : 0.9}
                    strokeDasharray={zv === 0 ? "4 3" : "2 3"}
                    className="text-ink-muted"
                  />
                  <text
                    x={PLOT_LEFT - 8}
                    y={y + 3}
                    textAnchor="end"
                    fontSize={9}
                    fill="currentColor"
                    className="text-ink-muted"
                  >
                    {zv > 0 ? `+${zv}` : zv === 0 ? "0" : `${zv}`}
                  </text>
                </g>
              );
            })}

            {selectedSeries.map((s) => {
              if (!s.ok || s.points.length < 2) return null;
              const zs = zScores(s.points);
              if (zs.length < 2) return null;
              const style = SERIES_STYLES[s.def.id];
              const maxGap = maxGapDaysForFrequency(s.def.frequency);
              const pts: PolylinePoint[] = zs.map((p) => ({
                date: p.date,
                value: p.z,
                x: dateToX(p.date, from, to),
                y: valueToY(p.z, Z_MIN, Z_MAX, zPanelTop, Z_PANEL_HEIGHT, 10),
              }));
              const segments = splitByGap(pts, maxGap);
              return (
                <g key={`z-${s.def.id}`} className={style.strokeClass}>
                  {segments.map((seg, idx) =>
                    seg.length >= 2 ? (
                      <polyline
                        key={`z-seg-${s.def.id}-${idx}`}
                        points={pointsAttr(seg)}
                        fill="none"
                        stroke="currentColor"
                        strokeOpacity={style.strokeOpacity}
                        strokeWidth={style.strokeWidth}
                        strokeDasharray={style.dashArray}
                        strokeLinejoin="round"
                        strokeLinecap="round"
                      />
                    ) : null,
                  )}
                  {shouldDrawPoints(s.def.frequency) &&
                    pts.map((p) => (
                      <circle
                        key={`z-dot-${s.def.id}-${p.date}`}
                        cx={p.x}
                        cy={p.y}
                        r={2.2}
                        fill="currentColor"
                        fillOpacity={style.strokeOpacity}
                      />
                    ))}
                </g>
              );
            })}
          </g>

          {/* 中段：各系列の元の単位の水準パネル */}
          {selectedSeries.map((s, idx) => {
            const top = subStartTop + idx * subStep;
            const style = SERIES_STYLES[s.def.id];

            if (!s.ok || s.points.length === 0) {
              return (
                <g key={`sub-${s.def.id}`}>
                  <title>{`${s.def.label}：取得できませんでした`}</title>
                  <rect
                    x={PLOT_LEFT}
                    y={top}
                    width={PLOT_WIDTH}
                    height={SUB_PANEL_HEIGHT}
                    fill="none"
                    stroke="currentColor"
                    strokeOpacity={0.2}
                    className="text-ink-muted"
                  />
                  <text
                    x={PLOT_LEFT - 8}
                    y={top + 16}
                    textAnchor="end"
                    fontSize={10}
                    fontWeight="600"
                    fill="currentColor"
                    className={style.strokeClass}
                  >
                    {s.def.label}
                  </text>
                  <text
                    x={PLOT_LEFT + PLOT_WIDTH / 2}
                    y={top + SUB_PANEL_HEIGHT / 2 + 4}
                    textAnchor="middle"
                    fontSize={11}
                    fill="currentColor"
                    className="text-ink-muted"
                  >
                    取得できませんでした
                  </text>
                </g>
              );
            }

            let minVal = Infinity;
            let maxVal = -Infinity;
            for (const p of s.points) {
              if (p.value < minVal) minVal = p.value;
              if (p.value > maxVal) maxVal = p.value;
            }
            const maxGap = maxGapDaysForFrequency(s.def.frequency);
            const pts: PolylinePoint[] = s.points.map((p) => ({
              date: p.date,
              value: p.value,
              x: dateToX(p.date, from, to),
              y: valueToY(p.value, minVal, maxVal, top, SUB_PANEL_HEIGHT, 7),
            }));
            const segments = splitByGap(pts, maxGap);

            return (
              <g key={`sub-${s.def.id}`}>
                <title>
                  {`${s.def.label}（${s.def.unit}）：最小 ${formatCompact(minVal)} / 最大 ${formatCompact(maxVal)}`}
                </title>
                <rect
                  x={PLOT_LEFT}
                  y={top}
                  width={PLOT_WIDTH}
                  height={SUB_PANEL_HEIGHT}
                  fill="none"
                  stroke="currentColor"
                  strokeOpacity={0.2}
                  className="text-ink-muted"
                />
                <text
                  x={PLOT_LEFT - 8}
                  y={top + 14}
                  textAnchor="end"
                  fontSize={10}
                  fontWeight="600"
                  fill="currentColor"
                  className={style.strokeClass}
                >
                  {s.def.label}
                </text>
                <text
                  x={PLOT_LEFT - 8}
                  y={top + 28}
                  textAnchor="end"
                  fontSize={9}
                  fill="currentColor"
                  className="text-ink-muted"
                >
                  {formatCompact(maxVal)}
                  {s.def.unit}
                </text>
                <text
                  x={PLOT_LEFT - 8}
                  y={top + SUB_PANEL_HEIGHT - 5}
                  textAnchor="end"
                  fontSize={9}
                  fill="currentColor"
                  className="text-ink-muted"
                >
                  {formatCompact(minVal)}
                  {s.def.unit}
                </text>

                <g className={style.strokeClass}>
                  {segments.map((seg, segIdx) =>
                    seg.length >= 2 ? (
                      <polyline
                        key={`sub-seg-${s.def.id}-${segIdx}`}
                        points={pointsAttr(seg)}
                        fill="none"
                        stroke="currentColor"
                        strokeOpacity={style.strokeOpacity}
                        strokeWidth={style.strokeWidth}
                        strokeDasharray={style.dashArray}
                        strokeLinejoin="round"
                        strokeLinecap="round"
                      />
                    ) : null,
                  )}
                  {shouldDrawPoints(s.def.frequency) &&
                    pts.map((p) => (
                      <circle
                        key={`sub-dot-${s.def.id}-${p.date}`}
                        cx={p.x}
                        cy={p.y}
                        r={2}
                        fill="currentColor"
                        fillOpacity={style.strokeOpacity}
                      />
                    ))}
                </g>
              </g>
            );
          })}

          {/* 最下段：暦・イベントのレーン */}
          <g>
            <title>暦・アノマリー・雨の日のイベントレーン</title>
            {lanes.map((lane, idx) => {
              const y = lanesStartTop + idx * (LANE_HEIGHT + LANE_GAP);
              return (
                <g key={`lane-${lane.id}`}>
                  <line
                    x1={PLOT_LEFT}
                    x2={PLOT_RIGHT}
                    y1={y + LANE_HEIGHT}
                    y2={y + LANE_HEIGHT}
                    stroke="currentColor"
                    strokeOpacity={0.14}
                    className="text-ink-muted"
                  />
                  <text
                    x={PLOT_LEFT - 8}
                    y={y + LANE_HEIGHT - 3}
                    textAnchor="end"
                    fontSize={9}
                    fill="currentColor"
                    className={
                      lane.gold
                        ? "text-theme-gold font-semibold"
                        : "text-ink-muted"
                    }
                  >
                    {lane.label}
                  </text>
                  {lane.id === "rain" && weatherFailed ? (
                    <text
                      x={PLOT_LEFT + 6}
                      y={y + LANE_HEIGHT - 3}
                      fontSize={9}
                      fill="currentColor"
                      className="text-ink-muted"
                    >
                      取得できませんでした
                    </text>
                  ) : (
                    lane.dates.map((item) => {
                      const x = dateToX(item.date, from, to);
                      return (
                        <g key={`${lane.id}-${item.date}`}>
                          <rect
                            x={x - 1}
                            y={y + 2}
                            width={lane.gold ? 3 : 2}
                            height={LANE_HEIGHT - 4}
                            rx={0.5}
                            fill="currentColor"
                            fillOpacity={lane.gold ? 0.95 : 0.65}
                            className={
                              lane.gold ? "text-theme-gold" : "text-accent"
                            }
                          />
                          {lane.id === "solarTerm" &&
                            range === "3m" &&
                            item.text && (
                              <text
                                x={x + 3}
                                y={y + LANE_HEIGHT - 3}
                                fontSize={8.5}
                                fill="currentColor"
                                className="text-ink-muted"
                              >
                                {item.text}
                              </text>
                            )}
                        </g>
                      );
                    })
                  )}
                </g>
              );
            })}
          </g>

          {/* X 軸目盛り */}
          <g>
            {xTicks.map((tick) => (
              <g key={`xtick-${tick.date}`}>
                <line
                  x1={tick.x}
                  x2={tick.x}
                  y1={plotBottom}
                  y2={plotBottom + 4}
                  stroke="currentColor"
                  strokeOpacity={0.45}
                  className="text-ink-muted"
                />
                <text
                  x={tick.x}
                  y={xAxisTop + 12}
                  textAnchor="middle"
                  fontSize={10}
                  fill="currentColor"
                  className="text-ink-muted"
                >
                  {tick.label}
                </text>
              </g>
            ))}
          </g>
        </svg>
      </div>

      {/* 凡例 */}
      <div className="space-y-2 rounded-xl border border-theme-border bg-theme-subtle/40 p-4 text-xs">
        <p className="font-semibold">凡例（線種・単位・出典）</p>
        <ul className="grid grid-cols-1 gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
          {TIMELINE_SERIES.filter((def) => selected.includes(def.id)).map(
            (def) => {
              const style = SERIES_STYLES[def.id];
              return (
                <li
                  key={`legend-${def.id}`}
                  className="flex items-center gap-2 text-ink-muted"
                >
                  <span className={`font-semibold ${style.strokeClass}`}>
                    {def.label}
                  </span>
                  <span>
                    （{style.swatchLabel}・{def.unit}・
                    {frequencyLabel(def.frequency)}）
                  </span>
                </li>
              );
            },
          )}
        </ul>
        <p className="text-ink-muted">
          背景帯：金＝年末ラリー期間、紺（濃）＝メジャーSQ週、紺（薄）＝通常SQ週、灰（ごく薄）＝5〜10月（Sell
          in May 区間）。縦の破線＝節入り（月盤の方位が切り替わる節目）。
        </p>
      </div>

      {/* 注記 */}
      <div className="space-y-1.5 text-xs leading-relaxed text-ink-muted">
        <p>{NORMALIZATION_NOTE}</p>
        <p>
          別案（期間の最初を100にした重ね描きのみ）も検討しましたが、気温・降水・金利・建玉比率は
          0
          や負の値を取り比率が意味を持たないため、zスコアの重ね描きと元の単位の縦並びグラフを併用しています。
        </p>
        <p>{DATE_ALIGNMENT_NOTE}</p>
        <p>
          天気は名古屋の観測値（気象庁「過去の気象データ検索」）。表示期間によって件数が変わり、3か月表示は件数が少ないため偶然の揺らぎが大きく出ます。
        </p>
        {weatherMissingMonths.length > 0 && (
          <p className="font-medium text-theme-gold">
            天気データの一部（{weatherMissingMonths.join("、")}
            ）はこの月は取得できませんでした。
          </p>
        )}
      </div>
    </div>
  );
}
