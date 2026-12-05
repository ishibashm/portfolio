import {
  THERMO_INSUFFICIENT_LABEL,
  thermoColor,
  type ThermometerResult,
} from "@/lib/bunseki/thermo";

export interface ThermometerGaugeProps {
  readonly thermometer: ThermometerResult | null;
  /** 入力系列が全く取得できなかった場合 true（「取得できませんでした」）、それ以外の null は「例が少ない」 */
  readonly failed?: boolean;
}

const SVG_W = 24;
const SVG_H = 48;
const TUBE_X = 9;
const TUBE_W = 6;
const TUBE_TOP_Y = 5;
const TUBE_BOTTOM_Y = 33;
const TUBE_SPAN = TUBE_BOTTOM_Y - TUBE_TOP_Y; // 28
const LIQUID_X = 10.2;
const LIQUID_W = 3.6;
const BULB_CX = 12;
const BULB_CY = 39;
const BULB_OUTER_R = 7;
const BULB_INNER_R = 5.4;

const BORDER_STROKE = "rgba(30, 58, 110, 0.35)";
const TICK_STROKE = "rgba(30, 58, 110, 0.4)";
const EMPTY_FILL = "rgba(30, 58, 110, 0.14)";

// 3本の目盛り（下 20%・中 50%・上 80%）
const TICK_LEVELS = [0.2, 0.5, 0.8] as const;

export function ThermometerGauge({
  thermometer,
  failed = false,
}: ThermometerGaugeProps) {
  const hasValue = thermometer !== null;
  const clampedLevel = hasValue
    ? Math.max(0, Math.min(1, thermometer.latest.level))
    : 0;
  const fillColor = hasValue ? thermoColor(clampedLevel) : EMPTY_FILL;

  const liquidTopY = TUBE_BOTTOM_Y - clampedLevel * TUBE_SPAN;
  const liquidHeight = Math.max(1.5, TUBE_BOTTOM_Y - liquidTopY + 3);

  const statusWord = hasValue
    ? thermometer.latest.word
    : failed
      ? "取得できませんでした"
      : THERMO_INSUFFICIENT_LABEL;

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
      className="flex min-w-0 items-center gap-1.5 rounded-lg border border-theme-border/70 bg-theme-subtle/50 px-2 py-0.5"
    >
      <svg
        width={22}
        height={44}
        viewBox={`0 0 ${SVG_W} ${SVG_H}`}
        role="img"
        aria-label={`全体の温度：${statusWord}`}
        data-thermo-svg="true"
        className="h-[44px] w-[22px] shrink-0"
      >
        {/* 管と球部の外枠（薄い枠線） */}
        <rect
          x={TUBE_X}
          y={TUBE_TOP_Y - 1}
          width={TUBE_W}
          height={TUBE_SPAN + 4}
          rx={TUBE_W / 2}
          fill="var(--wg-surface, #ffffff)"
          stroke={BORDER_STROKE}
          strokeWidth={1.1}
        />
        <circle
          cx={BULB_CX}
          cy={BULB_CY}
          r={BULB_OUTER_R}
          fill="var(--wg-surface, #ffffff)"
          stroke={BORDER_STROKE}
          strokeWidth={1.1}
        />
        {/* 管と球部のつなぎ目の枠線を隠す背景 */}
        <rect
          x={TUBE_X + 0.6}
          y={TUBE_BOTTOM_Y - 2}
          width={TUBE_W - 1.2}
          height={5}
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

        {/* 目盛り 3 本（20% / 50% / 80%） */}
        {TICK_LEVELS.map((lv) => {
          const ty = (TUBE_BOTTOM_Y - lv * TUBE_SPAN).toFixed(1);
          return (
            <line
              key={lv}
              data-thermo-tick="true"
              x1={TUBE_X + TUBE_W + 1.2}
              y1={ty}
              x2={TUBE_X + TUBE_W + 4.2}
              y2={ty}
              stroke={TICK_STROKE}
              strokeWidth={1}
              strokeLinecap="round"
            />
          );
        })}
      </svg>

      <div className="min-w-0 leading-tight">
        <div className="flex items-baseline gap-1">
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
        {contributorLine && (
          <div
            data-thermo-contributors="true"
            className="truncate text-[10px] text-ink-muted"
            title={contributorLine}
          >
            {contributorLine}
          </div>
        )}
      </div>
    </div>
  );
}
