import {
  THERMO_INSUFFICIENT_LABEL,
  thermoColor,
  type ThermometerResult,
} from "@/lib/bunseki/thermo";

export type ThermoZone = "cold" | "normal" | "hot";

export interface ThermometerGaugeProps {
  readonly thermometer: ThermometerResult | null;
  /** 入力系列が全く取得できなかった場合 true（「取得できませんでした」）、それ以外の null は「例が少ない」 */
  readonly failed?: boolean;
}

const SVG_W = 38;
const SVG_H = 64;
const TUBE_X = 6;
const TUBE_W = 7;
const TUBE_TOP_Y = 4;
const TUBE_BOTTOM_Y = 46;
const TUBE_SPAN = TUBE_BOTTOM_Y - TUBE_TOP_Y; // 42
const LIQUID_X = 7.3;
const LIQUID_W = 4.4;
const BULB_CX = 9.5;
const BULB_CY = 54;
const BULB_OUTER_R = 8;
const BULB_INNER_R = 6.2;

const BORDER_STROKE = "color-mix(in srgb, var(--wg-ink) 38%, transparent)";
const TICK_BOUNDARY_STROKE =
  "color-mix(in srgb, var(--wg-ink) 45%, transparent)";
const TICK_MID_STROKE = "color-mix(in srgb, var(--wg-ink) 26%, transparent)";
const EMPTY_FILL = "color-mix(in srgb, var(--wg-ink-muted) 32%, transparent)";
const GOLD_ACCENT = "var(--wg-gold, #8a6216)";

// 目盛り 3 本（下 20% 境界・中 50%・上 80% 境界）
const TICK_LEVELS = [0.2, 0.5, 0.8] as const;

const ZONE_TIERS: readonly {
  readonly zone: ThermoZone;
  readonly label: string;
}[] = [
  { zone: "hot", label: "熱い" },
  { zone: "normal", label: "ふつう" },
  { zone: "cold", label: "冷えている" },
];

export function resolveThermoZone(percentile: number): ThermoZone {
  if (percentile <= 20) return "cold";
  if (percentile >= 80) return "hot";
  return "normal";
}

export function ThermometerGauge({
  thermometer,
  failed = false,
}: ThermometerGaugeProps) {
  const hasValue = thermometer !== null;
  const clampedLevel = hasValue
    ? Math.max(0, Math.min(1, thermometer.latest.level))
    : 0;
  const activeZone: ThermoZone | null = hasValue
    ? resolveThermoZone(thermometer.latest.percentile)
    : null;
  const fillColor = hasValue ? thermoColor(clampedLevel) : EMPTY_FILL;

  const liquidTopY = TUBE_BOTTOM_Y - clampedLevel * TUBE_SPAN;
  const liquidHeight = Math.max(2, TUBE_BOTTOM_Y - liquidTopY + 5);
  const markerTextY = Math.max(7, Math.min(TUBE_BOTTOM_Y - 1, liquidTopY));
  const trianglePoints = `${(TUBE_X + TUBE_W + 1.2).toFixed(1)},${liquidTopY.toFixed(1)} ${(TUBE_X + TUBE_W + 4.6).toFixed(1)},${(liquidTopY - 2.6).toFixed(1)} ${(TUBE_X + TUBE_W + 4.6).toFixed(1)},${(liquidTopY + 2.6).toFixed(1)}`;

  const statusWord = hasValue
    ? thermometer.latest.word
    : failed
      ? "取得できませんでした"
      : THERMO_INSUFFICIENT_LABEL;

  const percentileText = hasValue
    ? `分位 ${Math.round(thermometer.latest.percentile)}%`
    : null;

  const contributorLine = hasValue
    ? thermometer.contributors
        .slice(0, 2)
        .map((c) => c.phrase)
        .join("・")
    : null;

  return (
    <div
      data-thermo-gauge="true"
      data-thermo-state={hasValue ? "ok" : failed ? "failed" : "insufficient"}
      data-thermo-level={hasValue ? clampedLevel.toFixed(3) : ""}
      data-thermo-zone={activeZone ?? ""}
      className="flex min-w-0 items-center gap-2.5 rounded-lg border border-theme-border/70 bg-theme-subtle/55 px-2 py-0.5"
    >
      {/* 3段の目盛りラベル（上：熱い ≥80%／中：ふつう 20〜80%／下：冷えている ≤20%） */}
      <div
        aria-hidden="true"
        className="flex h-[64px] shrink-0 flex-col justify-between pb-[6px] pt-[2px] text-right leading-none"
      >
        {ZONE_TIERS.map((tier) => {
          const isActive = activeZone === tier.zone;
          return (
            <span
              key={tier.zone}
              data-thermo-zone-label={tier.zone}
              data-thermo-zone-active={isActive ? "true" : "false"}
              className={
                isActive
                  ? "whitespace-nowrap text-[10px] font-bold leading-none text-[var(--wg-gold)]"
                  : "whitespace-nowrap text-[10px] font-normal leading-none text-ink-muted/50"
              }
            >
              {tier.label}
            </span>
          );
        })}
      </div>

      {/* 温度計 SVG（高さ 64px × 幅 38px：球部＋管＋液面＋境界目盛り＋いま印） */}
      <svg
        width={SVG_W}
        height={SVG_H}
        viewBox={`0 0 ${SVG_W} ${SVG_H}`}
        role="img"
        aria-label={`全体の温度：${statusWord}${percentileText ? `（${percentileText}）` : ""}`}
        data-thermo-svg="true"
        // 「いま」の字が右端で切れたり、右の区切り線に触れたりしないよう、
        // はみ出しを切らず、右の文との間を広げてある（幅は 38px のまま）
        overflow="visible"
        className="h-[64px] w-[38px] shrink-0"
      >
        {/* 目盛り線（20% / 50% / 80%） */}
        {TICK_LEVELS.map((lv) => {
          const ty = (TUBE_BOTTOM_Y - lv * TUBE_SPAN).toFixed(1);
          const isBoundary = lv === 0.2 || lv === 0.8;
          return (
            <line
              key={lv}
              data-thermo-tick="true"
              x1={isBoundary ? 0.5 : 2}
              y1={ty}
              x2={TUBE_X - 1}
              y2={ty}
              stroke={isBoundary ? TICK_BOUNDARY_STROKE : TICK_MID_STROKE}
              strokeWidth={isBoundary ? 1 : 0.8}
              strokeLinecap="round"
            />
          );
        })}

        {/* 管と球部の外枠 */}
        <rect
          x={TUBE_X}
          y={TUBE_TOP_Y - 1}
          width={TUBE_W}
          height={TUBE_SPAN + 5}
          rx={TUBE_W / 2}
          fill="var(--wg-surface, #ffffff)"
          stroke={BORDER_STROKE}
          strokeWidth={1.2}
        />
        <circle
          cx={BULB_CX}
          cy={BULB_CY}
          r={BULB_OUTER_R}
          fill="var(--wg-surface, #ffffff)"
          stroke={BORDER_STROKE}
          strokeWidth={1.2}
        />
        {/* 管と球部のつなぎ目の枠線を隠す背景 */}
        <rect
          x={TUBE_X + 0.7}
          y={TUBE_BOTTOM_Y - 2}
          width={TUBE_W - 1.4}
          height={6}
          fill="var(--wg-surface, #ffffff)"
        />

        {/* 液面（管の部分と球部：高さ=level、色=thermoColor(level)） */}
        {hasValue && (
          <rect
            data-thermo-liquid="true"
            x={LIQUID_X}
            y={liquidTopY.toFixed(2)}
            width={LIQUID_W}
            height={liquidHeight.toFixed(2)}
            rx={LIQUID_W / 2}
            fill={fillColor}
          />
        )}
        <circle
          data-thermo-bulb="true"
          cx={BULB_CX}
          cy={BULB_CY}
          r={BULB_INNER_R}
          fill={fillColor}
        />

        {/* 液面の位置を示す三角印と「いま」（10px） */}
        {hasValue && (
          <g data-thermo-marker="true">
            <polygon points={trianglePoints} fill={GOLD_ACCENT} />
            <text
              x={TUBE_X + TUBE_W + 4.8}
              y={markerTextY.toFixed(1)}
              fontSize={10}
              fontWeight={700}
              dominantBaseline="central"
              fill={GOLD_ACCENT}
            >
              いま
            </text>
          </g>
        )}
      </svg>

      {/* 右側：今の言葉・分位・構成要因・構成↓リンク */}
      <div className="min-w-0 flex-1 border-l border-theme-border/60 pl-2 leading-tight">
        <div className="flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5">
          <span
            className={`whitespace-nowrap text-[11px] font-bold ${hasValue ? "text-ink" : "text-ink-muted"}`}
          >
            全体の温度：{statusWord}
          </span>
          <a
            href="#thermometer"
            className="shrink-0 whitespace-nowrap text-[10px] font-medium text-accent hover:underline"
          >
            構成↓
          </a>
        </div>
        {percentileText && (
          <div
            data-thermo-percentile="true"
            className="mt-0.5 text-[10px] font-medium tabular-nums text-[var(--wg-gold)]"
          >
            {percentileText}
          </div>
        )}
        {contributorLine && (
          <div
            data-thermo-contributors="true"
            className="mt-0.5 truncate text-[10px] text-ink-muted"
            title={contributorLine}
          >
            {contributorLine}
          </div>
        )}
      </div>
    </div>
  );
}
