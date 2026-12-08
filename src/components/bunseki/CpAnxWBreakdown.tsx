import Link from "next/link";
import { Sparkline } from "@/components/bunseki/Sparkline";
import {
  CP_ANX_W_CONTRACTS,
  cpAnxW,
  cpAnxWSeries,
  formatOneDecimal,
} from "@/lib/bunseki/cpAnxW";
import { formatSigned } from "@/lib/bunseki/marketStats";
import type { CotCode, CotRow, FetchResult } from "@/lib/bunseki/marketTypes";
import { METHODOLOGY_BASE } from "@/lib/bunseki/methodologyConfig";

interface CpAnxWBreakdownProps {
  cot: FetchResult<Record<CotCode, CotRow[]>>;
}

function findLastCommonDate(
  rowsByCode: Record<CotCode, CotRow[]>,
): string | null {
  const sets = CP_ANX_W_CONTRACTS.map(
    ({ code }) => new Set(rowsByCode[code].map((r) => r.date)),
  );
  const common = Array.from(sets[0])
    .filter((d) => sets[1].has(d) && sets[2].has(d))
    .sort((a, b) => a.localeCompare(b));
  return common.length > 0 ? common[common.length - 1] : null;
}

export function CpAnxWBreakdown({ cot }: CpAnxWBreakdownProps) {
  if (!cot.ok) {
    return (
      <div className="wg-card space-y-3 p-6">
        <h3 className="text-lg font-bold">
          合成指標 CP-ANX-W — この元データからこう計算しました
        </h3>
        <p className="rounded-lg border border-theme-border bg-theme-subtle p-4 text-sm text-ink-muted">
          CP-ANX-W は元データが取得できなかったため計算できません
        </p>
        <div>
          <Link
            href={`${METHODOLOGY_BASE}/cp-anx-w`}
            className="text-sm font-semibold text-accent hover:underline"
          >
            定義と計算方法（v1.0）→
          </Link>
        </div>
      </div>
    );
  }

  const lastCommonDate = findLastCommonDate(cot.data);
  const result = lastCommonDate ? cpAnxW(cot.data, lastCommonDate) : null;

  if (!result) {
    return (
      <div className="wg-card space-y-3 p-6">
        <h3 className="text-lg font-bold">
          合成指標 CP-ANX-W — この元データからこう計算しました
        </h3>
        <p className="rounded-lg border border-theme-border bg-theme-subtle p-4 text-sm text-ink-muted">
          156 週分の元データがそろっていないため、計算待ちです
        </p>
        <div>
          <Link
            href={`${METHODOLOGY_BASE}/cp-anx-w`}
            className="text-sm font-semibold text-accent hover:underline"
          >
            定義と計算方法（v1.0）→
          </Link>
        </div>
      </div>
    );
  }

  const series = cpAnxWSeries(cot.data, 26);

  return (
    <div className="wg-card min-w-0 space-y-5 p-6">
      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="wg-chip font-mono">CP-ANX-W</span>
          <span className="wg-chip">週次</span>
          <span className="wg-chip font-mono">基準日 {result.date}</span>
        </div>
        <h3 className="text-lg font-bold sm:text-xl">
          合成指標 CP-ANX-W — この元データからこう計算しました
        </h3>
      </div>

      <div className="flex flex-wrap items-baseline gap-1.5">
        <p className="text-4xl font-bold tracking-tight tabular-nums text-accent">
          {formatOneDecimal(result.value)}
        </p>
        <span className="text-base font-medium text-ink-muted">／100</span>
      </div>

      <p className="text-sm leading-relaxed text-ink-muted">
        上の3つの建玉（元データ）それぞれについて、過去156週の中でどれだけ珍しい偏りかを0〜100の順位にし、3つを同じ重み（1/3ずつ）で平均した値です。
      </p>

      <div className="space-y-2">
        <div
          role="img"
          aria-label={`CP-ANX-W（${formatOneDecimal(result.value)}／100）の内訳：${result.contracts.map((c) => `${c.label} ${formatOneDecimal(c.contribution)}`).join("、")}`}
          className="flex h-4 w-full overflow-hidden rounded bg-theme-subtle"
        >
          {result.contracts.map((c, idx) => {
            if (idx === 0) {
              return (
                <div
                  key={c.code}
                  className="bg-accent"
                  style={{ width: `${c.contribution}%` }}
                />
              );
            }
            if (idx === 1) {
              return (
                <div
                  key={c.code}
                  className="bg-theme-gold"
                  style={{ width: `${c.contribution}%` }}
                />
              );
            }
            return (
              <div
                key={c.code}
                style={{
                  width: `${c.contribution}%`,
                  backgroundColor: "var(--chart-neutral)",
                }}
              />
            );
          })}
        </div>

        <ul className="flex flex-wrap gap-x-6 gap-y-1.5 text-xs text-ink-muted">
          {result.contracts.map((c, idx) => (
            <li key={c.code} className="flex items-center gap-2">
              {idx === 0 ? (
                <span
                  aria-hidden="true"
                  className="inline-block h-3 w-3 rounded-sm bg-accent"
                />
              ) : idx === 1 ? (
                <span
                  aria-hidden="true"
                  className="inline-block h-3 w-3 rounded-sm bg-theme-gold"
                />
              ) : (
                <span
                  aria-hidden="true"
                  className="inline-block h-3 w-3 rounded-sm"
                  style={{ backgroundColor: "var(--chart-neutral)" }}
                />
              )}
              <span>
                {c.label}：
                <strong className="font-semibold tabular-nums">
                  {formatOneDecimal(c.contribution)}
                </strong>
              </span>
            </li>
          ))}
        </ul>
      </div>

      <div className="max-w-full overflow-x-auto">
        <table className="w-full min-w-[640px] border-collapse text-left text-xs sm:text-sm">
          <caption className="mb-2 text-left text-xs font-semibold text-ink-muted">
            CP-ANX-W（基準日 {result.date}）の計算内訳
          </caption>
          <thead>
            <tr className="border-b border-theme-border bg-theme-subtle">
              <th scope="col" className="px-3 py-2 font-semibold">
                元データ（契約）
              </th>
              <th scope="col" className="px-3 py-2 font-semibold">
                純建玉比率 r
              </th>
              <th scope="col" className="px-3 py-2 font-semibold">
                156週の中央値
              </th>
              <th scope="col" className="px-3 py-2 font-semibold">
                中央値からの離れ d
              </th>
              <th scope="col" className="px-3 py-2 font-semibold">
                順位 p（0〜100）
              </th>
              <th scope="col" className="px-3 py-2 font-semibold">
                重み
              </th>
              <th scope="col" className="px-3 py-2 font-semibold">
                寄与（p×重み）
              </th>
            </tr>
          </thead>
          <tbody>
            {result.contracts.map((c) => (
              <tr key={c.code} className="border-b border-theme-border/60">
                <th
                  scope="row"
                  className="whitespace-nowrap px-3 py-2 font-medium"
                >
                  {c.label}
                </th>
                <td className="whitespace-nowrap px-3 py-2 tabular-nums text-ink-muted">
                  {formatSigned(c.score.r * 100, 1)}%
                </td>
                <td className="whitespace-nowrap px-3 py-2 tabular-nums text-ink-muted">
                  {formatSigned(c.score.median * 100, 1)}%
                </td>
                <td className="whitespace-nowrap px-3 py-2 tabular-nums text-ink-muted">
                  {(c.score.d * 100).toFixed(1)}pt
                </td>
                <td className="whitespace-nowrap px-3 py-2 tabular-nums font-medium">
                  {formatOneDecimal(c.score.p)}
                </td>
                <td className="whitespace-nowrap px-3 py-2 tabular-nums text-ink-muted">
                  1/3
                </td>
                <td className="whitespace-nowrap px-3 py-2 tabular-nums font-semibold">
                  {formatOneDecimal(c.contribution)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <p className="rounded-lg border border-theme-border bg-theme-subtle px-3 py-2 font-mono text-xs">
        式：CP-ANX-W ＝ (p_VIX + p_Emini + p_円) ÷ 3
      </p>

      {series.length >= 2 ? (
        <div className="space-y-1.5">
          <h4 className="text-xs font-semibold text-ink-muted">
            直近の週次推移（最大26週）
          </h4>
          <Sparkline
            obs={series}
            band={{ kind: "abs", steps: [10, 20] }}
            ariaLabel={`CP-ANX-W の週次推移（${series[0].date}〜${series[series.length - 1].date}）`}
            frequency="weekly"
            firstDate={series[0].date}
            lastDate={series[series.length - 1].date}
          />
        </div>
      ) : null}

      <div className="space-y-1 text-xs leading-relaxed text-ink-muted">
        <p>
          これは VIX（恐怖指数）そのものではありません。CFTC
          の建玉の偏りから作った代用指標で、将来を予想するものではありません。
        </p>
        <p>祝日で基準日が火曜からずれた週は同じ週として数えています。</p>
      </div>

      <div>
        <Link
          href={`${METHODOLOGY_BASE}/cp-anx-w`}
          className="text-sm font-semibold text-accent hover:underline"
        >
          定義と計算方法（v1.0）→
        </Link>
      </div>
    </div>
  );
}
