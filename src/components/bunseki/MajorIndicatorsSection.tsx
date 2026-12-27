import type { CabinetWatcherData } from "@/lib/bunseki/cabinetWatcher";
import type { FetchResult, Obs } from "@/lib/bunseki/marketTypes";
import {
  changeSummary,
  formatPlain,
  formatSigned,
  signOf,
} from "@/lib/bunseki/marketStats";

export interface MajorIndicatorsProps {
  readonly usdjpy: FetchResult<readonly Obs[]>;
  readonly jp10y: FetchResult<readonly Obs[]>;
  readonly us10y: FetchResult<readonly Obs[]>;
  readonly cabinetWatcher: FetchResult<CabinetWatcherData>;
}

interface IndicatorCardView {
  readonly id: string;
  readonly label: string;
  readonly frequencyLabel: string;
  readonly unitLabel: string;
  readonly valueText: string | null;
  readonly diffText: string | null;
  readonly diffLabel: string;
  readonly direction: "up" | "down" | "flat" | null;
  readonly observedAt: string | null;
  readonly note: string;
  readonly attribution: string;
  readonly sourceUrl: string;
  readonly failReason: string | null;
}

const DIRECTION_META = {
  up: { className: "text-accent dark:text-[#D8B76E]", srLabel: "上昇" },
  down: { className: "text-amber-800 dark:text-[#D8B76E]", srLabel: "下落" },
  flat: { className: "text-ink-muted", srLabel: "横ばい" },
} as const;

function buildMarketCard(input: {
  id: string;
  label: string;
  unit: string;
  diffUnit: string;
  digits: number;
  note: string;
  attribution: string;
  sourceUrl: string;
  result: FetchResult<readonly Obs[]>;
}): IndicatorCardView {
  if (!input.result.ok) {
    return {
      id: input.id,
      label: input.label,
      frequencyLabel: "日次",
      unitLabel: `単位: ${input.unit}`,
      valueText: null,
      diffText: null,
      diffLabel: "前営業日比",
      direction: null,
      observedAt: null,
      note: input.note,
      attribution: input.attribution,
      sourceUrl: input.sourceUrl,
      failReason: input.result.reason,
    };
  }

  const summary = changeSummary(input.result.data);
  if (!summary) {
    return {
      id: input.id,
      label: input.label,
      frequencyLabel: "日次",
      unitLabel: `単位: ${input.unit}`,
      valueText: null,
      diffText: null,
      diffLabel: "前営業日比",
      direction: null,
      observedAt: null,
      note: input.note,
      attribution: input.attribution,
      sourceUrl: input.sourceUrl,
      failReason: "取得できませんでした",
    };
  }

  const diffSign = signOf(summary.diff);
  const pctPart =
    summary.pct !== null ? `（${formatSigned(summary.pct, 2)}%）` : "";
  return {
    id: input.id,
    label: input.label,
    frequencyLabel: "日次",
    unitLabel: `単位: ${input.unit}`,
    valueText: `${formatPlain(summary.latest.value, input.digits)}${input.unit}`,
    diffText: `${formatSigned(summary.diff, input.digits)}${input.diffUnit}${pctPart}`,
    diffLabel: "前営業日比",
    direction: diffSign,
    observedAt: summary.latest.date,
    note: input.note,
    attribution: input.attribution,
    sourceUrl: input.sourceUrl,
    failReason: null,
  };
}

function buildWatcherCard(
  result: FetchResult<CabinetWatcherData>,
): IndicatorCardView {
  const base = {
    id: "watcher",
    label: "景気ウォッチャー調査（全国・現状DI）",
    frequencyLabel: "月次",
    unitLabel: "季節調整値（50＝横ばい）",
    diffLabel: "前月比",
    note: "街角の景況感を示す公的調査です。50が「変わらない」の目安になります。",
    attribution: "出典：内閣府「景気ウォッチャー調査」を加工して作成",
    sourceUrl: "https://www5.cao.go.jp/keizai3/watcher/watcher_menu.html",
  };

  if (!result.ok) {
    return {
      ...base,
      valueText: null,
      diffText: null,
      direction: null,
      observedAt: null,
      failReason: result.reason,
    };
  }

  const national = result.data.current.national;
  const diff = national.prevMonthDiff;
  return {
    ...base,
    valueText: `DI ${formatPlain(national.latest.value, 1)}`,
    diffText: diff !== null ? `${formatSigned(diff, 1)}pt` : null,
    direction: diff !== null ? signOf(diff) : null,
    observedAt: national.latest.date,
    failReason: null,
  };
}

export function MajorIndicatorsSection({
  usdjpy,
  jp10y,
  us10y,
  cabinetWatcher,
}: MajorIndicatorsProps) {
  const cards: IndicatorCardView[] = [
    buildMarketCard({
      id: "usdjpy",
      label: "ドル円（1ドル＝円）",
      unit: "円",
      diffUnit: "円",
      digits: 2,
      note: "輸入品や生活コストの見通しに響きやすい為替水準です（H.10は週1回更新）。",
      attribution: "出典：米連邦準備制度理事会（FRB）H.10",
      sourceUrl: "https://www.federalreserve.gov/releases/h10/",
      result: usdjpy,
    }),
    buildMarketCard({
      id: "jp10y",
      label: "日本 10年国債利回り",
      unit: "%",
      diffUnit: "pt",
      digits: 3,
      note: "固定型住宅ローン金利などの目安になる国内の長期金利です。",
      attribution: "出典：財務省「国債金利情報」を加工して作成",
      sourceUrl: "https://www.mof.go.jp/jgbs/reference/interest_rate/index.htm",
      result: jp10y,
    }),
    buildMarketCard({
      id: "us10y",
      label: "米国 10年国債利回り",
      unit: "%",
      diffUnit: "pt",
      digits: 2,
      note: "世界の金利の基準となり、為替や国内金利と連動しやすい指標です。",
      attribution: "出典：米連邦準備制度理事会（FRB）H.15",
      sourceUrl: "https://www.federalreserve.gov/releases/h15/",
      result: us10y,
    }),
    buildWatcherCard(cabinetWatcher),
  ];

  return (
    <section
      id="key-indicators"
      aria-labelledby="key-indicators-heading"
      className="wg-card space-y-4 p-4 sm:p-5"
    >
      <div className="space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <h2 id="key-indicators-heading" className="text-xl font-bold">
            主要4指標サマリー
          </h2>
          <span className="wg-chip">公的データ実測</span>
        </div>
        <p className="max-w-[90ch] text-xs leading-relaxed text-ink-muted">
          住まいや家計の試算を見るときに背景となる為替・長期金利・景況感の最新値です。取得できない項目は推測で補わず「取得できませんでした」と表示します。
        </p>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {cards.map((card) => {
          const dir = card.direction ? DIRECTION_META[card.direction] : null;
          return (
            <article
              key={card.id}
              data-indicator-card={card.id}
              className="flex min-w-0 flex-col justify-between gap-3 rounded-2xl border border-theme-border bg-theme-surface p-4"
            >
              <div className="min-w-0 space-y-2.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="wg-chip">{card.frequencyLabel}</span>
                  <span className="wg-chip">{card.unitLabel}</span>
                </div>
                <h3 className="text-sm font-bold leading-snug text-ink">
                  {card.label}
                </h3>

                {card.valueText ? (
                  <div className="space-y-1">
                    <p className="font-mono text-2xl font-bold tracking-tight tabular-nums text-ink">
                      {card.valueText}
                    </p>
                    <p className="text-xs text-ink-muted">
                      {card.diffLabel}：
                      {card.diffText && dir ? (
                        <span
                          className={`font-semibold tabular-nums ${dir.className}`}
                        >
                          <span className="sr-only">{dir.srLabel}</span>
                          {card.diffText}
                        </span>
                      ) : (
                        <span>—</span>
                      )}
                    </p>
                    <p className="font-mono text-xs tabular-nums text-ink-muted">
                      基準日：{card.observedAt ?? "—"}
                    </p>
                  </div>
                ) : (
                  <div className="space-y-1">
                    <p className="rounded-lg border border-theme-border bg-theme-subtle px-3 py-2 text-xs text-ink-muted">
                      {card.failReason ?? "取得できませんでした"}
                    </p>
                    <p className="text-xs text-ink-muted">基準日なし</p>
                  </div>
                )}

                <p className="text-xs leading-relaxed text-ink-muted">
                  {card.note}
                </p>
              </div>

              <footer className="border-t border-theme-border/60 pt-2.5 text-xs text-ink-muted">
                <a
                  href={card.sourceUrl}
                  rel="noopener"
                  className="font-medium text-accent hover:underline dark:text-[#D8B76E]"
                >
                  {card.attribution}
                </a>
              </footer>
            </article>
          );
        })}
      </div>
    </section>
  );
}
