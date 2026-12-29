import { NextResponse, type NextRequest } from "next/server";
import { canonicalHouiRedirect } from "@/lib/houiCanonicalPath";
import { homeOriginRewritePath } from "@/lib/homeOriginRewrite";
import { isSameOrigin } from "@/lib/apiGuard";
import { requestLimiter } from "@/lib/requestSecurity";
import { updateSession } from "@/utils/supabase/middleware";
import { isGonePath } from "@/lib/gonePaths";
import { canonicalizeBunsekiQuery } from "@/lib/bunseki/query";
import { canonicalizePlannerQuery } from "@/lib/plannerQuery";

/**
 * Sub-app subdomains are served by rewriting onto an internal path.
 *
 * The auth check MUST run against the rewritten path, not the raw one. Checking
 * the raw pathname meant `tech.cloud-palette.com/` arrived as "/", which is not
 * in PROTECTED_ROUTE_PREFIXES, so updateSession let it through and the rewrite
 * then served the sub-app to anonymous visitors. Equally, a rewrite must never
 * be applied on top of a redirect updateSession issued, or the login redirect is
 * silently discarded.
 */
// 振り先だった /metaphysical と /trends を削除したため、割り当ては空。
// fortune. / tech. のホストで来ても、書き換えずに通常のサイトを出す。
const SUBDOMAIN_APPS: {
  prefix: string;
  base: string;
  passthrough: readonly string[];
}[] = [];

// Auth surfaces are shared by every host, so they must never be rewritten into a
// sub-app namespace — otherwise the redirect to /login lands on /trends/login.
// The usage guide is the same document on every host for the same reason: under
// `fortune.` it would otherwise resolve to /metaphysical/guide and 404.
const HOST_NEUTRAL_PREFIXES = ["/login", "/auth", "/guide", "/blog"];

function resolveSubdomainPath(host: string, pathname: string): string | null {
  const app = SUBDOMAIN_APPS.find(
    (a) =>
      host.startsWith(a.prefix) ||
      host.includes(`${a.prefix}cloud-palette.com`),
  );
  if (!app) return null;

  const alreadyScoped = app.passthrough.some((p) => pathname.startsWith(p));
  if (alreadyScoped) return null;
  if (HOST_NEUTRAL_PREFIXES.some((p) => pathname.startsWith(p))) return null;

  return `${app.base}${pathname === "/" ? "" : pathname}`;
}

// Backstop for legacy APIs; private MCP has shared DB-backed budgets of its own.
const apiLimit = requestLimiter(120, 1);

/**
 * robots.txt で断っている /houi/planner?… を取りに来続けるロボット。
 *
 * 2026-12-27〜28 の 24 時間で 17,891 件、下り通信量の約 46% を占めた。
 * 名前の全体で見る。"seranking" まで縮めると、同じ会社の別のロボットも止まる。
 */
const BLOCKED_CRAWLER = /SERankingBacklinksBot/i;

export async function middleware(request: NextRequest) {
  /*
    頁を作る前、ほかのどの処理よりも先に終える。
    no-store は、この 403 が途中の控えに残ってほかの訪問者へ渡るのを防ぐため。
    /robots.txt は下の matcher で外れているので、このロボットにも従来どおり返る。
  */
  if (BLOCKED_CRAWLER.test(request.headers.get("user-agent") ?? "")) {
    return new NextResponse("Forbidden\n", {
      status: 403,
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Cache-Control": "private, no-store",
      },
    });
  }

  const url = request.nextUrl.clone();

  if (isGonePath(url.pathname)) {
    return new NextResponse("Gone\n", {
      status: 410,
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    });
  }

  /*
    /houi/2026/01 のように parseInt が受けてしまうパスは、正規の頁へ 301。
    認証の前に返す。正規のパスと、送り先が実在しないパスはここでは触らない。
  */
  const houiTarget = canonicalHouiRedirect(url.pathname);
  if (houiTarget) {
    const dest = request.nextUrl.clone();
    dest.pathname = houiTarget;
    return NextResponse.redirect(dest, 301);
  }

  // 大量クロールで高価な描画へ入る前に、/bunseki の条件を一意なURLへ寄せる
  // （クライアント遷移の _rsc はそのまま通す）。
  if (url.pathname === "/bunseki" && !url.searchParams.has("_rsc")) {
    const canonical = canonicalizeBunsekiQuery(url.searchParams);
    if (canonical.changed) {
      const dest = request.nextUrl.clone();
      dest.search = canonical.search ? `?${canonical.search}` : "";
      const response = NextResponse.redirect(dest, 301);
      response.headers.set("Cache-Control", "public, max-age=86400");
      return response;
    }
  }

  // 不正・順不同な /houi/planner のクエリは描画前に正規化する（正規の共有 URL と
  // クライアント遷移の _rsc はそのまま通す）。
  if (url.pathname === "/houi/planner" && !url.searchParams.has("_rsc")) {
    const canonical = canonicalizePlannerQuery(url.searchParams);
    if (canonical.changed) {
      const dest = request.nextUrl.clone();
      dest.search = canonical.search ? `?${canonical.search}` : "";
      const response = NextResponse.redirect(dest, 301);
      response.headers.set("Cache-Control", "public, max-age=86400");
      return response;
    }
  }

  // LINE webhook and LINE daily cron authenticate every request with their own
  // signature / Bearer boundary. Site cookie refresh must not introduce login
  // redirects, Set-Cookie or a Supabase dependency here.
  if (
    url.pathname === "/api/line/webhook" ||
    url.pathname === "/api/cron/line-daily-houi" ||
    url.pathname === "/api/cron/line-retention"
  ) {
    return NextResponse.next();
  }

  if (
    url.pathname.startsWith("/api/") &&
    !url.pathname.startsWith("/api/cron/")
  ) {
    const denied = apiLimit(request.headers);
    if (denied) return denied;
  }

  // Cookie-authenticated mutations must originate from this site. Machine APIs
  // (MCP, cron and webhooks) authenticate independently and are excluded.
  const cookieMutation =
    [
      "/api/user-config",
      "/api/profile-presets",
      "/api/comments",
      "/api/reminders",
      "/api/favorite-days",
      "/api/spots",
      "/api/saved-analyses",
    ].includes(url.pathname.replace(/\/$/, "")) ||
    url.pathname.startsWith("/api/admin/");
  if (
    cookieMutation &&
    !["GET", "HEAD", "OPTIONS"].includes(request.method) &&
    !isSameOrigin(request)
  ) {
    return NextResponse.json({ error: "Forbidden origin" }, { status: 403 });
  }

  const forwardedHost = request.headers.get("x-forwarded-host") || "";
  const directHost = request.headers.get("host") || "";
  const host = (forwardedHost || directHost).toLowerCase();

  // Static assets and API routes are neither rewritten nor gated here.
  const isInternal =
    url.pathname.startsWith("/api") ||
    url.pathname.startsWith("/_next") ||
    url.pathname.startsWith("/favicon") ||
    url.pathname === "/manifest.json";

  if (isInternal) {
    return updateSession(request, url.pathname);
  }

  const hasAuthCookie = request.cookies
    .getAll()
    .some((c) => c.name.startsWith("sb-") || c.name === "dev_bypass_user");
  const rewritePath =
    resolveSubdomainPath(host, url.pathname) ??
    homeOriginRewritePath(
      url.pathname,
      url.searchParams.get("from"),
      hasAuthCookie,
    );

  // Gate on the path that will actually be rendered.
  const res = await updateSession(request, rewritePath ?? url.pathname);

  // A 3xx here is the login / unauthorized redirect. Return it untouched.
  if (res.status >= 300 && res.status < 400) {
    return res;
  }

  if (rewritePath) {
    url.pathname = rewritePath;
    return NextResponse.rewrite(url, { headers: res.headers });
  }

  return res;
}

export const config = {
  /**
   * 検索エンジンが読む静的ファイルを middleware から外す。
   *
   * 外していないと、`/sitemap.xml` を取りに来ただけで updateSession が
   * 走り、**1 回ごとに Supabase の getUser() へネットワーク往復**が入る。
   * 認証が要らない公開ファイルなのに、Supabase が遅い・落ちているときは
   * そのまま取得の失敗になる。Search Console は sitemap.xml と
   * sitemap.rss を「取得できませんでした」として記録していた。
   * ただし /sitemap.rss はこのサイトに**存在しない**（next-sitemap は
   * RSS を作らない。404 が正しい）。Search Console の登録は 2026-08-13 に
   * 利用者が削除済み。記事の RSS は /blog/feed.xml。新しく sitemap.rss を
   * どこかに書かないこと（docs/improvement-backlog.md「/sitemap.rss は存在しない」）。
   *
   * ここに並べるのは「誰が来ても同じ内容を返す公開ファイル」だけ。
   * ページはこれまでどおり通す（ログインの判定が要るため）。
   */
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|sitemap|robots\\.txt|ads\\.txt|llms|blog/feed\\.xml|manifest\\.json|sw\\.js|\\.well-known/security\\.txt|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
