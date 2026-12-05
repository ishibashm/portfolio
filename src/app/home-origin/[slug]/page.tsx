import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { HomeMain } from "@/components/home/HomeMain";
import { homeMetadata } from "@/lib/homePage";
import { CITY_ORIGINS, cityOrigin } from "@/lib/todayWeather/origin";

/**
 * `/?from=osaka` の中身。URL は middleware が書き換えるだけで、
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
  const origin = cityOrigin(slug);
  if (!origin) notFound();
  return <HomeMain origin={origin} />;
}
