import { type BandSpec, buildSparkline } from "@/lib/bunseki/marketStats";
import type { Obs } from "@/lib/bunseki/marketTypes";

interface SparklineProps {
  obs: readonly Obs[];
  band: BandSpec;
  ariaLabel: string;
  frequency: "daily" | "weekly";
  firstDate: string;
  lastDate: string;
}

const WIDTH = 320;
const HEIGHT = 112;
const PAD_X = 6;
const PAD_Y = 10;

function bandCaption(band: BandSpec): string {
  if (band.kind === "pct") {
    const pos = band.steps.map((s) => `＋${s}%`).join("・");
    const neg = band.steps.map((s) => `−${s}%`).join("・");
    return `点線は期間の最初の値から ${pos}（${neg}）の帯`;
  }
  const steps = band.steps.map((s) => `±${s}pt`).join("・");
  return `点線は期間の最初の値から ${steps} の帯`;
}

export function Sparkline({
  obs,
  band,
  ariaLabel,
  frequency,
  firstDate,
  lastDate,
}: SparklineProps) {
  const spark = buildSparkline(obs, {
    width: WIDTH,
    height: HEIGHT,
    padX: PAD_X,
    padY: PAD_Y,
    band,
  });

  if (!spark) return null;

  const freqText = frequency === "daily" ? "日次" : "週次";

  return (
    <div className="min-w-0 space-y-1.5">
      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        role="img"
        aria-label={ariaLabel}
        className="h-28 w-full"
      >
        <title>{ariaLabel}</title>
        <line
          x1={PAD_X}
          x2={WIDTH - PAD_X}
          y1={spark.baseline.y}
          y2={spark.baseline.y}
          stroke="currentColor"
          strokeOpacity={0.7}
          strokeWidth={1.1}
          strokeDasharray="2 2"
          className="text-ink-muted"
        />
        {spark.bands.map((b) => (
          <g key={`${b.label}-${b.y}`}>
            <line
              x1={PAD_X}
              x2={WIDTH - PAD_X}
              y1={b.y}
              y2={b.y}
              stroke="currentColor"
              strokeOpacity={0.45}
              strokeWidth={1}
              strokeDasharray="3 3"
              className="text-ink-muted"
            />
            <text
              x={WIDTH - PAD_X}
              y={Math.max(10, b.y - 2)}
              textAnchor="end"
              fontSize={9}
              fill="currentColor"
              className="text-ink-muted"
            >
              {b.label}
            </text>
          </g>
        ))}
        <polyline
          points={spark.points}
          fill="none"
          stroke="currentColor"
          strokeWidth={1.75}
          strokeLinejoin="round"
          strokeLinecap="round"
          className="text-accent"
        />
        <circle
          cx={spark.last.x}
          cy={spark.last.y}
          r={3.5}
          fill="currentColor"
          className="text-theme-gold"
        />
      </svg>
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 text-xs leading-snug text-ink-muted">
        <span>{bandCaption(band)}</span>
        <span className="tabular-nums">
          {firstDate} 〜 {lastDate}（{freqText}）
        </span>
      </div>
    </div>
  );
}
