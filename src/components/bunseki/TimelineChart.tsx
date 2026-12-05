import { ASTRO_COVERAGE_NOTE } from "@/lib/bunseki/astroCalendar";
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
  readonly style?:
    | "accent"
    | "gold"
    | "muted"
    | "moon-full"
    | "moon-new"
    | "eclipse";
  readonly dates: readonly { date: string; text?: string }[];
}

interface EventLaneGroup {
  readonly id: string;
  readonly title: string;
  readonly lanes: readonly EventLaneDef[];
}

const LANE_GROUP_HEADER_HEIGHT = 13;
const LANE_GROUP_GAP = 4;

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

  const laneGroups: EventLaneGroup[] = [
    {
      id: "koyomi",
      title: "暦（占い上の目安）",
      lanes: [
        {
          id: "ichiryu",
          label: "一粒万倍日",
          style: "accent",
          dates: calendar
            .filter((d) => d.ichiryu)
            .map((d) => ({ date: d.date })),
        },
        {
          id: "tensha",
          label: "天赦日",
          style: "gold",
          dates: calendar
            .filter((d) => d.tensha)
            .map((d) => ({ date: d.date })),
        },
        {
          id: "taian",
          label: "大安",
          style: "accent",
          dates: calendar.filter((d) => d.taian).map((d) => ({ date: d.date })),
        },
        {
          id: "doyou",
          label: "土用",
          style: "muted",
          dates: calendar.filter((d) => d.doyou).map((d) => ({ date: d.date })),
        },
        {
          id: "solarTerm",
          label: "二十四節気",
          style: "accent",
          dates: calendar
            .filter((d) => d.solarTerm !== null)
            .map((d) => ({ date: d.date, text: d.solarTerm ?? undefined })),
        },
      ],
    },
    {
      id: "astro",
      title: "天文（計算の事実）",
      lanes: [
        {
          id: "fullMoon",
          label: "満月",
          style: "moon-full",
          dates: calendar
            .filter((d) => d.fullMoon)
            .map((d) => ({ date: d.date })),
        },
        {
          id: "newMoon",
          label: "新月",
          style: "moon-new",
          dates: calendar
            .filter((d) => d.newMoon)
            .map((d) => ({ date: d.date })),
        },
        {
          id: "eclipse",
          label: "日食・月食",
          style: "eclipse",
          dates: calendar
            .filter((d) => d.eclipse !== null)
            .map((d) => ({ date: d.date, text: d.eclipse ?? undefined })),
        },
      ],
    },
    {
      id: "anomaly",
      title: "アノマリー",
      lanes: [
        {
          id: "turnOfMonth",
          label: "月末月初",
          style: "accent",
          dates: calendar
            .filter((d) => d.turnOfMonth)
            .map((d) => ({ date: d.date })),
        },
        {
          id: "sqWeek",
          label: "SQ週",
          style: "accent",
          dates: calendar
            .filter((d) => d.sqWeek)
            .map((d) => ({ date: d.date })),
        },
      ],
    },
    {
      id: "weather",
      title: "天気",
      lanes: [
        {
          id: "rain",
          label: "雨の日(1mm+)",
          style: "accent",
          dates: weatherFailed
            ? []
            : calendar
                .filter((d) => rainDates.has(d.date))
                .map((d) => ({ date: d.date })),
        },
      ],
    },
  ];

  type PositionedLaneRow =
    | {
        readonly kind: "group";
        readonly id: string;
        readonly title: string;
        readonly y: number;
      }
    | {
        readonly kind: "lane";
        readonly lane: EventLaneDef;
        readonly y: number;
      };

  const laneRows: PositionedLaneRow[] = [];
  let cursorY = lanesStartTop;
  for (let gIdx = 0; gIdx < laneGroups.length; gIdx++) {
    const group = laneGroups[gIdx];
    if (gIdx > 0) cursorY += LANE_GROUP_GAP;
    laneRows.push({
      kind: "group",
      id: group.id,
      title: group.title,
      y: cursorY,
    });
    cursorY += LANE_GROUP_HEADER_HEIGHT;
    for (const lane of group.lanes) {
      laneRows.push({ kind: "lane", lane, y: cursorY });
      cursorY += LANE_HEIGHT + LANE_GAP;
    }
  }

  const plotBottom = cursorY;
  const xAxisTop = plotBottom + 6;
  const totalHeight = xAxisTop + X_AXIS_HEIGHT;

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
              if (b.kind === "mercuryRetro") {
                return (
                  <rect
                    key={`${b.kind}-${b.startDate}`}
                    x={b.x}
                    y={zPanelTop}
                    width={b.width}
                    height={plotBottom - zPanelTop}
                    fill="currentColor"
                    fillOpacity={0.07}
                    stroke="currentColor"
                    strokeOpacity={0.45}
                    strokeWidth={0.9}
                    strokeDasharray="3 2"
                    className="text-ink-muted"
                  />
                );
              }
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

          {/* 最下段：暦・天文・アノマリー・天気のレーン */}
          <g>
            <title>暦・天文・アノマリー・天気のイベントレーン</title>
            {laneRows.map((row) => {
              if (row.kind === "group") {
                return (
                  <g key={`lane-group-${row.id}`}>
                    <line
                      x1={PLOT_LEFT}
                      x2={PLOT_RIGHT}
                      y1={row.y + LANE_GROUP_HEADER_HEIGHT - 1}
                      y2={row.y + LANE_GROUP_HEADER_HEIGHT - 1}
                      stroke="currentColor"
                      strokeOpacity={0.25}
                      className="text-ink-muted"
                    />
                    <text
                      x={PLOT_LEFT - 8}
                      y={row.y + LANE_GROUP_HEADER_HEIGHT - 3}
                      textAnchor="end"
                      fontSize={9}
                      fontWeight="700"
                      fill="currentColor"
                      className="text-accent"
                    >
                      {row.title}
                    </text>
                  </g>
                );
              }
              const { lane, y } = row;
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
                      lane.style === "gold"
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
                      const cy = y + LANE_HEIGHT / 2;
                      return (
                        <g key={`${lane.id}-${item.date}`}>
                          {lane.style === "moon-full" ? (
                            <circle
                              cx={x}
                              cy={cy}
                              r={3}
                              fill="currentColor"
                              fillOpacity={0.9}
                              className="text-theme-gold"
                            />
                          ) : lane.style === "moon-new" ? (
                            <circle
                              cx={x}
                              cy={cy}
                              r={2.8}
                              fill="none"
                              stroke="currentColor"
                              strokeWidth={1.2}
                              className="text-accent"
                            />
                          ) : lane.style === "eclipse" ? (
                            <>
                              <polygon
                                points={`${x},${cy - 3.5} ${x + 3.5},${cy} ${x},${cy + 3.5} ${x - 3.5},${cy}`}
                                fill="currentColor"
                                fillOpacity={0.9}
                                className="text-theme-gold"
                              />
                              {item.text && (
                                <text
                                  x={x + 5}
                                  y={y + LANE_HEIGHT - 3}
                                  fontSize={8.5}
                                  fill="currentColor"
                                  className="text-ink-muted"
                                >
                                  {item.text}
                                </text>
                              )}
                            </>
                          ) : (
                            <rect
                              x={x - 1}
                              y={y + 2}
                              width={lane.style === "gold" ? 3 : 2}
                              height={LANE_HEIGHT - 4}
                              rx={0.5}
                              fill="currentColor"
                              fillOpacity={
                                lane.style === "gold"
                                  ? 0.95
                                  : lane.style === "muted"
                                    ? 0.45
                                    : 0.65
                              }
                              className={
                                lane.style === "gold"
                                  ? "text-theme-gold"
                                  : lane.style === "muted"
                                    ? "text-ink-muted"
                                    : "text-accent"
                              }
                            />
                          )}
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
          in May
          区間）、灰の破線枠＝水星逆行（天文の事実：見かけの逆行）。縦の破線＝節入り。天文レーン：金●＝満月、紺○＝新月、金◆＝日食・月食（2025年以降のみ表示）。
        </p>
      </div>

      {/* 注記 */}
      <div className="space-y-1 text-xs leading-relaxed text-ink-muted">
        <p>{NORMALIZATION_NOTE}</p>
        <p>{DATE_ALIGNMENT_NOTE}</p>
        <p>{ASTRO_COVERAGE_NOTE}</p>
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
