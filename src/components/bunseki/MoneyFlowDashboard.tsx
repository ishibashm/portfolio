"use client";

import { useMemo, useState } from "react";
import {
  JAPAN_MONEY_FLOW,
  MONEY_FLOW_SNAPSHOT_DATE,
  type MoneyFlowPoint,
  type MoneyFlowSeries,
} from "@/data/japanMoneyFlow";
import {
  burdenRatio,
  futureCost,
  monthlyMortgagePayment,
  priceIncomeRatio,
  totalRentCost,
} from "@/lib/bunseki/lifeCalculators";
import { HOME_SCROLL_STATE_FIELD } from "@/components/home/ScrollReset";

type Range = "1" | "5" | "10" | "30" | "all";
type Mode = "actual" | "yoy" | "index" | "gdp";

const RANGE_LABEL: Record<Range, string> = {
  "1": "1年",
  "5": "5年",
  "10": "10年",
  "30": "30年",
  all: "全期間",
};
const GROUP_LABEL = {
  money: "通貨・信用",
  government: "政府",
  company: "企業",
  household: "家計",
} as const;

function yearOf(date: string): number {
  return Number(date.slice(0, 4));
}

function previousYearSamePeriod(date: string): string | null {
  const match = /^(\d{4})(.*)$/.exec(date);
  if (!match) return null;
  return `${Number(match[1]) - 1}${match[2]}`;
}

/** 名目GDP（年度値）と対象期間をそろえられる点だけ年度を返す。 */
function fiscalYearForGdp(
  series: MoneyFlowSeries,
  point: MoneyFlowPoint,
): number | null {
  const month = /^(\d{4})-(\d{2})$/.exec(point.date);
  if (month) {
    // 月次・四半期の残高は、年度末に一致する3月だけを、その終了年度と比べる。
    return series.kind === "stock" && month[2] === "03"
      ? Number(month[1]) - 1
      : null;
  }
  // 年だけの系列でも、暦年値を年度GDPへ読み替えない。
  return series.frequency.includes("年度") || series.coverage.includes("年度")
    ? yearOf(point.date)
    : null;
}

export function transformMoneyFlowPoints(
  series: MoneyFlowSeries,
  range: Range,
  mode: Mode,
): readonly MoneyFlowPoint[] {
  const lastYear = yearOf(series.points.at(-1)?.date ?? "0");
  const from = range === "all" ? -Infinity : lastYear - Number(range);
  const visible = series.points.filter((point) => yearOf(point.date) >= from);
  if (mode === "actual") return visible;
  // 比率（%やGDP比、前年比）をさらに前年比・期間初=100・GDP比にすると、
  // 符号の反転や0割りで意味のない数字になるため、欠測として扱う。
  // もとからGDP比で公表された系列だけはGDP比表示でそのまま見せる。
  if (series.kind === "ratio") {
    return mode === "gdp" && series.unit.includes("GDP比") ? visible : [];
  }
  if (mode === "index") {
    const base = visible[0]?.value;
    if (base === undefined || base === 0) return [];
    return visible.map((point) => ({
      ...point,
      value: (point.value / base) * 100,
    }));
  }
  if (mode === "yoy") {
    return visible.flatMap((point) => {
      const previousDate = previousYearSamePeriod(point.date);
      const previous = previousDate
        ? series.points.find((candidate) => candidate.date === previousDate)
        : undefined;
      if (!previous || previous.value === 0) return [];
      return [{ ...point, value: (point.value / previous.value - 1) * 100 }];
    });
  }
  // GDP比は分子も兆円で公表された残高・フローだけ。円/世帯や指数を
  // GDPで割ると単位のない数字に見えてしまうため、欠測として扱う。
  if (!series.unit.startsWith("兆円") || series.id === "real-gdp") return [];
  const nominalGdp = JAPAN_MONEY_FLOW.find((item) => item.id === "nominal-gdp");
  return visible.flatMap((point) => {
    const fiscalYear = fiscalYearForGdp(series, point);
    if (fiscalYear === null) return [];
    const gdp = nominalGdp?.points.find(
      (candidate) => yearOf(candidate.date) === fiscalYear,
    );
    return gdp && gdp.value !== 0
      ? [{ ...point, value: (point.value / gdp.value) * 100 }]
      : [];
  });
}

export const MONEY_FLOW_EVENTS = [
  { year: 1997, label: "1997 消費税率5%へ引上げ（4月）" },
  { year: 2008, label: "2008 リーマン・ショック（9月）" },
  { year: 2011, label: "2011 東日本大震災（3月）" },
  { year: 2013, label: "2013 量的・質的金融緩和（4月）" },
  { year: 2019, label: "2019 消費税率10%へ引上げ（10月）" },
  { year: 2020, label: "2020 新型コロナ感染拡大（春）" },
  { year: 2024, label: "2024 マイナス金利解除（3月）" },
] as const;

export interface MoneyFlowEventWindow {
  readonly before: MoneyFlowPoint | null;
  readonly after: MoneyFlowPoint | null;
  /** 直後 − 直前（系列の単位のまま）。どちらかが欠測なら null。 */
  readonly diff: number | null;
  /** 変化率 %。比率系列や直前が0以下のときは null。 */
  readonly changePct: number | null;
}

/**
 * イベント年をまたぐ直前・直後の実測点。イベント年そのもの（年度系列では
 * 前後が混ざる）は使わず、前後の年に観測がなければ null のまま返す。
 */
export function moneyFlowEventWindow(
  series: MoneyFlowSeries,
  eventYear: number,
): MoneyFlowEventWindow {
  const before =
    [...series.points]
      .reverse()
      .find((point) => yearOf(point.date) < eventYear) ?? null;
  const after =
    series.points.find((point) => yearOf(point.date) > eventYear) ?? null;
  const diff = before && after ? after.value - before.value : null;
  const changePct =
    before && after && series.kind !== "ratio" && before.value > 0
      ? (after.value / before.value - 1) * 100
      : null;
  return { before, after, diff, changePct };
}

function signed(value: number): string {
  return `${value > 0 ? "+" : ""}${fmt(value)}`;
}

function MiniLine({
  points,
  label,
}: {
  points: readonly MoneyFlowPoint[];
  label: string;
}) {
  if (points.length < 2)
    return (
      <p className="py-7 text-xs text-ink-muted">比較できる観測がありません</p>
    );
  const values = points.map((point) => point.value);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const path = points
    .map((point, index) => {
      const x = (index / Math.max(1, points.length - 1)) * 600;
      const y = 150 - ((point.value - min) / span) * 130;
      return `${index ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
  return (
    <svg
      viewBox="0 0 600 170"
      role="img"
      aria-label={`${label}の時系列`}
      className="h-auto w-full min-w-[320px]"
    >
      <line x1="0" x2="600" y1="150" y2="150" className="stroke-theme-border" />
      <path
        d={path}
        fill="none"
        stroke="currentColor"
        strokeWidth="3"
        vectorEffect="non-scaling-stroke"
        className="text-accent dark:text-[#D8B76E]"
      />
      <text x="2" y="166" className="fill-ink-muted text-[11px]">
        {points[0].date}
      </text>
      <text
        x="598"
        y="166"
        textAnchor="end"
        className="fill-ink-muted text-[11px]"
      >
        {points.at(-1)?.date}
      </text>
    </svg>
  );
}

function fmt(value: number): string {
  return Math.abs(value) >= 1000
    ? value.toLocaleString("ja-JP", { maximumFractionDigits: 1 })
    : value.toLocaleString("ja-JP", { maximumFractionDigits: 2 });
}

function rememberHomeScrollPosition() {
  const state = window.history.state as Record<string, unknown> | null;
  window.history.replaceState(
    { ...(state ?? {}), [HOME_SCROLL_STATE_FIELD]: window.scrollY },
    "",
  );
}

const ACTIONS = [
  {
    title: "住宅購入",
    text: "返済額と金利+1%、価格所得比を先に試算します。",
    href: "#life-housing",
    link: "毎月返済と購入支出を試算する",
  },
  {
    title: "賃貸・引越し",
    text: "家賃と2年ごとの更新費を含む総額を、購入と同じ期間で比べます。",
    href: "#life-rent-result",
    link: "賃貸支出を同じ期間で比べる",
  },
  {
    title: "買い物",
    text: "CPIは平均です。自分の生活費には想定物価上昇率を入れて確かめます。",
    href: "#life-purchasing-power",
    link: "将来の生活費と購買力を試算する",
  },
  {
    title: "転職",
    text: "求人の額面とは分けて、物価を差し引いた実質賃金の長期推移を見ます。",
    href: "#money-flow-series-real-wage",
    link: "実質賃金の推移を見る",
    seriesId: "real-wage",
  },
  {
    title: "資産形成",
    text: "家計全体の金融資産残高であり、個人の期待収益ではない点に注意して見ます。",
    href: "#money-flow-series-household-assets",
    link: "家計金融資産の推移を見る",
    seriesId: "household-assets",
  },
  {
    title: "起業",
    text: "資金調達の環境を見る入口として、民間企業向け貸出の残高を確認します。",
    href: "#money-flow-series-private-loans",
    link: "民間企業向け貸出の推移を見る",
    seriesId: "private-loans",
  },
] as const;

export function MoneyFlowDashboard() {
  const [selectedId, setSelectedId] = useState("jgb");
  const [range, setRange] = useState<Range>("30");
  const [mode, setMode] = useState<Mode>("actual");
  const [eventYear, setEventYear] = useState(2020);
  const selected =
    JAPAN_MONEY_FLOW.find((item) => item.id === selectedId) ??
    JAPAN_MONEY_FLOW[0];
  const points = useMemo(
    () => transformMoneyFlowPoints(selected, range, mode),
    [selected, range, mode],
  );
  const { before, after, diff, changePct } = moneyFlowEventWindow(
    selected,
    eventYear,
  );

  return (
    <section
      id="money-flow"
      className="wg-card space-y-5 p-4 sm:p-5"
      aria-labelledby="money-flow-heading"
    >
      <div className="space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <h2 id="money-flow-heading" className="text-xl font-bold">
            日本のお金の流れ
          </h2>
          <span className="wg-chip">保存済み公的実データ</span>
          <span className="wg-chip">{MONEY_FLOW_SNAPSHOT_DATE}確認</span>
        </div>
        <p className="max-w-[90ch] text-xs leading-relaxed text-ink-muted">
          残高（ある時点の量）とフロー（一定期間の量）を分けて表示します。並行して動いても因果関係とは限りません。欠測は推測せず、その理由を表示します。
        </p>
      </div>

      <div className="grid gap-4 xl:grid-cols-[minmax(260px,0.8fr)_minmax(0,1.4fr)]">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-2">
          {JAPAN_MONEY_FLOW.map((item) => {
            const latest = item.points.at(-1);
            return (
              <button
                key={item.id}
                id={`money-flow-series-${item.id}`}
                type="button"
                onClick={() => setSelectedId(item.id)}
                aria-pressed={item.id === selected.id}
                className={`scroll-mt-20 rounded-xl border p-2.5 text-left ${item.id === selected.id ? "border-theme-gold bg-theme-gold-soft/40" : "border-theme-border bg-background"}`}
              >
                <span className="block text-[10px] font-semibold text-ink-muted">
                  {GROUP_LABEL[item.group]}・
                  {item.kind === "stock"
                    ? "残高"
                    : item.kind === "flow"
                      ? "フロー"
                      : "比率/指数"}
                </span>
                <span className="block text-xs font-bold text-ink">
                  {item.label}
                </span>
                <span className="block truncate font-mono text-xs tabular-nums text-accent dark:text-[#D8B76E]">
                  {latest
                    ? `${fmt(latest.value)} ${item.unit}`
                    : "欠測（補完なし）"}
                </span>
              </button>
            );
          })}
        </div>

        <div className="min-w-0 space-y-3 rounded-xl border border-theme-border bg-theme-subtle/30 p-3">
          <div className="flex flex-wrap gap-2">
            {(Object.keys(RANGE_LABEL) as Range[]).map((key) => (
              <button
                key={key}
                type="button"
                onClick={() => setRange(key)}
                aria-pressed={range === key}
                className={
                  range === key
                    ? "rounded-full bg-accent px-3 py-1 text-xs font-bold text-on-accent"
                    : "rounded-full border border-theme-border px-3 py-1 text-xs text-ink-muted"
                }
              >
                {RANGE_LABEL[key]}
              </button>
            ))}
          </div>
          <div
            className="flex flex-wrap gap-2"
            role="group"
            aria-label="値の表示方法"
          >
            {(
              [
                ["actual", "実額"],
                ["yoy", "前年比"],
                ["index", "期間初=100"],
                ["gdp", "GDP比"],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setMode(key)}
                aria-pressed={mode === key}
                className={
                  mode === key
                    ? "rounded-full border border-theme-gold bg-theme-gold-soft px-3 py-1 text-xs font-bold"
                    : "rounded-full border border-theme-border px-3 py-1 text-xs text-ink-muted"
                }
              >
                {label}
              </button>
            ))}
          </div>
          <div className="overflow-x-auto">
            <MiniLine points={points} label={selected.label} />
          </div>
          <p className="text-xs leading-relaxed text-ink-muted">
            前年比は前年の同じ月・四半期・年度がある点だけを比較します。GDP比は年度フロー・年度末残高と3月末残高だけを、同じ年度の名目GDPで計算します。期間をそろえられない点は表示しません。
          </p>
          <p className="text-xs font-semibold text-ink">
            {selected.label}：
            {points.at(-1)
              ? `${fmt(points.at(-1)!.value)} ${mode === "actual" ? selected.unit : mode === "yoy" || mode === "gdp" ? "%" : ""}`
              : selected.kind === "ratio"
                ? "比率の系列は公表値のまま見るため、この表示方法では変換しません（実額で表示してください）"
                : "この表示方法に必要な観測がありません"}
          </p>
          <dl className="grid gap-1 text-xs sm:grid-cols-2">
            <div className="min-w-0">
              <dt className="font-semibold">対象期間・頻度</dt>
              <dd className="break-words text-ink-muted [overflow-wrap:anywhere]">
                {selected.coverage}・{selected.frequency}
                <span className="block">最新観測：{selected.observedAt}</span>
              </dd>
            </div>
            <div className="min-w-0">
              <dt className="font-semibold">出典・単位</dt>
              <dd className="break-words text-ink-muted [overflow-wrap:anywhere]">
                <a
                  href={selected.sourceUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="text-accent underline"
                >
                  {selected.source}
                </a>
                ・{selected.unit}
              </dd>
            </div>
            <div className="min-w-0">
              <dt className="font-semibold">更新方法・取得日</dt>
              <dd className="break-words text-ink-muted [overflow-wrap:anywhere]">
                {selected.updateMethod}（{selected.retrievedAt}取得・照合）
              </dd>
            </div>
            <div className="min-w-0">
              <dt className="font-semibold">注意・欠測</dt>
              <dd className="break-words text-ink-muted [overflow-wrap:anywhere]">
                {selected.missing ?? selected.note}
                {selected.unpublished ? ` ${selected.unpublished}` : null}
              </dd>
            </div>
          </dl>
        </div>
      </div>

      <div className="rounded-xl border border-theme-border p-3">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-sm font-bold">経済イベント前後（記述比較）</h3>
          <select
            value={eventYear}
            onChange={(event) => setEventYear(Number(event.target.value))}
            aria-label="比較する経済イベント"
            className="max-w-full rounded-lg border border-theme-border bg-background px-2 py-1 text-xs"
          >
            {MONEY_FLOW_EVENTS.map((item) => (
              <option key={item.year} value={item.year}>
                {item.label}
              </option>
            ))}
          </select>
        </div>
        <p className="mt-2 text-xs text-ink-muted">
          直前：{before ? `${before.date} ${fmt(before.value)}` : "観測なし"}
          {" ／ "}直後：
          {after ? `${after.date} ${fmt(after.value)}` : "観測なし"}
          {diff !== null
            ? `（差 ${signed(diff)} ${selected.unit}${changePct !== null ? `、${signed(changePct)}%` : ""}）`
            : "（比較できる観測がありません）"}
          {after === null && selected.unpublished
            ? selected.unpublished.replace(/。$/, "")
            : null}
          。イベント年は前後が混ざるため除き、前後の年の実測値だけを並べています。前後差だけでイベントが変化を起こしたとは判断できません。
        </p>
        <p className="mt-1 text-xs text-ink-muted">
          {selected.label}は
          {selected.kind === "stock"
            ? "残高（期末などある時点の量）"
            : selected.kind === "flow"
              ? "フロー（1年間などの量）"
              : "比率・指数"}
          です。残高とフローは単位の意味が違うため、同じ物差しで差を比べないでください。
        </p>
      </div>

      <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
        {ACTIONS.map((action) => (
          <div
            key={action.title}
            className="rounded-xl border border-theme-gold/50 bg-theme-gold-soft/20 p-3"
          >
            <h3 className="text-sm font-bold">しるべ：{action.title}</h3>
            <p className="mt-1 text-xs text-ink-muted">{action.text}</p>
            <a
              href={action.href}
              onClick={() => {
                if ("seriesId" in action) setSelectedId(action.seriesId);
              }}
              className="mt-2 inline-block text-xs font-semibold text-accent underline"
            >
              {action.link} →
            </a>
          </div>
        ))}
      </div>

      <LifeCalculators />
    </section>
  );
}

function NumericInput({
  label,
  value,
  onChange,
  suffix,
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
  suffix: string;
}) {
  return (
    <label className="space-y-1 text-xs">
      <span className="font-semibold">{label}</span>
      <span className="flex items-center gap-1">
        <input
          type="number"
          min="0"
          value={value}
          onChange={(event) => onChange(Number(event.target.value))}
          className="min-w-0 flex-1 rounded-lg border border-theme-border bg-background px-2 py-1.5 tabular-nums"
        />
        <span className="text-ink-muted">{suffix}</span>
      </span>
    </label>
  );
}

function LifeCalculators() {
  const [priceMan, setPriceMan] = useState(4500);
  const [downMan, setDownMan] = useState(500);
  const [incomeMan, setIncomeMan] = useState(650);
  const [rate, setRate] = useState(1.2);
  const [years, setYears] = useState(35);
  const [rentMan, setRentMan] = useState(13);
  const [livingMan, setLivingMan] = useState(28);
  const [inflation, setInflation] = useState(2);
  const principal = Math.max(0, priceMan - downMan) * 10000;
  const payment = monthlyMortgagePayment(principal, rate, years);
  const stressed = monthlyMortgagePayment(principal, rate + 1, years);
  const rentTotal = totalRentCost(rentMan * 10000, years);
  const buyCashOut = payment * years * 12 + downMan * 10000;
  return (
    <div
      id="life-calculators"
      className="scroll-mt-20 space-y-3 border-t border-theme-border pt-5"
    >
      <div>
        <h3 className="text-lg font-bold">暮らしの試算</h3>
        <p className="text-xs text-ink-muted">
          入力は端末内の計算だけに使い、保存・送信しません。税、保険、修繕、売却価格は含まない概算で、融資・投資の個別助言ではありません。
        </p>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <div
          id="life-housing"
          className="scroll-mt-20 rounded-xl border border-theme-border p-3"
        >
          <h4 className="text-sm font-bold">住宅購入・賃貸</h4>
          <div className="mt-3 grid grid-cols-2 gap-3">
            <NumericInput
              label="住宅価格"
              value={priceMan}
              onChange={setPriceMan}
              suffix="万円"
            />
            <NumericInput
              label="頭金"
              value={downMan}
              onChange={setDownMan}
              suffix="万円"
            />
            <NumericInput
              label="年収"
              value={incomeMan}
              onChange={setIncomeMan}
              suffix="万円"
            />
            <NumericInput
              label="金利"
              value={rate}
              onChange={setRate}
              suffix="%"
            />
            <NumericInput
              label="比較期間"
              value={years}
              onChange={setYears}
              suffix="年"
            />
            <NumericInput
              label="家賃"
              value={rentMan}
              onChange={setRentMan}
              suffix="万円/月"
            />
          </div>
          <p className="mt-3 text-xs font-semibold text-ink">
            購入と賃貸の比較期間：{years}年
          </p>
          <dl className="mt-2 grid grid-cols-2 gap-2 text-xs">
            <div>
              <dt className="text-ink-muted">毎月返済</dt>
              <dd className="font-bold">
                {Math.round(payment).toLocaleString()}円
              </dd>
            </div>
            <div>
              <dt className="text-ink-muted">金利+1%</dt>
              <dd className="font-bold">
                {Math.round(stressed).toLocaleString()}円（+
                {Math.round(stressed - payment).toLocaleString()}円）
              </dd>
            </div>
            <div>
              <dt className="text-ink-muted">返済負担率</dt>
              <dd className="font-bold">
                {burdenRatio(payment, incomeMan * 10000).toFixed(1)}%
              </dd>
            </div>
            <div>
              <dt className="text-ink-muted">住宅価格所得比</dt>
              <dd className="font-bold">
                {priceIncomeRatio(priceMan, incomeMan).toFixed(1)}倍
              </dd>
            </div>
            <div>
              <dt className="text-ink-muted">
                購入の現金支出概算（{years}年）
              </dt>
              <dd className="font-bold">
                {Math.round(buyCashOut / 10000).toLocaleString()}万円
              </dd>
              <dd className="mt-1 text-[10px] leading-relaxed text-ink-muted">
                頭金 + 毎月返済 × 12か月 × {years}年
              </dd>
            </div>
            <div id="life-rent-result" className="scroll-mt-20">
              <dt className="text-ink-muted">賃貸の支出概算（{years}年）</dt>
              <dd className="font-bold">
                {Math.round(rentTotal / 10000).toLocaleString()}万円
              </dd>
              <dd className="mt-1 text-[10px] leading-relaxed text-ink-muted">
                家賃 × 12か月 × {years}年 + 2年ごとに家賃1か月分の更新費（
                {Math.floor(Math.max(0, years) / 2)}回）
              </dd>
            </div>
          </dl>
        </div>
        <div
          id="life-purchasing-power"
          className="scroll-mt-20 rounded-xl border border-theme-border p-3"
        >
          <h4 className="text-sm font-bold">生活費と購買力</h4>
          <div className="mt-3 grid grid-cols-2 gap-3">
            <NumericInput
              label="今の生活費"
              value={livingMan}
              onChange={setLivingMan}
              suffix="万円/月"
            />
            <NumericInput
              label="想定物価上昇"
              value={inflation}
              onChange={setInflation}
              suffix="%/年"
            />
          </div>
          <dl className="mt-3 grid grid-cols-2 gap-2 text-xs">
            <div>
              <dt className="text-ink-muted">5年後の同等生活費</dt>
              <dd className="font-bold">
                {futureCost(livingMan, inflation, 5).toFixed(1)}万円/月
              </dd>
            </div>
            <div>
              <dt className="text-ink-muted">10年後の同等生活費</dt>
              <dd className="font-bold">
                {futureCost(livingMan, inflation, 10).toFixed(1)}万円/月
              </dd>
            </div>
            <div className="col-span-2">
              <dt className="text-ink-muted">
                今の100万円の購買力（10年後価格換算）
              </dt>
              <dd className="font-bold">
                {(100 / (1 + inflation / 100) ** 10).toFixed(1)}万円相当
              </dd>
            </div>
          </dl>
          <p className="mt-3 text-xs text-ink-muted">
            CPIは平均です。住居・食料・教育など自分の比率を分けて家計簿で再確認してください。
          </p>
        </div>
      </div>
    </div>
  );
}

export function MoneyFlowHomeMini() {
  const ids = ["m2", "jgb", "cpi", "household-assets"];
  return (
    <div className="mt-3 border-t border-theme-border pt-3">
      <div className="flex items-baseline justify-between gap-2">
        <h5 className="text-xs font-bold">日本のお金の流れ</h5>
        <a
          href="/bunseki#money-flow"
          data-home-money-flow-link
          onClick={rememberHomeScrollPosition}
          className="text-xs font-semibold text-accent underline dark:text-[#D8B76E]"
        >
          長期比較と試算 →
        </a>
      </div>
      <div className="mt-2 grid grid-cols-2 gap-2">
        {ids.map((id) => {
          const item = JAPAN_MONEY_FLOW.find((series) => series.id === id)!;
          const latest = item.points.at(-1);
          const sparkPoints = item.points.slice(-10);
          const sparkValues = sparkPoints.map((point) => point.value);
          const sparkMin = Math.min(...sparkValues);
          const sparkSpan = Math.max(...sparkValues) - sparkMin || 1;
          const sparkPath = sparkPoints
            .map((point, index) => {
              const x = (index / Math.max(1, sparkPoints.length - 1)) * 100;
              const y = 28 - ((point.value - sparkMin) / sparkSpan) * 24;
              return `${index ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`;
            })
            .join(" ");
          return (
            <div
              key={id}
              className="rounded-lg border border-theme-border bg-theme-subtle/30 p-2"
            >
              <span className="block text-xs font-semibold text-ink-muted md:text-[10px]">
                {item.kind === "stock" ? "残高" : "物価"}
              </span>
              <span className="block text-xs font-bold">{item.label}</span>
              <span className="block truncate font-mono text-xs text-accent max-md:whitespace-normal dark:text-[#D8B76E]">
                {latest ? `${fmt(latest.value)} ${item.unit}` : "欠測"}
              </span>
              <span className="block text-xs text-ink-muted md:text-[10px]">
                {item.observedAt}
              </span>
              {sparkPoints.length > 1 ? (
                <svg
                  viewBox="0 0 100 32"
                  role="img"
                  aria-label={`${item.label}の推移`}
                  className="mt-1 h-8 w-full text-accent dark:text-[#D8B76E]"
                >
                  <path
                    d={sparkPath}
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    vectorEffect="non-scaling-stroke"
                  />
                </svg>
              ) : null}
            </div>
          );
        })}
      </div>
    </div>
  );
}
