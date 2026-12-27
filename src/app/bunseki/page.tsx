import type { Metadata } from "next";
import Link from "next/link";
import { MajorIndicatorsSection } from "@/components/bunseki/MajorIndicatorsSection";
import { MoneyFlowDashboard } from "@/components/bunseki/MoneyFlowDashboard";
import { fetchCabinetWatcher } from "@/lib/bunseki/cabinetWatcher";
import {
  fetchJp10yHistory,
  fetchUs10yHistory,
  fetchUsdJpyHistory,
} from "@/lib/bunseki/marketSources";
import { NOINDEX_ROBOTS } from "@/lib/siteStructure";
import { pageOpenGraph } from "@/lib/siteUrl";

// 取得結果は marketSources のメモリに最大24時間キャッシュ（ホームと共有）。
// ビルド時には外部取得せず、リクエスト時に最小4指標（外部fetch最大5件）のみ読む。
// force-dynamic は書かない（索引しない頁なので sitemap の見張りとも整合する）。
export const revalidate = 0;

const PAGE_TITLE = "暮らしの試算・日本のお金の流れ・主要4指標";
const PAGE_DESCRIPTION =
  "住宅ローン・購入と賃貸の比較・将来の生活費の試算、保存済み公的統計で見る日本のお金の流れ、ドル円・日米10年国債利回り・景気ウォッチャー調査の主要4指標をまとめたページです。";

export const metadata: Metadata = {
  title: PAGE_TITLE,
  description: PAGE_DESCRIPTION,
  alternates: { canonical: "/bunseki" },
  robots: NOINDEX_ROBOTS,
  openGraph: pageOpenGraph("/bunseki", PAGE_TITLE, PAGE_DESCRIPTION),
};

const FETCH_FAIL = { ok: false as const, reason: "取得できませんでした" };

interface BunsekiPageProps {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}

export default async function BunsekiDashboardPage({
  searchParams,
}: BunsekiPageProps = {}) {
  // 動的描画にしてビルド時の外部取得を防ぐ（middleware がクエリ付きURLを正規化済み）。
  if (searchParams) {
    await searchParams;
  }

  const now = new Date();

  // FRB は同時アクセスで空応答になることがあるため、H.10 と H.15 を直列で取得。
  const fedChain = (async () => {
    const usdjpy = await fetchUsdJpyHistory(now).catch(() => FETCH_FAIL);
    const us10y = await fetchUs10yHistory(now).catch(() => FETCH_FAIL);
    return { usdjpy, us10y };
  })();

  const [fed, jp10y, cabinetWatcher] = await Promise.all([
    fedChain,
    fetchJp10yHistory().catch(() => FETCH_FAIL),
    fetchCabinetWatcher().catch(() => FETCH_FAIL),
  ]);

  return (
    <main className="wg-page min-h-screen px-2.5 py-4 sm:px-4 sm:py-6">
      <div className="mx-auto max-w-[1700px] min-w-0 space-y-4 sm:space-y-5">
        <header className="wg-card space-y-3 p-4 sm:p-5">
          <nav aria-label="パンくず" className="text-xs text-ink-muted">
            <Link href="/" className="hover:text-accent hover:underline">
              ホーム
            </Link>
            <span aria-hidden="true" className="mx-1.5">
              /
            </span>
            <span aria-current="page">暮らしの試算と経済データ</span>
          </nav>

          <div className="space-y-1.5">
            <h1 className="font-serif text-xl font-bold text-ink sm:text-2xl">
              {PAGE_TITLE}
            </h1>
            <p className="max-w-[90ch] text-xs leading-relaxed text-ink-muted sm:text-sm">
              公的統計・市場の実測値と端末内の試算ツールをまとめています。方位や暦（占い上の目安）とは切り分けて表示しており、将来の値動きや投資判断を示すものではありません。
            </p>
          </div>

          <nav
            aria-label="ページ内の移動"
            className="flex flex-wrap gap-2 pt-1"
          >
            <a
              href="#key-indicators"
              className="inline-flex min-h-9 items-center rounded-full border border-theme-border bg-theme-surface px-3 text-xs font-semibold text-accent hover:border-accent dark:text-[#D8B76E]"
            >
              主要4指標
            </a>
            <a
              href="#money-flow"
              className="inline-flex min-h-9 items-center rounded-full border border-theme-border bg-theme-surface px-3 text-xs font-semibold text-accent hover:border-accent dark:text-[#D8B76E]"
            >
              日本のお金の流れ
            </a>
            <a
              href="#life-calculators"
              className="inline-flex min-h-9 items-center rounded-full border border-theme-gold/70 bg-theme-gold-soft/40 px-3 text-xs font-semibold text-accent hover:border-accent dark:text-[#D8B76E]"
            >
              暮らしの試算
            </a>
          </nav>
        </header>

        {/* 主要4指標サマリー（最小の外部fetch最大5件・24時間キャッシュ） */}
        <MajorIndicatorsSection
          usdjpy={fed.usdjpy}
          jp10y={jp10y}
          us10y={fed.us10y}
          cabinetWatcher={cabinetWatcher}
        />

        {/* 日本のお金の流れ（#money-flow）＋ 暮らしの試算（#life-calculators） */}
        <MoneyFlowDashboard />

        <footer className="wg-card space-y-2 p-4 text-xs leading-relaxed text-ink-muted sm:p-5">
          <h2 className="text-sm font-bold text-ink">出典と注意</h2>
          <ul className="list-disc space-y-1 pl-5">
            <li>
              主要4指標は米連邦準備制度理事会（FRB H.10 /
              H.15）、財務省「国債金利情報」、内閣府「景気ウォッチャー調査」の公開データを取得し、サーバーメモリに最大24時間キャッシュします。取得失敗時は推測で補いません。
            </li>
            <li>
              「日本のお金の流れ」は保存済みの公的統計スナップショットです。「暮らしの試算」の入力値は端末内の計算にのみ使い、サーバーへ保存・送信しません。
            </li>
            <li>
              方位や暦の確認は{" "}
              <Link
                href="/houi/today"
                className="font-semibold text-accent underline dark:text-[#D8B76E]"
              >
                今日の吉方位と時間
              </Link>{" "}
              または{" "}
              <Link
                href="/houi/planner"
                className="font-semibold text-accent underline dark:text-[#D8B76E]"
              >
                吉方位取りプランナー
              </Link>{" "}
              をご利用ください。
            </li>
          </ul>
        </footer>
      </div>
    </main>
  );
}
