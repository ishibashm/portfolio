import { Sparkline } from "@/components/bunseki/Sparkline";
import type { TileData } from "@/lib/bunseki/marketSources";
import {
  changeSummary,
  formatPlain,
  formatSigned,
  signOf,
} from "@/lib/bunseki/marketStats";

interface MarketTileProps {
  tile: TileData;
}

const DIRECTION_META = {
  up: { className: "text-accent", srLabel: "上昇" },
  down: { className: "text-theme-gold", srLabel: "下落" },
  flat: { className: "text-ink-muted", srLabel: "横ばい" },
} as const;

export function MarketTile({ tile }: MarketTileProps) {
  const { info, result } = tile;
  const freqLabel = info.frequency === "daily" ? "日次" : "週次";

  const footer = (
    <footer className="space-y-2 border-t border-theme-border/60 pt-3 text-xs text-ink-muted">
      <div>
        <a
          href={info.sourceUrl}
          rel="noopener"
          className="font-medium text-accent hover:underline"
        >
          {info.attribution}
        </a>
      </div>
      <details>
        <summary className="cursor-pointer font-medium hover:text-accent">
          利用条件
        </summary>
        <div className="mt-2 space-y-1.5 rounded-lg border border-theme-border bg-theme-subtle p-3 text-xs leading-relaxed">
          <p>{info.licenseNote}</p>
          <p className="break-all font-mono text-xs">{info.dataUrl}</p>
        </div>
      </details>
    </footer>
  );

  const header = (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="wg-chip">{freqLabel}</span>
        <span className="wg-chip">単位: {info.unit}</span>
      </div>
      <h3 className="text-base font-bold leading-snug">{info.label}</h3>
    </div>
  );

  if (!result.ok) {
    return (
      <article className="wg-card flex min-w-0 flex-col justify-between gap-4 p-5">
        <div className="space-y-3">
          {header}
          <p className="rounded-lg border border-theme-border bg-theme-subtle p-4 text-sm text-ink-muted">
            取得できませんでした
          </p>
          <p className="text-xs text-ink-muted">基準日なし</p>
        </div>
        {footer}
      </article>
    );
  }

  const obs = result.data.obs;
  const summary = changeSummary(obs);

  if (!summary) {
    return (
      <article className="wg-card flex min-w-0 flex-col justify-between gap-4 p-5">
        <div className="space-y-3">
          {header}
          <p className="rounded-lg border border-theme-border bg-theme-subtle p-4 text-sm text-ink-muted">
            取得できませんでした
          </p>
          <p className="text-xs text-ink-muted">基準日なし</p>
        </div>
        {footer}
      </article>
    );
  }

  const isPctHeadline = info.band.kind === "pct";
  const headlineNum = isPctHeadline ? (summary.pct ?? 0) : summary.diff;
  const headlineSign = signOf(headlineNum);
  const headlineDir = DIRECTION_META[headlineSign];
  const headlineText = isPctHeadline
    ? summary.pct !== null
      ? `${formatSigned(summary.pct, 2)}%`
      : "—"
    : `${formatSigned(summary.diff, info.digits)}pt`;

  const diffSign = signOf(summary.diff);
  const diffDir = DIRECTION_META[diffSign];
  const diffUnit = info.unit === "円" ? "円" : "pt";
  const diffText = `${formatSigned(summary.diff, info.digits)}${diffUnit}`;
  const showPctInParens = !info.id.startsWith("cot-");
  const pctInParens =
    showPctInParens && summary.pct !== null
      ? `（${formatSigned(summary.pct, 2)}%）`
      : "";

  const latestText = `${formatPlain(summary.latest.value, info.digits)}${info.unit}`;
  const firstDate = obs[0].date;
  const lastDate = summary.latest.date;

  return (
    <article className="wg-card flex min-w-0 flex-col justify-between gap-4 p-5">
      <div className="min-w-0 space-y-4">
        {header}

        <div className="flex flex-wrap items-baseline gap-2">
          <p
            className={`text-2xl font-bold tracking-tight tabular-nums sm:text-3xl ${headlineDir.className}`}
          >
            <span className="sr-only">{headlineDir.srLabel}</span>
            {headlineText}
          </p>
          <span className="text-xs text-ink-muted">{info.changeLabel}</span>
        </div>

        <Sparkline
          obs={obs}
          band={info.band}
          ariaLabel={`${info.label}の推移（${firstDate}〜${lastDate}）`}
          frequency={info.frequency}
          firstDate={firstDate}
          lastDate={lastDate}
        />

        <dl className="grid grid-cols-1 gap-2 rounded-lg border border-theme-border bg-theme-subtle/60 p-3 text-xs sm:grid-cols-3">
          <div className="min-w-0">
            <dt className="text-ink-muted">現在値</dt>
            <dd className="mt-0.5 font-semibold tabular-nums">{latestText}</dd>
          </div>
          <div className="min-w-0">
            <dt className="text-ink-muted">{info.changeLabel}</dt>
            <dd
              className={`mt-0.5 font-semibold tabular-nums ${diffDir.className}`}
            >
              <span className="sr-only">{diffDir.srLabel}</span>
              {diffText}
              {pctInParens ? (
                <span className="font-normal text-ink-muted">
                  {pctInParens}
                </span>
              ) : null}
            </dd>
          </div>
          <div className="min-w-0">
            <dt className="text-ink-muted">基準日</dt>
            <dd className="mt-0.5 font-mono tabular-nums">{lastDate}</dd>
          </div>
        </dl>

        {info.lagNote ? (
          <p className="text-xs leading-relaxed text-ink-muted">
            {info.lagNote}
          </p>
        ) : null}

        <p className="text-xs leading-relaxed text-ink-muted">{info.whyHere}</p>
      </div>

      {footer}
    </article>
  );
}
