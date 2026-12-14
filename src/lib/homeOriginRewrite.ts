import { cityOrigin } from "@/lib/todayWeather/origin";

/**
 * ホームの起点だけを別ルートへ振り分ける。
 *
 * `/` 自体は cookies も searchParams も読まない（ISR）。
 * 匿名の `?from=大阪`・`?from=28`（県コード）は起点ごとの静的な頁へ。ログイン済みは
 * 登録地と生年月日が要るので、`?from=` があっても動的な頁へ
 * まとめて振る（都市の指定はクエリのまま渡る）。
 * ブラウザの URL は `/?from=` のまま。
 */
export function homeOriginRewritePath(
  pathname: string,
  from: string | null,
  hasAuthCookie: boolean,
): string | null {
  if (pathname !== "/") return null;
  if (hasAuthCookie) return "/home-origin/registered";
  const city = from ? cityOrigin(from) : undefined;
  if (city) return `/home-origin/${city.slug}`;
  // 県コード。代表点の表は重いので、ここでは形だけ見て頁の側で解く
  if (from && /^\d{1,2}$/.test(from)) {
    const code = Number(from);
    if (code >= 1 && code <= 47)
      return `/home-origin/${cityOrigin(String(code))?.slug ?? code}`;
  }
  return null;
}
