import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/userConfig";
import { isAdminEmail } from "@/utils/supabase/routeAccess";

/**
 * いまの要求が、サイトの持ち主（ADMIN_EMAIL のアカウント）かどうか。
 *
 * - "anonymous" … 未ログイン
 * - "forbidden" … ログインしているが持ち主ではない
 * - "owner"     … 持ち主
 *
 * denyUnlessAdmin（API）も、/bunseki の本人だけのカード（頁）もこれを
 * 見る。規則は isAdminEmail の 1 つだけ（本番で ADMIN_EMAIL が未設定なら
 * 誰も持ち主にならない）。
 */
export type OwnerAccess = "anonymous" | "forbidden" | "owner";

export async function getOwnerAccess(): Promise<OwnerAccess> {
  const user = await getAuthUser();
  if (!user) return "anonymous";
  return isAdminEmail(user.email) ? "owner" : "forbidden";
}

/**
 * 管理者専用 API の入口。
 *
 * middleware（src/utils/supabase/middleware.ts）はページのパスしか見ない。
 * 保護対象は PROTECTED_ROUTE_PREFIXES（= NON_CORE_ROUTES）で、
 * "/relocation/history" は入っているが "/api/relocation/history" は入らない。
 * 前方一致なので "/api/" で始まるパスはどれにも当たらない。
 *
 * その結果 /api/relocation/history と /api/relocation/export は、ページが
 * ADMIN_EMAIL で守られているにもかかわらず、匿名の GET に 200 を返して
 * いた（本番で実測。住所・引越しの理由・生年月日・拠点座標が読めた）。
 * DELETE も同様に素通りで、id さえ渡せば誰でも記録を消せた。
 *
 * routeAccess.ts のコメントは「設定の保存やプリセット同期は API 側で別途
 * 認証しているので、ここを開けても他人のデータが読める状態にはならない」と
 * 書いている。その前提を守るための関数がこれ。
 *
 * 判定は middleware と同じ規則にする。2 か所で別の規則を持つと必ずずれる。
 * 実体は utils/supabase/routeAccess の isAdminEmail 1 つで、middleware も
 * そこを見る（以前はこの 2 か所に同じ条件式が写してあった）。
 *   - 未ログインなら 401
 *   - ADMIN_EMAIL と一致しなければ 403
 *   - ADMIN_EMAIL が**未設定なら本番では誰も通さない**。開発だけ通す
 *
 * 使い方:
 *   const denied = await denyUnlessAdmin();
 *   if (denied) return denied;
 */
export async function denyUnlessAdmin(): Promise<NextResponse | null> {
  const access = await getOwnerAccess();

  if (access === "anonymous") {
    return NextResponse.json(
      { success: false, error: "Authentication required" },
      { status: 401 },
    );
  }

  if (access === "forbidden") {
    return NextResponse.json(
      { success: false, error: "Forbidden" },
      { status: 403 },
    );
  }

  return null;
}
