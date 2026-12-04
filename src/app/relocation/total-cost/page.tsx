import type { Metadata } from "next";
import Link from "next/link";
import marketStatsRaw from "@/data/marketStats.json";
import { MoveCostCards } from "@/components/relocation/MoveCostCards";
import { listingSnapshotNote } from "@/lib/listingFreshness";
import { INDEXED_ROBOTS, NOINDEX_ROBOTS } from "@/lib/siteStructure";
import { pageOpenGraph } from "@/lib/siteUrl";
import type { MarketStats } from "@/utils/marketStats";
import {
  computeCost,
  hedonicEstimate,
  parseCostInput,
  parseTolerantNumber,
} from "@/utils/relocationCostModel";

export const dynamic = "force-dynamic";

const PATH = "/relocation/total-cost";
const TITLE = "引越しの総額と見積もりの幅";
const DESCRIPTION =
  "毎月の家賃だけでなく、初期費用・引越し代・更新料・通勤を住む期間で割った実質月額と、相場モデルでは説明できない幅を並べて確かめます。";

const stats = marketStatsRaw as unknown as MarketStats;

type SearchParams = Record<string, string | string[] | undefined>;

function firstParam(sp: SearchParams, key: string): string | undefined {
  const v = sp[key];
  return Array.isArray(v) ? v[0] : v;
}

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}): Promise<Metadata> {
  const sp = await searchParams;
  const hasQuery = Object.values(sp).some((v) =>
    Array.isArray(v)
      ? v.some((item) => item.trim() !== "")
      : Boolean(v?.trim()),
  );

  return {
    title: TITLE,
    description: DESCRIPTION,
    alternates: { canonical: PATH },
    openGraph: pageOpenGraph(PATH, TITLE, DESCRIPTION),
    robots: hasQuery ? NOINDEX_ROBOTS : INDEXED_ROBOTS,
  };
}

export default async function MoveTotalCostPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const sp = await searchParams;
  const q: Record<string, string | undefined> = {
    pref: firstParam(sp, "pref"),
    rent: firstParam(sp, "rent"),
    mgmt: firstParam(sp, "mgmt"),
    years: firstParam(sp, "years"),
    initCost: firstParam(sp, "initCost"),
    initMonths: firstParam(sp, "initMonths"),
    moveCost: firstParam(sp, "moveCost"),
    renewFee: firstParam(sp, "renewFee"),
    commuteFare: firstParam(sp, "commuteFare"),
    oneWayMin: firstParam(sp, "oneWayMin"),
    workDays: firstParam(sp, "workDays"),
    prepDays: firstParam(sp, "prepDays"),
    area: firstParam(sp, "area"),
    age: firstParam(sp, "age"),
    walk: firstParam(sp, "walk"),
    margin: firstParam(sp, "margin"),
  };

  const hasSubmitted =
    q.rent !== undefined ||
    Object.entries(q).some(
      ([k, v]) => k !== "pref" && v !== undefined && v !== "",
    );

  const parsed = hasSubmitted ? parseCostInput(q) : null;
  const selectedPref =
    q.pref && q.pref.trim() !== ""
      ? (stats.prefectures.find((p) => p.prefecture === q.pref) ?? null)
      : null;

  const areaVal = parseTolerantNumber(q.area);
  const ageVal = parseTolerantNumber(q.age);
  const walkVal = parseTolerantNumber(q.walk);

  const result = parsed && parsed.ok ? computeCost(parsed.input) : null;
  const hedonic =
    result && selectedPref
      ? hedonicEstimate(
          selectedPref.hedonic,
          areaVal !== null && !Number.isNaN(areaVal) ? areaVal : null,
          ageVal !== null && !Number.isNaN(ageVal) ? ageVal : null,
          walkVal !== null && !Number.isNaN(walkVal) ? walkVal : null,
          result.monthlyShown,
        )
      : null;

  const generatedAt = stats.generatedAt ?? "";
  const snapshotNote = listingSnapshotNote(stats.generatedAt);

  return (
    <main className="wg-page min-h-screen px-4 py-10">
      <div className="mx-auto max-w-5xl space-y-8">
        <nav aria-label="パンくずリスト" className="text-xs text-ink-muted">
          <ol className="flex flex-wrap items-center gap-1.5">
            <li>
              <Link href="/" className="hover:underline">
                ホーム
              </Link>
            </li>
            <li aria-hidden="true">/</li>
            <li>
              <Link href="/relocation/market" className="hover:underline">
                住まいの相場
              </Link>
            </li>
            <li aria-hidden="true">/</li>
            <li aria-current="page" className="text-accent">
              {TITLE}
            </li>
          </ol>
        </nav>

        <header className="space-y-4">
          <h1 className="text-2xl font-bold tracking-tight text-accent sm:text-3xl">
            {TITLE}
          </h1>
          <div className="wg-card bg-theme-accent-soft p-6">
            <p className="text-sm leading-relaxed">
              毎月の家賃だけで比べると、初期費用や更新料、毎日の通勤時間が抜け落ちやすくなります。まずは住み続ける期間ぶんの合計と、データでは説明しきれない幅を並べて見てみませんか。
            </p>
          </div>
        </header>

        <form
          method="get"
          action={PATH}
          className="wg-card grid gap-4 p-6 sm:grid-cols-2"
        >
          <div className="space-y-1">
            <label htmlFor="pref" className="block text-sm font-medium">
              都道府県（任意）
            </label>
            <select
              id="pref"
              name="pref"
              defaultValue={q.pref ?? ""}
              className="w-full rounded-md border border-theme-border bg-theme-subtle px-3 py-2 text-sm"
            >
              <option value="">選ばない</option>
              {stats.prefectures.map((p) => (
                <option key={p.prefecture} value={p.prefecture}>
                  {p.prefecture}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <label htmlFor="rent" className="block text-sm font-medium">
              月額家賃（円・必須）
            </label>
            <input
              id="rent"
              name="rent"
              type="text"
              inputMode="numeric"
              required
              defaultValue={q.rent ?? ""}
              placeholder="例: 80000"
              className="w-full rounded-md border border-theme-border bg-theme-subtle px-3 py-2 text-sm"
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="mgmt" className="block text-sm font-medium">
              管理費・共益費（円・月額）
            </label>
            <input
              id="mgmt"
              name="mgmt"
              type="text"
              inputMode="numeric"
              defaultValue={q.mgmt ?? ""}
              placeholder="例: 5000"
              className="w-full rounded-md border border-theme-border bg-theme-subtle px-3 py-2 text-sm"
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="years" className="block text-sm font-medium">
              想定居住年数
            </label>
            <select
              id="years"
              name="years"
              defaultValue={q.years ?? "2"}
              className="w-full rounded-md border border-theme-border bg-theme-subtle px-3 py-2 text-sm"
            >
              {[1, 2, 3, 4, 5, 6].map((y) => (
                <option key={y} value={String(y)}>
                  {y}年
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <label htmlFor="initCost" className="block text-sm font-medium">
              初期費用の見積もり（円・任意）
            </label>
            <input
              id="initCost"
              name="initCost"
              type="text"
              inputMode="numeric"
              defaultValue={q.initCost ?? ""}
              placeholder="空欄なら家賃の4.5か月分で仮置き"
              className="w-full rounded-md border border-theme-border bg-theme-subtle px-3 py-2 text-sm"
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="initMonths" className="block text-sm font-medium">
              初期費用の仮置き月数（空欄時に使用）
            </label>
            <select
              id="initMonths"
              name="initMonths"
              defaultValue={q.initMonths ?? "4.5"}
              className="w-full rounded-md border border-theme-border bg-theme-subtle px-3 py-2 text-sm"
            >
              <option value="3">3か月分</option>
              <option value="4.5">4.5か月分（既定）</option>
              <option value="6">6か月分</option>
            </select>
          </div>

          <div className="space-y-1">
            <label htmlFor="moveCost" className="block text-sm font-medium">
              引越し業者代・一時費用（円）
            </label>
            <input
              id="moveCost"
              name="moveCost"
              type="text"
              inputMode="numeric"
              defaultValue={q.moveCost ?? ""}
              placeholder="例: 100000"
              className="w-full rounded-md border border-theme-border bg-theme-subtle px-3 py-2 text-sm"
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="renewFee" className="block text-sm font-medium">
              更新料の目安（1回あたり・円）
            </label>
            <input
              id="renewFee"
              name="renewFee"
              type="text"
              inputMode="numeric"
              defaultValue={q.renewFee ?? ""}
              placeholder="例: 80000"
              className="w-full rounded-md border border-theme-border bg-theme-subtle px-3 py-2 text-sm"
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="commuteFare" className="block text-sm font-medium">
              自己負担の月額交通費（円・任意）
            </label>
            <input
              id="commuteFare"
              name="commuteFare"
              type="text"
              inputMode="numeric"
              defaultValue={q.commuteFare ?? ""}
              placeholder="例: 0"
              className="w-full rounded-md border border-theme-border bg-theme-subtle px-3 py-2 text-sm"
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="margin" className="block text-sm font-medium">
              一時費用・準備日数の予備幅
            </label>
            <select
              id="margin"
              name="margin"
              defaultValue={q.margin ?? "0.15"}
              className="w-full rounded-md border border-theme-border bg-theme-subtle px-3 py-2 text-sm"
            >
              <option value="0">0%（予備幅なし）</option>
              <option value="0.1">10%</option>
              <option value="0.15">15%（既定）</option>
              <option value="0.2">20%</option>
              <option value="0.3">30%</option>
            </select>
          </div>

          <div className="space-y-1">
            <label htmlFor="oneWayMin" className="block text-sm font-medium">
              片道の通勤・通学時間（分・任意）
            </label>
            <input
              id="oneWayMin"
              name="oneWayMin"
              type="text"
              inputMode="numeric"
              defaultValue={q.oneWayMin ?? ""}
              placeholder="例: 35"
              className="w-full rounded-md border border-theme-border bg-theme-subtle px-3 py-2 text-sm"
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="workDays" className="block text-sm font-medium">
              月の出社・通学日数（日・任意）
            </label>
            <input
              id="workDays"
              name="workDays"
              type="text"
              inputMode="numeric"
              defaultValue={q.workDays ?? ""}
              placeholder="例: 20"
              className="w-full rounded-md border border-theme-border bg-theme-subtle px-3 py-2 text-sm"
            />
          </div>

          <div className="space-y-1 sm:col-span-2">
            <label htmlFor="prepDays" className="block text-sm font-medium">
              引越し準備の見積もり日数（日・任意）
            </label>
            <input
              id="prepDays"
              name="prepDays"
              type="text"
              inputMode="numeric"
              defaultValue={q.prepDays ?? ""}
              placeholder="例: 21"
              className="w-full rounded-md border border-theme-border bg-theme-subtle px-3 py-2 text-sm sm:max-w-xs"
            />
          </div>

          <details
            className="rounded-lg border border-theme-border bg-theme-subtle p-4 sm:col-span-2"
            open={Boolean(q.area || q.age || q.walk)}
          >
            <summary className="cursor-pointer text-sm font-medium text-accent">
              相場モデルと比べる（任意）
            </summary>
            <div className="mt-4 grid gap-4 sm:grid-cols-3">
              <div className="space-y-1">
                <label htmlFor="area" className="block text-xs font-medium">
                  広さ（㎡）
                </label>
                <input
                  id="area"
                  name="area"
                  type="text"
                  inputMode="decimal"
                  defaultValue={q.area ?? ""}
                  placeholder="例: 28"
                  className="w-full rounded-md border border-theme-border bg-theme-subtle px-3 py-2 text-sm"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="age" className="block text-xs font-medium">
                  築年数（年）
                </label>
                <input
                  id="age"
                  name="age"
                  type="text"
                  inputMode="numeric"
                  defaultValue={q.age ?? ""}
                  placeholder="例: 12"
                  className="w-full rounded-md border border-theme-border bg-theme-subtle px-3 py-2 text-sm"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="walk" className="block text-xs font-medium">
                  最寄り駅徒歩（分）
                </label>
                <input
                  id="walk"
                  name="walk"
                  type="text"
                  inputMode="numeric"
                  defaultValue={q.walk ?? ""}
                  placeholder="例: 8"
                  className="w-full rounded-md border border-theme-border bg-theme-subtle px-3 py-2 text-sm"
                />
              </div>
            </div>
          </details>

          <div className="flex flex-col gap-3 sm:col-span-2 sm:flex-row sm:items-center sm:justify-between">
            <button type="submit" className="wg-btn-primary">
              総額を出す
            </button>
            <p className="text-xs text-ink-muted">
              入力した金額はこの計算にだけ使い、保存しません。入力内容はURLに含まれます。
            </p>
          </div>
        </form>

        {parsed && !parsed.ok && (
          <div
            role="alert"
            className="wg-card border border-theme-border bg-theme-gold-soft p-6 text-sm text-theme-gold"
          >
            <p className="font-semibold">入力内容を確認してください</p>
            <ul className="mt-2 list-disc space-y-1 pl-5">
              {parsed.errors.map((err) => (
                <li key={err}>{err}</li>
              ))}
            </ul>
          </div>
        )}

        {parsed && parsed.ok && result && (
          <MoveCostCards
            result={result}
            input={parsed.input}
            prefecture={selectedPref}
            hedonic={hedonic}
            snapshotNote={snapshotNote}
            generatedAt={generatedAt}
          />
        )}

        <section className="wg-card space-y-4 p-6">
          <h2 className="text-lg font-semibold text-accent">計算のしかた</h2>
          <ul className="list-disc space-y-2 pl-5 text-sm leading-relaxed text-ink-muted">
            <li>
              総額＝(家賃＋管理費＋交通費)×月数＋初期費用＋引越し代＋更新料×更新回数
            </li>
            <li>更新回数＝(年数−1)÷2 の切り捨て</li>
            <li>予備幅込み＝総額＋予備率×(初期費用＋引越し代)</li>
          </ul>

          <div className="space-y-2 border-t border-theme-border pt-4">
            <h3 className="text-sm font-semibold">根拠とする理論と研究</h3>
            <p className="text-xs text-ink-muted">
              以下は人の判断や見積もりに関する一般的な研究知見であり、この道具の効果を直接証明するものではありません。
            </p>
            <ul className="list-disc space-y-2 pl-5 text-xs leading-relaxed text-ink-muted">
              <li>
                <strong>アンカリング（係留と調整）</strong>：Tversky, A., &amp;
                Kahneman, D. (1974). Judgment under uncertainty: Heuristics and
                biases. <em>Science</em>, 185(4157), 1124–1131.
              </li>
              <li>
                <strong>現在バイアス・双曲割引</strong>：Laibson, D. (1997).
                Golden eggs and hyperbolic discounting.{" "}
                <em>The Quarterly Journal of Economics</em>, 112(2), 443–478.
              </li>
              <li>
                <strong>参照クラス予測（外的視点）</strong>：Kahneman, D., &amp;
                Tversky, A. (1979). Intuitive prediction: Biases and corrective
                procedures. <em>TIMS Studies in Management Science</em>, 12,
                313–327；Flyvbjerg, B. (2006). From Nobel Prize to project
                management: Getting risks right.{" "}
                <em>Project Management Journal</em>, 37(3), 5–15.
              </li>
              <li>
                <strong>計画錯誤</strong>：Kahneman, D., &amp; Tversky, A.
                (1979). Intuitive prediction: Biases and corrective
                procedures；Buehler, R., Griffin, D., &amp; Ross, M. (1994).
                Exploring the &quot;planning fallacy&quot;: Why people
                underestimate their task completion times.{" "}
                <em>Journal of Personality and Social Psychology</em>, 67(3),
                366–381.
              </li>
            </ul>
          </div>
        </section>
      </div>
    </main>
  );
}
