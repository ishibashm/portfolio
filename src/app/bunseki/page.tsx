import type { Metadata } from "next";
import Link from "next/link";
import {
  CBOE_VIX_URL,
  METHODOLOGY_BASE,
  VIX_NOTICE,
} from "@/lib/bunseki/methodologyConfig";
import { NOINDEX_ROBOTS } from "@/lib/siteStructure";
import { pageOpenGraph } from "@/lib/siteUrl";

const PAGE_TITLE = "多角的な分析";
const PAGE_DESCRIPTION =
  "公開データから算出する週次・月次・日次の分析指標を、頻度を混ぜずに並べて確認するダッシュボード（準備中）です。";

export const metadata: Metadata = {
  title: PAGE_TITLE,
  description: PAGE_DESCRIPTION,
  alternates: { canonical: "/bunseki" },
  robots: NOINDEX_ROBOTS,
  openGraph: pageOpenGraph("/bunseki", PAGE_TITLE, PAGE_DESCRIPTION),
};

export default function BunsekiDashboardPage() {
  return (
    <main className="wg-page min-h-screen px-4 py-10">
      <div className="mx-auto max-w-[1700px] min-w-0 space-y-6">
        <header className="wg-card space-y-4 p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="wg-chip">データ取り込み準備中</span>
            <Link
              href={METHODOLOGY_BASE}
              className="text-sm font-semibold text-accent hover:underline"
            >
              ものさしの作り方（定義と計算方法）を見る →
            </Link>
          </div>

          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
            {PAGE_TITLE}
          </h1>

          <div className="rounded-xl border border-accent/40 bg-theme-accent-soft p-4 text-sm leading-relaxed">
            <p>
              {VIX_NOTICE}{" "}
              <a
                href={CBOE_VIX_URL}
                rel="noopener"
                className="font-medium text-accent underline"
              >
                Cboe VIX 公式ページ
              </a>
            </p>
          </div>
        </header>

        <section aria-labelledby="anx-heading" className="space-y-4">
          <h2 id="anx-heading" className="text-xl font-bold">
            不安のものさし（公開データの実測）
          </h2>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="wg-card flex flex-col justify-between space-y-4 p-6">
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="wg-chip font-mono">CP-ANX-W</span>
                  <span className="wg-chip">週次</span>
                </div>
                <h3 className="text-lg font-bold">
                  週の不安のものさし（CP-ANX-W）
                </h3>
                <p className="rounded-lg border border-theme-border bg-theme-subtle p-4 text-sm text-ink-muted">
                  値はまだありません（データの取り込みは準備中です）
                </p>
              </div>
              <div>
                <Link
                  href={`${METHODOLOGY_BASE}/cp-anx-w`}
                  className="text-sm font-semibold text-accent hover:underline"
                >
                  定義を見る（v1.0）→
                </Link>
              </div>
            </div>

            <div className="wg-card flex flex-col justify-between space-y-4 p-6">
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="wg-chip font-mono">CP-ANX-M</span>
                  <span className="wg-chip">月次</span>
                </div>
                <h3 className="text-lg font-bold">
                  月の不安のものさし（CP-ANX-M）
                </h3>
                <p className="rounded-lg border border-theme-border bg-theme-subtle p-4 text-sm text-ink-muted">
                  値はまだありません（データの取り込みは準備中です）
                </p>
              </div>
              <div>
                <Link
                  href={`${METHODOLOGY_BASE}/cp-anx-m`}
                  className="text-sm font-semibold text-accent hover:underline"
                >
                  定義を見る（v1.0）→
                </Link>
              </div>
            </div>
          </div>
        </section>

        <section aria-labelledby="interest-heading" className="space-y-4">
          <h2 id="interest-heading" className="text-xl font-bold">
            関心指数と暦区分比較（準備中）
          </h2>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="wg-card space-y-2 p-6">
              <div className="flex flex-wrap items-center gap-2">
                <span className="wg-chip">日次</span>
                <span className="wg-chip">準備中</span>
              </div>
              <h3 className="text-lg font-bold">一宮・名勝 関心指数</h3>
              <p className="text-sm text-ink-muted">
                公開データの取り込みと定義ページの準備中です。
              </p>
            </div>

            <div className="wg-card space-y-2 p-6">
              <div className="flex flex-wrap items-center gap-2">
                <span className="wg-chip">月次集計</span>
                <span className="wg-chip">準備中</span>
              </div>
              <h3 className="text-lg font-bold">暦区分 関心差</h3>
              <p className="text-sm text-ink-muted">
                公開データの取り込みと定義ページの準備中です。
              </p>
            </div>
          </div>
        </section>

        <section
          aria-labelledby="principles-heading"
          className="wg-card space-y-3 p-6"
        >
          <h2 id="principles-heading" className="text-xl font-bold">
            見方の前提と限界
          </h2>
          <ul className="list-disc space-y-2 pl-5 text-sm leading-relaxed text-ink-muted">
            <li>
              頻度を混ぜない（週・月・日は別の枠）: 更新頻度の異なるデータを 1
              つの指標に合成せず、週次・月次・日次をそれぞれ別の枠で表示します。
            </li>
            <li>
              占いの目安と実測値は別の枠:
              伝統暦の区分は目安、公開統計の集計は実測値として分けて扱います。
            </li>
            <li>
              相関は因果ではない:
              ある動きと別の動きが重なって見えても、原因と結果を示すものではありません。
            </li>
            <li>
              投資助言ではない:
              将来の相場予想や売買の判断材料を提供するものではなく、個別銘柄や金融商品には触れません。
            </li>
          </ul>
          <div className="pt-2">
            <Link
              href={METHODOLOGY_BASE}
              className="text-sm font-semibold text-accent hover:underline"
            >
              詳しい定義と計算方法は「ものさしの作り方」へ →
            </Link>
          </div>
        </section>
      </div>
    </main>
  );
}
