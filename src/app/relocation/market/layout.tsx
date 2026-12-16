import type { Metadata } from "next";
import { pageOpenGraph } from "@/lib/siteUrl";
import { LISTING_CRAWL_STOPPED_ON } from "@/lib/listingFreshness";

/**
 * ページ本体がクライアントコンポーネントで metadata を export できないため、
 * レイアウト側で持つ。
 */
export const metadata: Metadata = {
  title: "全国の家賃相場を分析｜条件相応の家賃と割安・割高の分布",
  description: `全国の家賃相場について、条件相応の家賃と割安・割高の分布、掲載期間の傾向がわかります。ヘドニック回帰・分布分析・生存分析による${LISTING_CRAWL_STOPPED_ON} 時点の集計で、以降は更新していません。`,
  // 同格のページ（arbitrage / simulator / wealth / calendar）はどれも
  // canonical と og:image を持っている。ここと timing だけ抜けていた。
  // canonical が無いと、クエリ付きの URL が別ページとして索引されうる。
  alternates: { canonical: "/relocation/market" },
  openGraph: pageOpenGraph(
    "/relocation/market",
    "全国の家賃相場を分析｜条件相応の家賃と割安・割高の分布 | Cloud Palette",
    `全国の家賃相場について、条件相応の家賃と割安・割高の分布、掲載期間の傾向がわかります。${LISTING_CRAWL_STOPPED_ON} 時点の集計で、以降は更新していません。`,
  ),
};

export default function MarketLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
