import type { TimelineSeriesData } from "@/components/bunseki/TimelineChart";
import {
  aggregateClose,
  aggregateMean,
  drawModeForFrequency,
  TF_LABEL,
  type Tf,
} from "@/lib/bunseki/chart/timeframe";
import type { DatePoint } from "@/lib/bunseki/correlation";
import { rangeAutoExpandNote, type HeroAxis } from "@/lib/bunseki/hero/axis";
import type { FetchResult } from "@/lib/bunseki/marketTypes";
import type { OwnerAdvanceDecline } from "@/lib/bunseki/ownerAdvanceDecline";
import { advanceShare, breadthFromSeries } from "@/lib/bunseki/ratio/breadth";
import { addDays } from "@/lib/bunseki/anomalyRules";
import {
  longRunPercentile,
  type LongRunPosition,
} from "@/lib/bunseki/ratio/normalize";
import {
  RANGES,
  type TimelineSeriesDef,
  type TimelineSeriesId,
} from "@/lib/bunseki/timeline";
import {
  buildXTicks,
  dateToX,
  frequencyLabel,
  maxGapDaysForFrequency,
  splitByGap,
  valueToY,
  type PolylinePoint,
} from "@/lib/bunseki/timelineLayout";

/**
 * /bunseki の全指標を「並べて」見る（small multiples）。
 *
 * 1 枚の大きな重ね描きや縦に積んだ詳細と違い、同じ大きさの小さな図を
 * **同じ期間・同じ横軸**で格子に並べる。縦軸は系列ごとに自分の幅
 * （単位が違うので、縦の高さどうしは比べない）。横の位置は全タイルで
 * 同じ日付を指すので、山や谷の時期を目で突き合わせられる。
 *
 * **期間と足は上の「いまの要点」（HeroTimeline）と同じ軸に従う**
 * （page の heroAxis をそのまま受ける）。月足・年足では期間が 5 年に
 * 広がるのも同じ（hero/axis の effectiveRangeForTf）。
 *
 * 足への集計はヒーローと同じ規則（chart/timeframe）:
 * - 日次の系列は選んだ足にまとめる。為替・金利・原油は足の終値、
 *   気温・降水量は足の平均（ローソク足にしない日次系列はヒーローも平均）
 * - 週次・月次の系列は、選んだ足より粗ければ**元の頻度のまま**描く
 *   （drawModeForFrequency。月次を日次に埋めない＝設計書 §3.1・§4.2 の
 *   「頻度を混ぜない」）。カードに「月次のまま」と書く
 *
 * スマホでは 2 列（タイルを小さく）、sm で 3 列、lg で 4 列、2xl で 6 列。
 * 横スクロールにしなかったのは、13 本を一度に見渡すことがこの欄の目的で、
 * 横に送ると「並べて比べる」ができなくなるため。
 *
 * 色は紺（線）と金（最後の点）だけ。緑・赤は判定にしか使わない決まりなので
 * ここでは使わない。数字は位置（表示期間の中で何番目くらいか）だけを出し、
 * 高い・低いを良し悪しや先行きの合図として書かない。
 */

const W = 240;
const H = 70;
const PAD_L = 4;
const PAD_R = 4;
const PLOT_W = W - PAD_L - PAD_R;
const PLOT_TOP = 4;
const PLOT_H = 62;

export const PARALLEL_NOTE =
  "縦軸は系列ごとに自分の最小〜最大で、単位も幅も違います。横軸はすべて同じ期間です。山や谷の時期は見比べられますが、高さどうしは比べられません。相関は因果を示しません。";

/**
 * 公開の「上がった指標の割合」の説明。**「騰落レシオ」とは呼ばない**
 * （2026-12-09 の本人の決定。以前は「広がり」とも書いていたが分かりにくい
 * と言われた）。本物の騰落レシオ（東証プライムの銘柄から数える）は本人
 * だけに出すカードで、別のもの。
 */
export const RISING_SHARE_NOTE =
  "並べた指標を月末の値にそろえ、前の月より上がった本数の割合を出したものです。騰落レシオの考え方を応用していますが、東証の銘柄から数える本物の騰落レシオではありません。上がった・下がったに良し悪しの向きは付けていません。";

/** 格子が読む軸。ヒーローの HeroAxis の一部（同じ値を渡す） */
export type GridAxis = Pick<
  HeroAxis,
  "tf" | "range" | "selectedRange" | "from" | "today"
>;

interface ParallelGridProps {
  axis: GridAxis;
  series: readonly TimelineSeriesDef[];
  /** 全期間の系列（表示期間で切っていないもの）。足への集計に要る */
  seriesById: Record<TimelineSeriesId, TimelineSeriesData>;
  /**
   * 本人（サイトの持ち主）だけに出す騰落レシオ（25日）。**本人でなければ
   * page が null を渡し、札そのものを描かない。**ここは受け取ったものを
   * 描くだけで、本人かどうかは判定しない（判定は page と lib/adminApi）
   */
  ownerAdr?: FetchResult<OwnerAdvanceDecline> | null;
}

export const OWNER_ADR_TITLE = "騰落レシオ（25日・本人だけに表示）";
export const OWNER_ADR_SOURCE = "J-Quants API（JPX）、個人利用";
export const OWNER_ADR_NOTE =
  "東証プライムの銘柄について、直近25営業日の値上がり銘柄数の合計を値下がり銘柄数の合計で割り、100を掛けた値です。調整後終値を前営業日と比べ、変わらずと取引の無い銘柄は数えません。100は値上がりと値下がりが同じ数です。";
export const OWNER_ADR_SAMPLE_LABEL =
  "サンプルデータ（本物の値ではありません）";

/** 目盛りの右端。100 を真ん中に置く（境目の線は引かない。100 だけ） */
const OWNER_ADR_SCALE_MAX = 200;

/**
 * 本人だけの札。
 *
 * 出すのは「いまの値」と日付、100 の中立の線だけ。「買われすぎ」などの
 * 境目の線や、売買・行動の言葉は出さない。サンプルのときは値の上に
 * 「サンプルデータ（本物の値ではありません）」と必ず出す（本番では鍵が
 * 無いと札自体が出ないので、この表示は開発のときだけ見える）。
 */
function OwnerAdrTile({ data }: { data: FetchResult<OwnerAdvanceDecline> }) {
  const latest = data.ok ? data.data.latest : null;
  const value = latest?.value ?? null;
  const pos =
    value === null
      ? null
      : (Math.max(0, Math.min(OWNER_ADR_SCALE_MAX, value)) /
          OWNER_ADR_SCALE_MAX) *
        100;
  return (
    <li
      className="min-w-0 rounded-lg border border-theme-border p-2 sm:p-2.5"
      data-parallel-tile="owner-adr"
    >
      <div className="flex items-baseline justify-between gap-1">
        <h3 className="text-xs font-bold">{OWNER_ADR_TITLE}</h3>
      </div>
      {data.ok && data.data.kind === "sample" ? (
        <p
          className="mt-0.5 text-xs font-semibold text-theme-gold"
          data-owner-adr-sample="true"
        >
          {OWNER_ADR_SAMPLE_LABEL}
        </p>
      ) : null}
      {!data.ok ? (
        <p className="mt-2 text-xs text-ink-muted">取得できませんでした</p>
      ) : value === null || latest === null ? (
        <p className="mt-2 text-xs text-ink-muted">
          25営業日に満たないか、値下がりが無いため値を出せません
        </p>
      ) : (
        <>
          <p className="mt-0.5 text-sm font-semibold tabular-nums sm:text-base">
            {value.toFixed(1)}
            <span className="ml-1 text-[10px] font-normal text-ink-muted">
              {latest.date.slice(5).replace("-", "/")}
            </span>
          </p>
          <div
            className="relative mt-1 h-2 rounded-full bg-theme-gold-soft"
            role="img"
            aria-label={`${value.toFixed(1)}（100 が中立）`}
          >
            <span
              className="absolute inset-y-[-3px] left-1/2 w-px bg-ink-muted"
              data-owner-adr-baseline="100"
            />
            {pos !== null ? (
              <span
                className="absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-accent"
                style={{ left: `${pos}%` }}
              />
            ) : null}
          </div>
          <div className="flex justify-between text-[10px] tabular-nums text-ink-muted">
            <span>0</span>
            <span>100</span>
            <span>{OWNER_ADR_SCALE_MAX}</span>
          </div>
        </>
      )}
      <p className="mt-1 text-xs leading-snug text-ink-muted">
        {OWNER_ADR_NOTE}
      </p>
      <p className="mt-0.5 text-xs text-ink-muted">出典：{OWNER_ADR_SOURCE}</p>
    </li>
  );
}

/** 足で平均をとる日次系列（ローソク足にしない。ヒーローの気温と同じ扱い） */
const MEAN_SERIES: ReadonlySet<TimelineSeriesId> = new Set(["temp", "precip"]);

const TF_MEAN_LABEL: Readonly<Record<Tf, string>> = {
  d: "日次",
  w: "週平均",
  m: "月平均",
  y: "年平均",
};

const TF_GAP_DAYS: Readonly<Record<Tf, number>> = {
  d: 7,
  w: 16,
  m: 45,
  y: 400,
};

export interface TileSeries {
  /** 選んだ足にまとめた（または元の頻度のままの）全期間の点 */
  readonly points: readonly DatePoint[];
  /** カードの頻度表示（「週足」「月平均」「月次のまま」など） */
  readonly barLabel: string;
  /** 系列の頻度が選んだ足より粗く、元の頻度のまま描いているか */
  readonly keptOriginal: boolean;
  /** 線を切る間隔（日）。これより離れた点どうしは結ばない */
  readonly gapDays: number;
}

/**
 * 1 系列を選んだ足に合わせる。ヒーローと同じ規則（上のコメント）。
 */
export function tileSeriesForTf(
  def: Pick<TimelineSeriesDef, "id" | "frequency">,
  points: readonly DatePoint[],
  tf: Tf,
): TileSeries {
  const mode = drawModeForFrequency(def.frequency, tf);
  if (mode === "weekly-points" || mode === "monthly-points") {
    return {
      points: aggregateClose(points, "d"),
      barLabel: `${frequencyLabel(def.frequency)}のまま`,
      keptOriginal: true,
      gapDays: maxGapDaysForFrequency(def.frequency),
    };
  }
  if (tf === "d") {
    return {
      points: aggregateClose(points, "d"),
      barLabel: frequencyLabel(def.frequency),
      keptOriginal: false,
      gapDays: maxGapDaysForFrequency(def.frequency),
    };
  }
  const mean = MEAN_SERIES.has(def.id);
  return {
    points: mean ? aggregateMean(points, tf) : aggregateClose(points, tf),
    barLabel: mean ? TF_MEAN_LABEL[tf] : TF_LABEL[tf],
    keptOriginal: false,
    gapDays: TF_GAP_DAYS[tf],
  };
}

/** 位置を測る長さ。ヒーローの positionWord と同じ 5 年（rangeWindow("5y")） */
export const POSITION_LOOKBACK_DAYS = RANGES["5y"].days;

export type TileState = "failed" | "no-value-in-period" | "drawn";

export interface TileView {
  readonly state: TileState;
  /** 描く点。表示期間の点の前に、期間の直前の 1 点（左端につなぐ用）を含む */
  readonly drawPoints: readonly DatePoint[];
  /** 表示期間に入っている点の数（左端につなぐ点は数えない） */
  readonly inPeriod: number;
  /** 今日までで最後の点（表示期間の外でもよい） */
  readonly latest: DatePoint | null;
  /** 過去 5 年の中での最後の点の位置。点が 10 未満なら null */
  readonly position: LongRunPosition | null;
}

/**
 * カードに出すものを決める。
 *
 * - **取得の失敗と「この期間に値が無い」を分ける。**以前は表示期間に
 *   2 点無いと一律「取得できませんでした」と出していた。月次の系列は
 *   月初（YYYY-MM-01）の日付で、公表も 1〜3 か月遅れるので、3 か月表示
 *   では 0〜2 点しか入らない（東京都のマンション価格指数は 0 点、
 *   CPI 自動車は 1 点、景気ウォッチャーは 2 点だった。2026-12-09 実測）
 * - 表示期間の直前の 1 点を左端につなぐ（ヒーローの月次行と同じ。
 *   dateToX が左端に寄せる）。1 点だけでも線の向きが見える
 * - 位置は表示期間ではなく過去 5 年で測る（ヒーローの positionWord と
 *   同じ長さ）。3 か月の月次 2 点の中の位置には意味が無い
 */
export function tileView(
  ok: boolean,
  tile: TileSeries,
  axis: GridAxis,
): TileView {
  const upToToday = tile.points.filter((p) => p.date <= axis.today);
  if (!ok || upToToday.length === 0) {
    return {
      state: "failed",
      drawPoints: [],
      inPeriod: 0,
      latest: null,
      position: null,
    };
  }
  const latest = upToToday[upToToday.length - 1];
  const lookbackFrom = addDays(axis.today, -POSITION_LOOKBACK_DAYS);
  const position = longRunPercentile(
    upToToday.filter((p) => p.date >= lookbackFrom),
  );
  const visible = upToToday.filter((p) => p.date >= axis.from);
  if (visible.length === 0) {
    return {
      state: "no-value-in-period",
      drawPoints: [],
      inPeriod: 0,
      latest,
      position,
    };
  }
  const before = upToToday.filter((p) => p.date < axis.from);
  const connector = before.length > 0 ? [before[before.length - 1]] : [];
  return {
    state: "drawn",
    drawPoints: [...connector, ...visible],
    inPeriod: visible.length,
    latest,
    position,
  };
}

/**
 * 位置を測った長さの書き方。5 年ぶんあれば「5年」、手元の系列が短ければ
 * 実際に使った始まりを書く。
 *
 * 気温・降水量は表示期間ぶんしか取得していない（気象庁の頁を月ごとに読む
 * ので、5 年を毎回は取りに行かない）。3 か月表示では 92 点しか無いのに
 * 「5年の中の位置」と書いていた（2026-12-09 にブラウザで見て気付いた）。
 * 始まりが 5 年前より 45 日以上あとなら、その日を書く。
 */
export function positionSpanLabel(
  position: Pick<LongRunPosition, "from">,
  today: string,
): string {
  const fiveYearsAgo = addDays(today, -POSITION_LOOKBACK_DAYS);
  if (position.from <= addDays(fiveYearsAgo, 45)) return "5年";
  const [y, m, d] = position.from.split("-");
  return `${y}/${Number(m)}/${Number(d)}以降`;
}

/** 月次・年足の値は「何月分」、それ以外は日付で書く */
export function latestDateLabel(
  date: string,
  monthly: boolean,
  today: string,
): string {
  const [y, m, d] = date.split("-");
  if (monthly) return `${y}年${Number(m)}月分`;
  if (y !== today.slice(0, 4)) return `${y}/${m}/${d}`;
  return `${m}/${d}`;
}

/**
 * 格子だけで使う表示名。**ほかの欄（重ね描き・相関・タイル）の名前は変えない。**
 *
 * cot-es の元の表示名は「E-mini S&P 500 COT」（marketSources.ts の
 * shortLabel。正式名は「E-mini S&P 500先物（CME）レバレッジ系ファンドの
 * 純建玉比率」）。データは CFTC の建玉で、S&P 500 の値ではない。並べる
 * 格子に指数名が出ると、指数そのものを並べているように読めるので、
 * 格子では中立な名前にした（2026-12-09。最終判断は本人）。
 */
export const GRID_LABEL_OVERRIDES: Readonly<
  Partial<Record<TimelineSeriesId, string>>
> = {
  "cot-es": "米株先物の投機筋の持ち高（CFTC）",
};

export function gridLabel(
  def: Pick<TimelineSeriesDef, "id" | "label">,
): string {
  return GRID_LABEL_OVERRIDES[def.id] ?? def.label;
}

function formatValue(v: number): string {
  const a = Math.abs(v);
  if (a >= 1000) return v.toLocaleString("ja-JP", { maximumFractionDigits: 0 });
  if (a >= 100) return v.toFixed(1);
  if (a >= 10) return v.toFixed(2);
  return v.toFixed(3);
}

function pointsAttr(pts: readonly PolylinePoint[]): string {
  return pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");
}

/**
 * 横軸の両端の日付（左端・右端）。
 *
 * 以前は SVG の中に目盛りの数だけ文字を置いていた（3 か月で 7、1 年で 13）。
 * SVG は札の幅に合わせて縮むので、スマホ（札 約 150px）では字が 5px 前後に
 * なって重なり、端の文字は札の外へ切れていた（タブレット 820px でも 1 本
 * 切れていた。2026-12-09 に実測）。文字は HTML で両端の 2 つだけにし、左寄せ・
 * 右寄せで置くので、どの幅でも重ならず切れない。目盛りの縦線は SVG に残す。
 */
export function axisEndLabels(axis: GridAxis): [string, string] {
  const fmt = (iso: string) => {
    const [y, m, d] = iso.split("-");
    return axis.range === "3m"
      ? `${Number(m)}/${Number(d)}`
      : `${y}/${Number(m)}`;
  };
  return [fmt(axis.from), fmt(axis.today)];
}

function MiniChart({
  label,
  points,
  gapDays,
  axis,
}: {
  label: string;
  points: readonly DatePoint[];
  gapDays: number;
  axis: GridAxis;
}) {
  const { from, today: to } = axis;
  let min = Infinity;
  let max = -Infinity;
  for (const p of points) {
    if (p.value < min) min = p.value;
    if (p.value > max) max = p.value;
  }
  const poly: PolylinePoint[] = points.map((p) => ({
    date: p.date,
    value: p.value,
    x: dateToX(p.date, from, to, PAD_L, PLOT_W),
    y: valueToY(p.value, min, max, PLOT_TOP, PLOT_H),
  }));
  const segments = splitByGap(poly, gapDays);
  const ticks = buildXTicks(axis.range, from, to, PAD_L, PLOT_W);
  const last = poly[poly.length - 1];
  const aria = `${label}の推移（${from}〜${to}）`;

  const [startLabel, endLabel] = axisEndLabels(axis);
  return (
    <div>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={aria}
        className="h-auto w-full"
        data-parallel-chart="true"
      >
        <title>{aria}</title>
        {ticks.map((t) => (
          <g key={t.date}>
            <line
              x1={t.x}
              x2={t.x}
              y1={PLOT_TOP}
              y2={PLOT_TOP + PLOT_H}
              stroke="currentColor"
              strokeOpacity={0.15}
              strokeWidth={1}
              className="text-ink-muted"
            />
          </g>
        ))}
        {segments.map((seg) =>
          seg.length === 1 ? (
            <circle
              key={seg[0].date}
              cx={seg[0].x}
              cy={seg[0].y}
              r={1.8}
              fill="currentColor"
              className="text-accent"
            />
          ) : (
            <polyline
              key={seg[0].date}
              points={pointsAttr(seg)}
              fill="none"
              stroke="currentColor"
              strokeWidth={1.5}
              strokeLinejoin="round"
              strokeLinecap="round"
              className="text-accent"
            />
          ),
        )}
        {last ? (
          <circle
            cx={last.x}
            cy={last.y}
            r={3}
            fill="currentColor"
            className="text-theme-gold"
          />
        ) : null}
      </svg>
      <div
        className="flex justify-between text-[10px] tabular-nums text-ink-muted"
        data-parallel-axis="true"
      >
        <span>{startLabel}</span>
        <span>{endLabel}</span>
      </div>
    </div>
  );
}

function SeriesTile({
  data,
  axis,
}: {
  data: TimelineSeriesData;
  axis: GridAxis;
}) {
  const { def } = data;
  const tile = tileSeriesForTf(def, data.points, axis.tf);
  const view = tileView(data.ok, tile, axis);
  const monthlyLabel =
    def.frequency === "monthly" || axis.tf === "m" || axis.tf === "y";

  return (
    <li
      className="min-w-0 rounded-lg border border-theme-border p-2 sm:p-2.5"
      data-parallel-tile={def.id}
      data-parallel-state={view.state}
    >
      <div className="flex items-baseline justify-between gap-1">
        <h3 className="truncate text-xs font-bold" title={gridLabel(def)}>
          {gridLabel(def)}
        </h3>
        <span
          className="shrink-0 text-[10px] text-ink-muted"
          data-parallel-bar={tile.keptOriginal ? "original" : axis.tf}
          title={
            tile.keptOriginal
              ? `${frequencyLabel(def.frequency)}の系列なので、${TF_LABEL[axis.tf]}より細かくせず元の頻度で描いています`
              : undefined
          }
        >
          {tile.barLabel}
        </span>
      </div>
      {view.latest ? (
        <p className="mt-0.5 text-sm font-semibold tabular-nums sm:text-base">
          {formatValue(view.latest.value)}
          <span className="ml-0.5 text-[10px] font-normal text-ink-muted">
            {def.unit}
          </span>
          <span className="ml-1 text-[10px] font-normal text-ink-muted">
            {latestDateLabel(view.latest.date, monthlyLabel, axis.today)}
          </span>
        </p>
      ) : null}
      {view.state === "drawn" ? (
        <MiniChart
          label={gridLabel(def)}
          points={view.drawPoints}
          gapDays={tile.gapDays}
          axis={axis}
        />
      ) : null}
      {view.state === "failed" ? (
        <p className="mt-2 text-xs text-ink-muted">取得できませんでした</p>
      ) : null}
      {view.state === "no-value-in-period" ? (
        <p className="mt-1 text-xs leading-snug text-ink-muted">
          この期間に公表された値はまだありません（上の値が最新）。期間を広げると線が出ます
        </p>
      ) : null}
      {view.state !== "failed" ? (
        <p className="text-xs leading-snug text-ink-muted">
          {view.position
            ? `${positionSpanLabel(view.position, axis.today)}の中の位置 ${Math.round(view.position.percentile)}/100（${view.position.n}点）`
            : "5年の点が少なく位置は出しません"}
        </p>
      ) : null}
      <p className="mt-0.5 truncate text-xs text-ink-muted">
        出典：
        <a
          href={def.sourceUrl}
          rel="noopener"
          className="text-accent hover:underline"
        >
          {def.sourceName}
        </a>
      </p>
    </li>
  );
}

function RisingShareTile({
  series,
  seriesById,
  axis,
}: {
  series: readonly TimelineSeriesDef[];
  seriesById: Record<TimelineSeriesId, TimelineSeriesData>;
  axis: GridAxis;
}) {
  const usable = series
    .map((def) => seriesById[def.id])
    .filter((d) => d.ok && d.points.length >= 2);
  // 月ごとに数える（頻度の違う系列を 1 本 1 票にそろえる最も粗い共通の期）。
  // 全期間で数えてから、表示期間に入る月だけを出す。
  const fromMonth = axis.from.slice(0, 7);
  const toMonth = axis.today.slice(0, 7);
  const counts = breadthFromSeries(usable.map((d) => d.points)).filter(
    (c) => c.date >= fromMonth && c.date <= toMonth,
  );
  const shares = advanceShare(counts).filter(
    (s): s is { date: string; value: number } => s.value !== null,
  );

  return (
    <li
      className="col-span-2 min-w-0 rounded-lg border border-theme-border p-2 sm:col-span-3 sm:p-2.5 lg:col-span-4 2xl:col-span-6"
      data-parallel-tile="rising-share"
    >
      <h3 className="text-xs font-bold sm:text-sm">
        上がった指標の割合（月ごと）
      </h3>
      {shares.length === 0 ? (
        <p className="mt-1 text-xs text-ink-muted">
          月をまたぐ指標が足りないため出しません。
        </p>
      ) : (
        <ol className="mt-1.5 flex items-end gap-1 overflow-x-auto pb-1">
          {shares.map((s) => {
            const c = counts.find((x) => x.date === s.date);
            const total = c ? c.advances + c.declines + c.unchanged : 0;
            return (
              <li
                key={s.date}
                className="flex w-9 shrink-0 flex-col items-center gap-0.5"
                title={`${s.date}：${c?.advances ?? 0}/${total}本が上がった`}
              >
                <span className="text-[10px] tabular-nums text-ink-muted">
                  {Math.round(s.value)}%
                </span>
                <span className="relative block h-12 w-4 rounded-sm bg-theme-gold-soft">
                  <span
                    className="absolute inset-x-0 bottom-0 rounded-sm bg-theme-gold"
                    style={{ height: `${s.value}%` }}
                  />
                </span>
                <span className="text-[10px] tabular-nums text-ink-muted">
                  {s.date.slice(2).replace("-", "/")}
                </span>
              </li>
            );
          })}
        </ol>
      )}
      <p className="mt-1 text-xs leading-snug text-ink-muted">
        {RISING_SHARE_NOTE}
      </p>
    </li>
  );
}

export function ParallelGrid({
  axis,
  series,
  seriesById,
  ownerAdr = null,
}: ParallelGridProps) {
  const expandNote = rangeAutoExpandNote(axis.selectedRange, axis.tf);
  return (
    <section
      id="parallel"
      aria-labelledby="parallel-heading"
      className="wg-card space-y-3 p-3 sm:p-5"
    >
      <div className="space-y-1">
        <h2 id="parallel-heading" className="text-sm font-bold sm:text-base">
          並べて見る（全{series.length}指標・同じ期間）
        </h2>
        <p className="text-xs text-ink-muted" data-parallel-period="true">
          対象期間：{RANGES[axis.range].label}・{TF_LABEL[axis.tf]}（{axis.from}
          〜{axis.today}）{expandNote ? `。${expandNote}` : ""}
          。上の「いまの要点」と同じ期間・足です
        </p>
      </div>
      <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-3 lg:grid-cols-4 2xl:grid-cols-6">
        <RisingShareTile series={series} seriesById={seriesById} axis={axis} />
        {ownerAdr ? <OwnerAdrTile data={ownerAdr} /> : null}
        {series.map((def) => (
          <SeriesTile key={def.id} data={seriesById[def.id]} axis={axis} />
        ))}
      </ul>
      <p className="text-xs leading-relaxed text-ink-muted">{PARALLEL_NOTE}</p>
    </section>
  );
}
