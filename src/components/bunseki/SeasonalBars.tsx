import { formatSigned } from "@/lib/bunseki/marketStats";
import type { MonthStat } from "@/lib/bunseki/seasonalStats";

interface SeasonalBarsProps {
  months: MonthStat[];
  currentMonth: number;
}

const WIDTH = 360;
const HEIGHT = 120;
const PAD_X = 12;
const PAD_TOP = 14;
const PAD_BOTTOM = 22;

export function SeasonalBars({ months, currentMonth }: SeasonalBarsProps) {
  if (months.length === 0) return null;

  const maxAbs = Math.max(0.5, ...months.map((m) => Math.abs(m.meanPct)));
  const innerW = WIDTH - PAD_X * 2;
  const innerH = HEIGHT - PAD_TOP - PAD_BOTTOM;
  const zeroY = PAD_TOP + innerH / 2;
  const halfH = innerH / 2;
  const slotW = innerW / 12;
  const barW = Math.max(8, slotW - 8);

  const cur = months.find((m) => m.month === currentMonth);
  const ariaLabel = cur
    ? `ドル円の月別平均変化率（1〜12月）。当月${currentMonth}月の平均は${formatSigned(cur.meanPct, 2)}%`
    : "ドル円の月別平均変化率（1〜12月）";

  return (
    <svg
      role="img"
      aria-label={ariaLabel}
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      className="h-auto w-full"
    >
      <line
        x1={PAD_X}
        y1={zeroY}
        x2={WIDTH - PAD_X}
        y2={zeroY}
        stroke="currentColor"
        strokeOpacity={0.35}
        strokeWidth={1}
      />

      {months.map((m, i) => {
        const x = PAD_X + i * slotW + (slotW - barW) / 2;
        const h = Math.max(1.5, (Math.abs(m.meanPct) / maxAbs) * halfH);
        const y = m.meanPct >= 0 ? zeroY - h : zeroY;
        const isCurrent = m.month === currentMonth;
        const toneClass =
          m.meanPct > 0
            ? "text-accent"
            : m.meanPct < 0
              ? "text-theme-gold"
              : "text-ink-muted";

        return (
          <g key={m.month} className={toneClass}>
            <rect
              x={x}
              y={y}
              width={barW}
              height={h}
              rx={2}
              fill="currentColor"
              fillOpacity={isCurrent ? 0.95 : 0.65}
              stroke={isCurrent ? "currentColor" : undefined}
              strokeWidth={isCurrent ? 2 : undefined}
            />
            <text
              x={x + barW / 2}
              y={HEIGHT - 6}
              textAnchor="middle"
              fontSize={10}
              fontWeight={isCurrent ? "bold" : "normal"}
              fill="currentColor"
            >
              {m.month}月
            </text>
          </g>
        );
      })}
    </svg>
  );
}
