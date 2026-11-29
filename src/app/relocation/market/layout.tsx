import type { Metadata } from "next";
import { pageOpenGraph } from "@/lib/siteUrl";
import { LISTING_CRAWL_STOPPED_ON } from "@/lib/listingFreshness";

/**
 * ページ本体がクライアントコンポーネントで metadata を export できないため、
 * レイアウト側で持つ。
 */
export const metadata: Metadata = {
  title: "家賃市場の計量分析",
  description: `全国の賃貸掲載データをヘドニック回帰・分布分析・生存分析で集計。${LISTING_CRAWL_STOPPED_ON} 時点の分析で、以降は更新していません。`,
  // 同格のページ（arbitrage / simulator / wealth / calendar）はどれも
  // canonical と og:image を持っている。ここと timing だけ抜けていた。
  // canonical が無いと、クエリ付きの URL が別ページとして索引されうる。
  alternates: { canonical: "/relocation/market" },
  openGraph: pageOpenGraph(
    "/relocation/market",
    "家賃市場の計量分析",
    `ヘドニック回帰・分布分析・生存分析による家賃市場の集計です。${LISTING_CRAWL_STOPPED_ON} 時点の内容で、以降は更新していません。`,
  ),
};

export default function MarketLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
