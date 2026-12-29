import type { NextConfig } from "next";

// og:image の日本語フォント（ゴシックと明朝）。
const OG_FONTS = [
  "./src/lib/og/NotoSansJP-Bold.ttf",
  "./src/lib/og/NotoSerifJP-Bold.subset.otf",
];

/*
  管理画面（/admin 以下のすべて）に掛ける CSP。

  広告のタグは共通の layout の <head> にあり、頁ごとには外せない。お問い合わせ
  には他人の名前・メールアドレス・本文が、アクセス状況には登録者のメール
  アドレスが並ぶので、外部のプログラムと通信をブラウザ側で止める。
  画面内の移動では CSP が入れ替わらないため、管理画面とほかの頁の境目では
  頁ごと読み直す（components/admin/AdminDocumentBoundary）。
  layout の行内スクリプトとスタイルは自サイトのもの。
  通信を許すのは自サイトと、共通メニューがログイン状態を見る Supabase だけ。
*/
const adminCsp = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'" +
    (process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : ""),
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "font-src 'self' data:",
  `connect-src 'self' ${process.env.NEXT_PUBLIC_SUPABASE_URL ?? ""}`.trim(),
  "frame-src 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  "object-src 'none'",
  "base-uri 'self'",
].join("; ");

const nextConfig: NextConfig = {
  output: "standalone",
  poweredByHeader: false,
  // /annai/ask の質問フォーム（Server Action）。封印した会話メモ（最大8KB）が
  // 隠し欄と、JSなしの送信で React が付ける直前の状態の両方に載るため、
  // 8KB×2＋質問と記録の分を見て 32KB にする（アプリ側でも欄ごとに上限を検査する）。
  experimental: {
    serverActions: {
      bodySizeLimit: "32kb",
    },
    /*
      ISR の結果をディスクへ書かない。Cloud Run の書き込み先はメモリ上に
      あり、消えるのはインスタンスが入れ替わるときだけ。既定（true）では
      要求時に作った頁も、ビルド済みの頁の写しも server/route-cache に
      溜まり続け、/houi/area を約 1,100 頁開かれると 1GiB を使い切って
      停止した（1 頁あたり約 0.6MB）。控えはメモリ内（cacheMaxMemorySize）
      だけにする。ビルド時に作った頁は、これまでどおりイメージから読む。

      next/image の変換結果の控えも同じ設定で止まり、要求のたびに変換が
      走る。next/image を足すときは unoptimized を付ける。
    */
    isrFlushToDisk: false,
  },
  // メモリ内の控えの上限。古い順に捨てる。Next の既定と同じ 50MB だが、
  // 上の設定で唯一の控えになるので、既定の変更で動かないよう明示する。
  cacheMaxMemorySize: 50 * 1024 * 1024,
  // 賃貸のオンデマンド取得（既定オフの Chromium 同梱）および休眠個人 MCP（oidc-provider）は
  // Phase 2-B-2 で撤去済みのため、serverExternalPackages / Chromium バイナリ同梱は不要。
  outputFileTracingIncludes: {
    /*
      og:image の日本語フォント。Satori は実行時にファイルを読む。
      standalone の追跡は import.meta.url だけでは漏れることがあるので、
      画像を出す経路に明示する。
    */
    "/blog/[slug]": OG_FONTS,
    "/houi/pref/[code]": OG_FONTS,
    "/houi/[year]": OG_FONTS,
    "/houi/[year]/[star]": OG_FONTS,
  },
  async rewrites() {
    /*
      配列で返すと afterFiles になり、静的な /blog が先に当たる。
      ?sort=date はクエリなのでファイルとしては /blog のままで、
      振り替えが起きずカテゴリ別の HTML が出た。beforeFiles は
      静的ファイルより前に見る。
    */
    return {
      beforeFiles: [
        {
          source: "/blog",
          has: [{ type: "query", key: "sort", value: "date" }],
          destination: "/blog/sort/date",
        },
      ],
    };
  },
  typescript: {
    ignoreBuildErrors: true,
  },
  /*
    lint の設定はここに置かない（キー名を書き出しにすると、ESLint が
    行内設定と読んで parse error になる。実際に落ちた）。

    Next 16 で `next lint` ごと無くなり、next.config のそのキーは
    **読まれずに警告になる**（`Unrecognized key(s) in object: 'eslint'` と
    `Invalid next.config.ts options detected`）。ビルドのたびに 2 行出て
    いた。lint は npm run lint（と pre-commit の lefthook）で見ている
    ので、ここに書く必要がない。
  */
  // www is mapped to this same Cloud Run service, so the canonical-host
  // redirect is issued here rather than at the edge.
  async redirects() {
    return [
      { source: "/houi/mcp-explorer", destination: "/annai", permanent: true },
      { source: "/ask", destination: "/annai", statusCode: 301 },
      {
        source: "/relocation/dashboard",
        destination: "/houi/today",
        statusCode: 301,
      },
      { source: "/houi/3d", destination: "/houi", statusCode: 301 },
      {
        source: "/bunseki/methodology",
        destination: "/bunseki",
        statusCode: 301,
      },
      {
        source: "/bunseki/methodology/:path*",
        destination: "/bunseki",
        statusCode: 301,
      },
      {
        source: "/relocation/timing",
        destination: "/calendar",
        statusCode: 301,
      },
      {
        source: "/relocation/wealth",
        destination: "/relocation/arbitrage",
        statusCode: 301,
      },
      {
        source: "/relocation/simulator",
        destination: "/relocation/arbitrage",
        statusCode: 301,
      },
      {
        source: "/relocation/market",
        destination: "/relocation/arbitrage",
        statusCode: 301,
      },
      {
        source: "/relocation/purchase",
        destination: "/bunseki#life-calculators",
        statusCode: 301,
      },
      {
        source: "/relocation/total-cost",
        destination: "/bunseki#life-calculators",
        statusCode: 301,
      },
      {
        source: "/houi/relocation-calendar",
        destination: "/houi/planner",
        statusCode: 301,
      },
      {
        source: "/houi/bad-direction-breakdown",
        destination: "/calendar",
        statusCode: 301,
      },
      {
        source: "/houi/fortune-compare",
        destination: "/houi",
        statusCode: 301,
      },
      {
        source: "/rekishi",
        destination: "/blog",
        statusCode: 301,
      },
      {
        source: "/koyomi-jijitsu",
        destination: "/calendar",
        statusCode: 301,
      },
      {
        // 凶方位への不安を扱う公開記事へ。削除した個人情報の記事は送らない。
        source: "/blog/when-you-cannot-avoid-a-bad-direction",
        destination: "/blog/does-bad-direction-last-60-years",
        statusCode: 301,
      },
      {
        // #353 で取り下げた「方位はどこから測るか（太極・起点）」の旧記事。
        // 同じテーマを残している公開記事へ送る。易経の太極を扱う別記事
        // （mukyoku-taikyoku-inyo-hakke）には送らない。
        source: "/blog/taikyoku-where-to-measure-from",
        destination: "/blog/direction-seen-from-the-original-home",
        statusCode: 301,
      },
      {
        // 事業開始の判断自体の後継ではないが、年干支を扱う公開記事として最も近い。
        source: "/blog/year-stems-and-business-start-dates",
        destination: "/blog/sixty-kanshi-and-history",
        statusCode: 301,
      },
      {
        // 仕事量配分自体の後継ではないが、陰陽の比喩と実務を分ける記事として最も近い。
        source: "/blog/chuyo-and-workload-allocation",
        destination: "/blog/ten-stems-yin-yang-metaphors",
        statusCode: 301,
      },
      {
        // RSS 集約の直接の後継はない。不動産関連記事も読める記事一覧が最も近い。
        source: "/news",
        destination: "/blog",
        statusCode: 301,
      },
      {
        source: "/:path*",
        has: [{ type: "host", value: "www.cloud-palette.com" }],
        destination: "https://cloud-palette.com/:path*",
        statusCode: 301,
      },
      /*
        Search Console の 404 一覧（2026-08-16 の書き出し・19 件）にあった
        もののうち、**後継がはっきりしている 1 つ**だけ受ける。

        内訳は 15 件が /_next/static/media/*.woff2（ビルドごとにハッシュが
        変わるフォント。古い版の残骸で、放っておけば消える）、
        /about と /blog は**いま実在する**（クロールが 2026-02 で古いだけ）、
        /portfolio は旧サイトの頁で後継が無い。

        後継が無いものを送らないのは、送り先の中身が元の頁と無関係だと
        Google が soft 404 として扱うため。転送は付けない。
        後継が無く削除が確定している頁（/extract）は、middleware で
        410 を返す（gonePaths）。404 より「もう戻さない」が伝わる。
      */
      {
        // 問い合わせ。日本語の URL から英語の経路へ移した。
        source: "/お問い合わせ",
        destination: "/contact",
        permanent: true,
      },
      {
        // 上と同じ宛先。符号化された形で来たときも受ける。
        source: "/%E3%81%8A%E5%95%8F%E3%81%84%E5%90%88%E3%82%8F%E3%81%9B",
        destination: "/contact",
        permanent: true,
      },
      {
        /*
          購読の口。RSS は /blog/feed.xml にある。

          Search Console が `/feed/` を「noindex タグによって除外」として
          挙げていた。実在しないので 404 ページが返り、その 404 ページに
          noindex が付いているだけ、という読み方になる。

          `/feed` は旧サイト（WordPress 系）の慣習的な経路で、**後継が
          はっきりしている**ので送る。ここは soft 404 の心配が無い
          （送り先が元の URL の目的とまったく同じ）。
        */
        source: "/feed",
        destination: "/blog/feed.xml",
        permanent: true,
      },
    ];
  },
  /*
    都道府県の輪郭は、内容が変わらないのに毎回取り直しになっていた。

    public/ に置いたファイルに Next.js が付ける既定は
    `Cache-Control: public, max-age=0`。ブラウザは**開くたびにサーバへ
    確認**しに行く。ETag があるので中身の再送は無いが、往復そのものが
    残る。スマホの回線では、これが「2 回目も遅い」の正体になっていた
    （利用者から報告あり）。

    県境は年に何度も動くものではない。1 日を過ぎたら裏で取り直しつつ、
    画面には手元のものをすぐ出す（stale-while-revalidate）。これなら
    輪郭を引き直したときも、翌日には行き渡る。

    **max-age を 1 年にして immutable にはしない。**ファイル名にハッシュが
    付かないので、更新したときに古いものが 1 年残りうる。
  */
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Strict-Transport-Security", value: "max-age=31536000" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "DENY" },
          {
            key: "Permissions-Policy",
            value:
              "camera=(), microphone=(self), geolocation=(self), payment=(), usb=()",
          },
          {
            key: "Content-Security-Policy",
            value: "frame-ancestors 'none'; object-src 'none'; base-uri 'self'",
          },
          // Inventory map, OAuth, media and inline-script needs before enforcing.
          {
            key: "Content-Security-Policy-Report-Only",
            value:
              "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https:; font-src 'self' data:; connect-src 'self' https: wss:; media-src 'self' blob: https:; worker-src 'self' blob:; frame-src https:; frame-ancestors 'none'; object-src 'none'; base-uri 'self'; form-action 'self'",
          },
        ],
      },
      // 同じ名前のヘッダは後に書いたほうが勝つので、共通の設定より後に置く。
      {
        source: "/admin/:path*",
        headers: [
          { key: "Content-Security-Policy", value: adminCsp },
          { key: "Referrer-Policy", value: "no-referrer" },
          { key: "Cache-Control", value: "private, no-store" },
        ],
      },
      {
        source:
          "/api/:path(user-config|profile-presets|spots|saved-analyses|favorite-days|reminders|admin|relocation)/:rest*",
        headers: [{ key: "Cache-Control", value: "private, no-store" }],
      },
      {
        source: "/prefectures.geojson",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=86400, stale-while-revalidate=604800",
          },
        ],
      },
      /*
        記事の図（public/blog）、案内役の絵（public/guide）、ホームの表紙
        （public/home）。

        実在するのは次だけ。blog は png と webp（900 幅の `-900.webp` を
        含む）。guide は png / webp / jpg / avif、home は webp。地図タイル
        （/zoning-overview）と /ogp.png・アイコンは記事の表示とは別物なので
        ここには含めない。

        県境と同じ理由で、ファイル名に内容ハッシュが無い。1 年の immutable
        にはしない。1 日を過ぎたら裏で取り直し、画面には手元のものを出す。
      */
      {
        source: "/:dir(blog|guide|home)/:file(.*\\.(?:png|webp|jpe?g|avif))",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=86400, stale-while-revalidate=604800",
          },
        ],
      },
    ];
  },
  /*
    /api/v1 への書き換えは外した。

    この転送先（別プロセスの API）を呼ぶ画面は **#559 で全部消えている**
    （docs/improvement-backlog.md 9 節。widget 群・DynamicCanvas ごと
    2,829 行）。`grep -rn "/api/v1" src/` は 0 件。

    残しておくと、誰かが /api/v1/… を叩いたときに 127.0.0.1:8000 へ
    転送しようとして**繋がらないまま待たされる**。実在しない経路は
    404 を返すほうが正しい。
  */
};

export default nextConfig;
