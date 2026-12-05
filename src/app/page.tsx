import { HomeMain } from "@/components/home/HomeMain";
import { homeMetadata } from "@/lib/homePage";

/**
 * 匿名のホーム。天気は 5 分おきの ISR に載せる。
 *
 * リクエストごとの値をここで読むと頁全体が no-store になり、
 * 天気の取得が毎回の TTFB に乗る。起点の切り替えと
 * ログイン済みの登録地は middleware が /home-origin へ振り分ける。
 */
export const revalidate = 300;

export function generateMetadata() {
  return homeMetadata();
}

export default function Home() {
  return <HomeMain />;
}
