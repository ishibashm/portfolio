import Link from "next/link";
import type { PrefectureStats } from "@/utils/marketStats";
import {
  type CostInput,
  type computeCost,
  type hedonicEstimate,
  rentPosition,
  yen,
} from "@/utils/relocationCostModel";

export interface MoveCostCardsProps {
  result: ReturnType<typeof computeCost>;
  input: CostInput;
  prefecture: PrefectureStats | null;
  hedonic: ReturnType<typeof hedonicEstimate>;
  snapshotNote: string | null;
  generatedAt: string;
}

const OVERLOOKED_ITEMS = [
  "退去時の原状回復・クリーニング費",
  "繁忙期（2〜4月）の引越し料金の上振れ",
  "旧居と新居の二重家賃（解約予告期間）",
  "カーテン・照明・家電・回線工事などの立ち上げ費",
] as const;

function formatJstDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const parts = new Intl.DateTimeFormat("ja-JP", {
    timeZone: "Asia/Tokyo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(d);
  const y = parts.find((p) => p.type === "year")?.value ?? "";
  const m = parts.find((p) => p.type === "month")?.value ?? "";
  const day = parts.find((p) => p.type === "day")?.value ?? "";
  return `${y}-${m}-${day}`;
}

function formatDeviation(pct: number): string {
  const abs = Math.abs(pct).toFixed(1);
  if (Math.abs(pct) < 0.05) return "±0.0%";
  return `${pct > 0 ? "+" : "−"}${abs}%`;
}

export function MoveCostCards({
  result,
  input,
  prefecture,
  hedonic,
  snapshotNote,
  generatedAt,
}: MoveCostCardsProps) {
  const marginPct = Math.round(input.margin * 100);
  const position = prefecture
    ? rentPosition(prefecture.rent, result.monthlyShown)
    : null;
  const explainedPct = hedonic
    ? Math.max(0, Math.min(100, hedonic.r2 * 100))
    : 0;
  const unexplainedPct = hedonic
    ? Math.max(0, Math.min(100, hedonic.unexplainedPct))
    : 100;

  return (
    <section className="space-y-6" aria-label="試算結果">
      <div className="grid gap-6 lg:grid-cols-3">
        {/* カード A */}
        <article className="wg-card flex flex-col justify-between gap-4 p-6">
          <div className="space-y-4">
            <h2 className="text-lg font-semibold text-accent">
              表示の月額と、住む期間の実質月額
            </h2>

            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-lg border border-theme-border bg-theme-subtle p-3">
                <p className="text-xs text-ink-muted">表示上の月額</p>
                <p className="mt-1 text-xl font-bold">
                  {yen(result.monthlyShown)}
                </p>
                <p className="mt-0.5 text-xs text-ink-muted">家賃＋管理費</p>
              </div>

              <div className="rounded-lg border border-theme-border bg-theme-accent-soft p-3">
                <p className="text-xs text-accent">実質月額</p>
                <p className="mt-1 text-xl font-bold text-accent">
                  {yen(result.effectiveMonthly)}
                </p>
                <p className="mt-0.5 text-xs text-ink-muted">
                  差 {result.extraPerMonth >= 0 ? "+" : ""}
                  {yen(result.extraPerMonth)}/月
                </p>
              </div>
            </div>

            <dl className="space-y-2 border-t border-theme-border pt-3 text-sm">
              <div className="flex items-baseline justify-between gap-2">
                <dt className="text-ink-muted">
                  {input.years}年の総支払額（{result.months}か月）
                </dt>
                <dd className="font-semibold">{yen(result.total)}</dd>
              </div>
              <div className="flex items-baseline justify-between gap-2">
                <dt className="text-ink-muted">初期費用（一時費除く）</dt>
                <dd className="font-medium">{yen(result.init)}</dd>
              </div>
              <div className="flex items-baseline justify-between gap-2">
                <dt className="text-ink-muted">想定の更新回数</dt>
                <dd className="font-medium">{result.renewals}回</dd>
              </div>
              {result.commuteHoursPerMonth !== null &&
                result.commuteHoursTotal !== null && (
                  <div className="flex items-baseline justify-between gap-2">
                    <dt className="text-ink-muted">通勤時間の目安</dt>
                    <dd className="text-right font-medium">
                      月約{result.commuteHoursPerMonth.toFixed(1)}時間
                      <span className="block text-xs text-ink-muted">
                        {input.years}年で約
                        {Math.round(result.commuteHoursTotal)}時間
                      </span>
                    </dd>
                  </div>
                )}
            </dl>

            {result.initIsPlaceholder && (
              <p className="rounded-lg border border-theme-border bg-theme-gold-soft p-3 text-xs text-theme-gold">
                初期費用は家賃の{input.initMonths}
                か月分で仮置きしています。見積書の金額に置き換えてください。
              </p>
            )}
          </div>

          <p className="rounded-lg bg-theme-accent-soft p-3 text-xs leading-relaxed text-ink-muted">
            表示の月額より、月あたり{yen(result.extraPerMonth)}
            ぶん初期費用や移動費が乗ってきます。別の候補と比べるときは、この『実質月額』と『月の移動時間』で並べると迷いにくいですよ。
          </p>
        </article>

        {/* カード B */}
        <article className="wg-card flex flex-col justify-between gap-4 p-6">
          <div className="space-y-4">
            <h2 className="text-lg font-semibold text-accent">
              県の相場モデルと、説明できない幅
            </h2>

            {hedonic ? (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-lg border border-theme-border bg-theme-subtle p-3">
                    <p className="text-xs text-ink-muted">理論家賃の目安</p>
                    <p className="mt-1 text-lg font-bold">
                      {yen(hedonic.theoretical)}
                    </p>
                  </div>
                  <div className="rounded-lg border border-theme-border bg-theme-subtle p-3">
                    <p className="text-xs text-ink-muted">モデルとの乖離率</p>
                    <p className="mt-1 text-lg font-bold text-accent">
                      {formatDeviation(hedonic.deviationPct)}
                    </p>
                  </div>
                </div>

                <p className="text-xs leading-relaxed text-ink-muted">
                  このモデルで説明できるのは全体の約
                  {(hedonic.r2 * 10).toFixed(1)}割。残りの約
                  {(hedonic.unexplainedPct / 10).toFixed(1)}
                  割は、日当たり・構造・設備・周辺環境など3変数以外の要因です。
                </p>

                <div className="space-y-1.5">
                  <div
                    className="flex h-3 w-full overflow-hidden rounded-full border border-theme-border"
                    role="img"
                    aria-label={`モデルで説明できる割合 ${explainedPct.toFixed(0)}%、説明できない割合 ${unexplainedPct.toFixed(0)}%`}
                  >
                    <div
                      className="h-full bg-accent"
                      style={{ width: `${explainedPct}%` }}
                    />
                    <div
                      className="h-full"
                      style={{
                        width: `${unexplainedPct}%`,
                        backgroundColor: "var(--chart-neutral)",
                      }}
                    />
                  </div>
                  <div className="flex justify-between text-xs text-ink-muted">
                    <span>説明できる幅（約{explainedPct.toFixed(0)}%）</span>
                    <span>
                      説明できない幅（約{unexplainedPct.toFixed(0)}%）
                    </span>
                  </div>
                </div>

                {hedonic.deviationPct < -10 && (
                  <p className="rounded-lg border border-theme-border bg-theme-gold-soft p-3 text-xs leading-relaxed text-theme-gold">
                    条件のわりに安く見えても、広さ・築年・駅徒歩の外にある理由（騒音・構造・設備・立地条件など）が価格に出ていることがあります。結論ではなく、内見で確かめるきっかけとして使ってくださいね。
                  </p>
                )}
              </div>
            ) : prefecture ? (
              <p className="rounded-lg bg-theme-subtle p-3 text-xs leading-relaxed text-ink-muted">
                {prefecture.hedonic === null
                  ? "この県は標本不足のため参考モデルを出せません。"
                  : "広さ・築年・駅徒歩を入れると、県の相場モデルと比べられます（任意）。"}
              </p>
            ) : (
              <p className="rounded-lg bg-theme-subtle p-3 text-xs leading-relaxed text-ink-muted">
                都道府県を選ぶと、県の家賃分布や相場モデルと比べられます（任意）。
              </p>
            )}

            {prefecture && position && (
              <div className="space-y-1.5 border-t border-theme-border pt-3 text-xs">
                <p className="font-medium">
                  {prefecture.prefecture}の家賃分布（あなたの月額：{position}）
                </p>
                <div className="flex flex-wrap gap-2 text-ink-muted">
                  <span className="wg-chip">
                    p25: {yen(prefecture.rent.p25)}
                  </span>
                  <span className="wg-chip">
                    中央値: {yen(prefecture.rent.median)}
                  </span>
                  <span className="wg-chip">
                    p75: {yen(prefecture.rent.p75)}
                  </span>
                </div>
              </div>
            )}
          </div>

          <div className="space-y-1 border-t border-theme-border pt-3 text-xs text-ink-muted">
            {snapshotNote && <p>{snapshotNote}</p>}
            <p>相場データの集計日：{formatJstDate(generatedAt)}（JST）</p>
          </div>
        </article>

        {/* カード C */}
        <article className="wg-card flex flex-col justify-between gap-4 p-6">
          <div className="space-y-4">
            <h2 className="text-lg font-semibold text-accent">
              見落としやすい費用と予備幅
            </h2>

            <ul className="list-disc space-y-1.5 pl-5 text-sm text-ink-muted">
              {OVERLOOKED_ITEMS.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>

            <div className="rounded-lg border border-theme-border bg-theme-gold-soft p-3 text-sm">
              <p className="text-xs text-theme-gold">総支払額のレンジ</p>
              <p className="mt-1 font-semibold">
                見積もりそのまま {yen(result.total)} 〜 予備幅{marginPct}%込み{" "}
                {yen(result.totalHigh)}
              </p>
            </div>

            {input.prepDays !== null && result.prepDaysHigh !== null && (
              <div className="rounded-lg border border-theme-border bg-theme-subtle p-3 text-sm">
                <p className="text-xs text-ink-muted">準備日数のレンジ</p>
                <p className="mt-1 font-medium">
                  見積もりそのまま {input.prepDays}日 〜 予備幅{marginPct}%込み{" "}
                  {result.prepDaysHigh}日
                </p>
              </div>
            )}
          </div>

          <p className="rounded-lg bg-theme-accent-soft p-3 text-xs leading-relaxed text-ink-muted">
            自分の予定どおりに進む前提で見積もると、たいてい少し足りなくなりがちです。あらかじめ『予備幅込みの上限』でも無理なく払えるか、先に確かめておくと安心ですよ。
          </p>
        </article>
      </div>

      {/* 方位判定との分離注記と関連リンク */}
      <footer className="wg-card space-y-4 p-6 text-sm text-ink-muted">
        <p className="leading-relaxed">
          家賃や初期費用は円と時間で確かめられる条件です。方位の吉凶は伝統的な占術の目安であり、科学的に効果が確認されたものではないため、別の枠で並べています。
        </p>
        <div className="flex flex-wrap gap-2 text-xs">
          <Link
            href="/blog/how-we-analyze-the-rental-market"
            className="wg-chip underline-offset-2 hover:underline"
          >
            家賃相場をどう出しているか
          </Link>
          <Link
            href="/blog/is-there-statistical-evidence-for-houi"
            className="wg-chip underline-offset-2 hover:underline"
          >
            方位や九星に統計的な裏づけはあるのか
          </Link>
          <Link
            href="/blog/what-this-tool-can-and-cannot-decide"
            className="wg-chip underline-offset-2 hover:underline"
          >
            この道具で決められること、決められないこと
          </Link>
          <Link
            href="/relocation/market"
            className="wg-chip underline-offset-2 hover:underline"
          >
            住まいの相場を見る
          </Link>
        </div>
      </footer>
    </section>
  );
}
