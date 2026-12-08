import { Fragment } from "react";
import {
  MONTHLY_EXCLUDED_NOTE,
  type ComparisonTargetId,
  type EventComparisonRow,
  type EventComparisonsResult,
  type FlagComparison,
  type GroupStats,
} from "@/lib/bunseki/eventComparison";
import { RANGES, type RangeKey } from "@/lib/bunseki/timeline";
import {
  ASTRO_INTERPRETATION_NOTE,
  ASTRO_INTERPRETATION_ORDER,
  ASTRO_INTERPRETATIONS,
} from "@/lib/timing/astroInterpretations";

interface EventComparisonTablesProps {
  range: RangeKey;
  from: string;
  to: string;
  result: EventComparisonsResult;
  failedTargets: ReadonlySet<ComparisonTargetId>;
}

const TARGETS: readonly {
  id: ComparisonTargetId;
  label: string;
  unit: string;
  decimals: number;
}[] = [
  { id: "usdjpy", label: "ドル円（日次変化率）", unit: "%", decimals: 3 },
  { id: "us10y", label: "米国10年債（日次変化幅）", unit: "bp", decimals: 2 },
  { id: "jp10y", label: "日本10年債（日次変化幅）", unit: "bp", decimals: 2 },
];

function formatSignedNum(v: number | null, decimals: number): string {
  if (v === null) return "—";
  const abs = Math.abs(v).toFixed(decimals);
  if (v > 0) return `＋${abs}`;
  if (v < 0) return `−${abs}`;
  return (0).toFixed(decimals);
}

function formatP(p: number | null): string {
  if (p === null) return "—";
  if (p < 0.001) return "<0.001";
  return p.toFixed(3);
}

function formatGroupSummary(
  g: GroupStats,
  unit: string,
  decimals: number,
): string {
  if (g.n === 0 || g.mean === null || g.median === null || g.upRatio === null) {
    return `—（n=${g.n}）`;
  }
  const upPct = Math.round(g.upRatio * 100);
  return `${formatSignedNum(g.mean, decimals)}${unit} / 中央 ${formatSignedNum(g.median, decimals)}${unit} / 上昇 ${upPct}%（n=${g.n}）`;
}

function verdictLabel(comp: FlagComparison | null, fdrQ: number): string {
  if (!comp) return "取得できませんでした";
  if (comp.inGroup.n < 5 || comp.outGroup.n < 5) return "件数不足";
  const p = comp.permP ?? comp.welchP;
  if (p === null) return "件数不足";
  const rejected =
    comp.fdrQ !== undefined && comp.fdrQ !== null
      ? comp.fdrQ <= fdrQ
      : Boolean(comp.fdrRejected);
  if (rejected) {
    return `多重比較を FDR（Benjamini–Hochberg、q=${fdrQ}）で補正しても差あり`;
  }
  if (p < 0.05) return "補正前のみ差あり（偶然の可能性）";
  return "差なし";
}

const EVENT_GROUPS: readonly {
  id: string;
  label: string;
  tag: string;
  match: (row: EventComparisonRow) => boolean;
}[] = [
  {
    id: "koyomi",
    label: "暦（占い上の目安）",
    tag: "占い上の目安",
    match: (r) => r.event.kind === "koyomi",
  },
  {
    id: "astro",
    label: "天文の事実",
    tag: "天文の事実",
    match: (r) => r.event.kind === "astro",
  },
  {
    id: "anomaly-weather",
    label: "アノマリー・天気",
    tag: "アノマリー・天気",
    match: (r) => r.event.kind === "anomaly" || r.event.kind === "weather",
  },
];

function TargetTable({
  target,
  result,
  targetFailed,
}: {
  target: (typeof TARGETS)[number];
  result: EventComparisonsResult;
  targetFailed: boolean;
}) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[780px] border-collapse text-xs">
        <thead>
          <tr className="border-b border-theme-border text-left text-ink-muted">
            <th scope="col" className="p-2 font-semibold">
              イベント
            </th>
            <th scope="col" className="p-2 font-semibold">
              その日（平均 / 中央値 / 上昇割合）
            </th>
            <th scope="col" className="p-2 font-semibold">
              それ以外の日
            </th>
            <th scope="col" className="p-2 text-right font-semibold">
              平均の差
            </th>
            <th scope="col" className="p-2 text-right font-semibold">
              Welch p
            </th>
            <th scope="col" className="p-2 text-right font-semibold">
              並べ替え p
            </th>
            <th scope="col" className="p-2 font-semibold">
              判定の目安
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-theme-border/60">
          {EVENT_GROUPS.map((group) => {
            const groupRows = result.rows.filter(group.match);
            if (groupRows.length === 0) return null;
            return (
              <Fragment key={`${target.id}-group-${group.id}`}>
                <tr className="bg-theme-subtle/70">
                  <th
                    colSpan={7}
                    scope="colgroup"
                    className="px-2 py-1.5 text-left text-xs font-bold text-accent"
                  >
                    <span>{group.label}</span>
                    <span className="ml-2 rounded border border-theme-border bg-theme-surface px-1.5 py-0.5 font-medium text-ink-muted">
                      {group.tag}
                    </span>
                  </th>
                </tr>
                {groupRows.map((row) => {
                  const comp = targetFailed ? null : row.byTarget[target.id];
                  const unavailable = !row.available || targetFailed;

                  return (
                    <tr key={`${target.id}-${row.event.id}`}>
                      <th
                        scope="row"
                        className="whitespace-nowrap p-2 text-left font-semibold"
                      >
                        {row.event.label}
                      </th>
                      {unavailable ? (
                        <td colSpan={6} className="p-2 text-ink-muted">
                          取得できませんでした
                        </td>
                      ) : (
                        <>
                          <td className="p-2 tabular-nums">
                            {comp
                              ? formatGroupSummary(
                                  comp.inGroup,
                                  target.unit,
                                  target.decimals,
                                )
                              : "—"}
                          </td>
                          <td className="p-2 tabular-nums">
                            {comp
                              ? formatGroupSummary(
                                  comp.outGroup,
                                  target.unit,
                                  target.decimals,
                                )
                              : "—"}
                          </td>
                          <td className="p-2 text-right tabular-nums font-medium">
                            {comp
                              ? `${formatSignedNum(comp.diffMean, target.decimals)}${target.unit}`
                              : "—"}
                          </td>
                          <td className="p-2 text-right tabular-nums">
                            {formatP(comp?.welchP ?? null)}
                          </td>
                          <td className="p-2 text-right tabular-nums">
                            {formatP(comp?.permP ?? null)}
                          </td>
                          <td className="whitespace-nowrap p-2">
                            {verdictLabel(comp, result.fdrQ)}
                          </td>
                        </>
                      )}
                    </tr>
                  );
                })}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export function EventComparisonTables({
  range,
  from,
  to,
  result,
  failedTargets,
}: EventComparisonTablesProps) {
  return (
    <div className="space-y-5">
      <div className="space-y-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="wg-chip">
            対象期間：{RANGES[range].label}（{from}〜{to}）
          </span>
        </div>
        <p className="text-xs leading-relaxed text-ink-muted">
          暦・天文・雨の日・季節アノマリーに該当する日とそれ以外の日で、為替・金利の日次変化に差があるかを
          Welch の t 検定と並べ替え検定（2,000回）で比べた表です。
        </p>
      </div>

      {/* 1つ目：ドル円（常時表示） */}
      <div className="space-y-2">
        <h3 className="text-base font-bold">{TARGETS[0].label}</h3>
        <TargetTable
          target={TARGETS[0]}
          result={result}
          targetFailed={failedTargets.has(TARGETS[0].id)}
        />
      </div>

      {/* 2つ目・3つ目：米国10年債・日本10年債（折りたたみ） */}
      {TARGETS.slice(1).map((target) => (
        <details
          key={target.id}
          className="rounded-xl border border-theme-border bg-theme-subtle/30 p-4"
        >
          <summary className="cursor-pointer text-sm font-bold hover:text-accent">
            {target.label} の比較表を開く
          </summary>
          <div className="mt-3">
            <TargetTable
              target={target}
              result={result}
              targetFailed={failedTargets.has(target.id)}
            />
          </div>
        </details>
      ))}

      {/* 西洋占星術の参考（破線枠・折りたたみ） */}
      <details className="rounded-xl border border-dashed border-theme-border bg-theme-subtle/20 p-4 text-xs leading-relaxed text-ink-muted">
        <summary className="cursor-pointer font-semibold text-ink hover:text-accent">
          水星逆行・食・黄道区切りの見立て（占い上の参考）
        </summary>
        <div className="mt-2.5 space-y-2">
          <p>{ASTRO_INTERPRETATION_NOTE}</p>
          <ul className="list-disc space-y-1.5 pl-5">
            {ASTRO_INTERPRETATION_ORDER.map((key) => (
              <li key={key}>{ASTRO_INTERPRETATIONS[key]}</li>
            ))}
          </ul>
        </div>
      </details>

      <div className="space-y-1.5 rounded-xl border border-theme-border bg-theme-subtle/40 p-4 text-xs leading-relaxed text-ink-muted">
        <p>
          暦（一粒万倍日・天赦日・大安・土用・節入り）は占い上の目安、満月・新月・水星逆行は天文の事実で、市場データとの比較は検証用です。
        </p>
        <p>
          同時に {result.testsCount} 件の検定をしているため、偶然に p&lt;0.05
          になる組が出やすい（FDR［Benjamini–Hochberg、q={result.fdrQ}
          ］で補正した後も差ありとなったのは {result.fdrSignificantCount} 件）。
        </p>
        <p>{MONTHLY_EXCLUDED_NOTE}</p>
        <p>相関や差は因果を示しません。</p>
      </div>
    </div>
  );
}
