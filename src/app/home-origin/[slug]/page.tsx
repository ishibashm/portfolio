import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { HomeMain } from "@/components/home/HomeMain";
import { homeMetadata } from "@/lib/homePage";
import { resolveHomeOrigin } from "@/lib/home/homeOrigin";
import { CITY_ORIGINS } from "@/lib/todayWeather/origin";

/**
 * `/?from=osaka`・`/?from=28`（県コード）の中身。10 都市だけ先に焼き、
 * 残りの県は最初に開かれたときに作る。URL は middleware が書き換えるだけで、
 * ブラウザには出さない。索引は `/` に寄せる。
 */
export const revalidate = 300;

export function generateStaticParams() {
  return CITY_ORIGINS.map((city) => ({ slug: city.slug }));
}

export function generateMetadata(): Metadata {
  return {
    ...homeMetadata(),
    robots: { index: false, follow: true },
  };
}

export default async function HomeOriginPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const origin = resolveHomeOrigin(slug, null);
  // 解けない値は東京に落ちるので、別の起点を名乗る頁を作らない
  if (origin.slug !== slug) notFound();
  return <HomeMain origin={origin} />;
}
