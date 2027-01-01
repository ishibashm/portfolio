import type { Metadata } from "next";
import { HomeMain } from "@/components/home/HomeMain";
import { fetchCot } from "@/lib/bunseki/marketSources";
import { homeMetadata } from "@/lib/homePage";
import { resolveHomeOrigin } from "@/lib/home/homeOrigin";
import { getNationalWeather } from "@/lib/todayWeather/national";
import { getRegisteredProfile } from "@/lib/todayWeather/registeredOrigin";

/**
 * ログイン済みのホーム。登録地・生年月日と、あれば `?from=` の都市を読む。
 * 匿名のホームと匿名の都市切り替えは静的なままにする。
 */
export const dynamic = "force-dynamic";

export function generateMetadata(): Metadata {
  return {
    ...homeMetadata(),
    robots: { index: false, follow: true },
  };
}

export default async function RegisteredHomePage({
  searchParams,
}: {
  searchParams: Promise<{ from?: string | string[] }>;
}) {
  // 登録地によらない天気と、指標でいちばん遅い CFTC（1.5 秒前後）は、認証と
  // DB を待たずに始める。描くときは同じ取得に相乗りするので、外への取得は
  // 増えない。ほかの指標は解析が重く、ここで始めると最初の表示が遅れる。
  void getNationalWeather().catch(() => null);
  void fetchCot().catch(() => null);
  const { from: rawFrom } = await searchParams;
  const from = Array.isArray(rawFrom) ? rawFrom[0] : rawFrom;
  const profile = await getRegisteredProfile();
  const registered = profile?.origin ?? null;
  return (
    <HomeMain
      origin={resolveHomeOrigin(from, registered)}
      registered={registered}
      birthDate={profile?.birthDate}
      // リクエストごとに描くので、指標の集計は長く待たない
      digestBudgetMs={2500}
    />
  );
}
