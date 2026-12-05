import type { Metadata } from "next";
import { pageOpenGraph } from "@/lib/siteUrl";
import { currentYearInJapan } from "@/lib/kigakuContent";

/**
 * ホームの title。サイト全体の SITE_TAGLINE（フッター・llms.txt・
 * 子ページが引き継ぐ既定）は家賃比較のまま残し、検索の入口だけ
 * 「引越しの吉方位と日取り」に寄せる。
 */
export const HOME_TITLE =
  "引越しの吉方位と日取りを決める｜方位と家賃相場で比べる | Cloud Palette";

/**
 * ホームで主役にする引越し年。
 *
 * 10月以降は翌年の吉方位を探す検索が主になる（2026-12 の監査では
 * 「引越し 方位 吉方位 2027」）。1〜9月はその年。contentYears() は
 * 当年と翌年を含むので、この戻り値の /houi/{year} は用意してある。
 */
export function featuredMovingYear(now = new Date()): number {
  const year = currentYearInJapan(now);
  const month = Number(
    new Intl.DateTimeFormat("en-US", {
      timeZone: "Asia/Tokyo",
      month: "numeric",
    }).format(now),
  );
  return month >= 10 ? year + 1 : year;
}

export function homeDescription(now = new Date()): string {
  const year = featuredMovingYear(now);
  return `今の住まいから見た方位の吉凶と、市区町村の家賃相場・空き家率を並べて引越し先と日取りを決める無料ツール。${year}年の本命星別・吉方位早見表つき。`;
}

export function homeMetadata(): Metadata {
  const description = homeDescription();
  return {
    title: { absolute: HOME_TITLE },
    description,
    alternates: { canonical: "/" },
    openGraph: pageOpenGraph("/", HOME_TITLE, description),
  };
}
