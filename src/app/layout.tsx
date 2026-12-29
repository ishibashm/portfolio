import type { Metadata, Viewport } from "next";
import { consentDefaultScript, getAdsenseIds } from "@/lib/adsense";
import { privateQueryGuardScript } from "@/lib/privateQuery";
import { SITE_AUTHOR, SITE_AUTHOR_ID } from "@/lib/siteAuthor";
import { SITE_SAME_AS } from "@/lib/siteChannels";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { themeScript } from "@/lib/theme";
import {
  CORE_ROUTES,
  INDEXED_ROBOTS,
  SITE_NAME,
  SITE_TAGLINE,
  SITE_DESCRIPTION,
} from "@/lib/siteStructure";

/*
  Geist は preload しない。既定では 2 書体ぶん（gzip 52 KB）が
  `<link rel="preload">` で最優先に落ちてきて、描画を止める CSS と
  hydration に要る JS の帯域を先に食う（遅い回線 400 kbps の実測で
  1 秒ぶん）。日本語の本文は端末のフォントで描くので、Geist が要る
  のは英数字だけ。文字が出てから届いても差し支えない（display は
  next/font の既定 swap）。
*/
const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
  preload: false,
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
  preload: false,
});

/*
  明朝体（Shippori Mincho）はここで呼ばない。next/font を layout で
  呼ぶと、その @font-face（2 ウェイトで gzip 62 KB）が全頁の描画を
  止める stylesheet に入る。`lib/serifFont` に置いて、hydration 後に
  `SerifFontLoader` が読む。それまでは下の :root の既定（端末の明朝体）。
*/

// サイトの説明は src/lib/siteStructure.ts に集約している。
// 以前は「メタハブ／真太陽時クロック＋Katmerナレッジエンジン」と名乗っており、
// 実際の中身（引越しの方位と物件選び）と一致していなかった。
const TITLE = `${SITE_NAME} | ${SITE_TAGLINE}`;

export const metadata: Metadata = {
  // canonical を相対パスで書けるようにする基準。
  // これが無いと各ページの alternates.canonical が解決されない。
  metadataBase: new URL("https://cloud-palette.com"),
  alternates: { canonical: "/" },
  title: {
    default: TITLE,
    template: `%s | ${SITE_NAME}`,
  },
  description: SITE_DESCRIPTION,
  manifest: "/manifest.json",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: SITE_NAME,
  },
  openGraph: {
    title: TITLE,
    description: SITE_DESCRIPTION,
    url: "https://cloud-palette.com",
    siteName: SITE_NAME,
    locale: "ja_JP",
    type: "website",
    // 共有されたときのプレビュー画像。これが無いと SNS やチャットで
    // 画像の無いカードになり、開かれる割合が落ちる。
    images: [
      {
        url: "/ogp.png",
        width: 1200,
        height: 630,
        alt: `${SITE_NAME} - ${SITE_TAGLINE}`,
      },
    ],
  },
  /*
    **card と site だけを置く。title / description / images をここに書かない。**

    2026-09-05 に実測して分かった。ここに title・description・images を
    書いていたせいで、**サイト内の全ページがルートの値を継承していた。**
    子ページはどれも openGraph しか上書きしていない（twitter を書いた
    ページは 1 つも無い）ので、

        og:title      北海道札幌市中央区から見た方位別のエリアと家賃相場
        twitter:title Cloud Palette | 引越しの方位とタイミングを決める

    という食い違いが 1,127 の市区町村ページ・47 の県ページ・27 の記事の
    全部で起きていた。X で共有すると、どこを共有しても同じカードになる。
    #948 で og:image を記事ごとにしたときに、こちら側を見落としている。

    title / description / images を省くと、Next が**各ページの title / description / og:image**
    から twitter を組む。ビルド後の HTML で確かめた（推測ではない）。

        記事      twitter:title 凶方位への移動を、吉が上回ることはできるのか
                  twitter:image /blog/can-good-outweigh-a-bad-move.png
        市区町村  twitter:title 北海道札幌市中央区から見た方位別の…
        ホーム    従来どおり（ルートの title / description / ogp.png）

    card だけは既定が summary（小さなサムネイル）なので、ここに残す。
  */
  twitter: {
    card: "summary_large_image",
    site: "@cloud8wq",
  },
  /*
    画像プレビューの上限。**指定が無いときの既定は standard**（小さな
    サムネイル）で、Google Discover は large を条件に挙げている。
    Discover は画像で読ませる面なので、これが無いと内容と関係なく載らない。

    定義は siteStructure に置いてある。**頁側で robots を宣言すると
    ここは丸ごと上書きされる**ので、index を名乗る頁も同じ定数を使う。
  */
  robots: INDEXED_ROBOTS,
  verification: {
    google: process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION,
  },
};

/*
  themeColor は Next 15 で metadata から viewport へ移った。metadata に
  置いたままだと全頁のビルドで警告が出る（1,447 行）。値は変えていない。
*/
export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#faf7f2" },
    { media: "(prefers-color-scheme: dark)", color: "#151722" },
  ],
};

import { GlobalSidebar } from "@/components/GlobalSidebar";
import { SiteFooter } from "@/components/SiteFooter";
import { PageViewBeacon } from "@/components/PageViewBeacon";
import { AdminDocumentWatcher } from "@/components/admin/AdminDocumentBoundary";
import { AccountClearedWatcher } from "@/components/AccountClearedWatcher";
import { ChunkLoadRecovery } from "@/components/ChunkLoadRecovery";
import { SerifFontLoader } from "@/components/SerifFontLoader";
import { SiteShirube } from "@/components/guide/SiteShirube";

/*
  サイトの配色・光量・角丸・書体は定数で持つ。

  以前は AgentTheme テーブルの最新行を毎回（60 秒キャッシュ）読んでいたが、
  サイト内からテーマを書き込む経路（ホームの AI 相談）はもう無く、DB に
  残っていた最新行の値で固まっていた。ここではその値（2026-10-29 に本番の
  HTML で確認した値）をそのまま写して、全ページのレイアウトから DB 参照を外す。
  見た目は変わらない。地色・文字色は以前から固定。
*/
const SITE_THEME = {
  glowColor: "#1e3a6e",
  glowIntensity: 0.5,
  animationSpeed: "4s",
  noiseOpacity: 0.05,
  borderRadius: "8px",
} as const;

const jsonLdSchema = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "WebSite",
      "@id": "https://cloud-palette.com/#website",
      url: "https://cloud-palette.com",
      name: SITE_NAME,
      alternateName: SITE_TAGLINE,
      description: SITE_DESCRIPTION,
      publisher: {
        "@id": "https://cloud-palette.com/#organization",
      },
      inLanguage: "ja",
    },
    {
      "@type": "Organization",
      "@id": "https://cloud-palette.com/#organization",
      name: SITE_NAME,
      alternateName: "Cloud Palette Core Labs",
      url: "https://cloud-palette.com",
      logo: "https://cloud-palette.com/icon-512.png",
      // 運営している公式の YouTube チャンネルと X アカウント。検索エンジンが同じ運営元だと
      // 結び付けられるようにする。作っていないチャンネルは載せない。
      sameAs: [...SITE_SAME_AS],
    },
    {
      "@type": "Organization",
      "@id": SITE_AUTHOR_ID,
      name: SITE_AUTHOR.name,
      url: SITE_AUTHOR.url,
      sameAs: [...SITE_AUTHOR.sameAs],
      parentOrganization: {
        "@id": "https://cloud-palette.com/#organization",
      },
      knowsAbout: [...SITE_AUTHOR.knowsAbout],
    },
    {
      "@type": "WebApplication",
      name: SITE_NAME,
      alternateName: SITE_TAGLINE,
      operatingSystem: "All",
      // 引越し・住まい探しの道具として申告する。以前は BusinessApplication で、
      // 中身（住居選び）とカテゴリが一致していなかった。
      applicationCategory: "LifestyleApplication",
      url: "https://cloud-palette.com",
      description: SITE_DESCRIPTION,
      inLanguage: "ja",
      featureList: CORE_ROUTES.map((r) => r.label),
    },
  ],
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  // 見本値のまま広告スクリプトを読み込まない。
  const adsense = getAdsenseIds();

  const {
    glowColor,
    glowIntensity,
    animationSpeed,
    noiseOpacity,
    borderRadius,
  } = SITE_THEME;

  // 書体はゴシック（sans）で固定。明朝の変数クラスは SerifFontLoader が
  // 届いた時点で body に付ける（見出しなどの明朝用）。
  const fontVarName = "var(--font-sans)";

  return (
    <html lang="ja" suppressHydrationWarning>
      <head>
        {/*
          座標・生まれ年・検索語を URL から外す。広告のプログラムは頁の URL を
          そのまま Google へ送るので、必ずそれより前に置く（lib/privateQuery）。
        */}
        <script
          dangerouslySetInnerHTML={{ __html: privateQueryGuardScript() }}
        />
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
        <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-status-bar-style" content="default" />

        {/* LLMO / AI Search Agent Citation Links */}
        <link rel="author" href="https://cloud-palette.com/about" />
        <link rel="help" href="https://cloud-palette.com/llms.txt" />
        <meta
          name="citation_title"
          content={`${SITE_NAME} | ${SITE_TAGLINE}`}
        />
        <meta name="citation_publisher" content={SITE_NAME} />

        {/* Search Console / AdSense の所有権確認。値は環境変数から入れる。
            コードに直書きすると、確認のたびにデプロイが必要になる。 */}
        {process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION && (
          <meta
            name="google-site-verification"
            content={process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION}
          />
        )}
        {process.env.NEXT_PUBLIC_BING_SITE_VERIFICATION && (
          <meta
            name="msvalidate.01"
            content={process.env.NEXT_PUBLIC_BING_SITE_VERIFICATION}
          />
        )}

        {/* Structured Schema.org JSON-LD */}
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLdSchema) }}
        />

        {/*
          AdSense。next/script の afterInteractive は body の末尾へ移されるが、
          サイト確認も自動広告も <head> の素のタグを見るため、ここでは素の
          script を head に置く。管理画面が出す確認用スニペットと同じ形。
        */}
        {adsense && (
          <>
            <meta name="google-adsense-account" content={adsense.client} />
            {/*
              同意モードの既定値。広告タグより前に置く（lib/adsense）。
              同意の画面は自作しない。Google 認定の CMP（AdSense の
              「プライバシーとメッセージ」）が出し、この既定値を上書きする。
              広告スクリプト自体は同意の前から head に残す（所有確認が見る）。
            */}
            <script
              dangerouslySetInnerHTML={{ __html: consentDefaultScript() }}
            />
            <script
              async
              src={`https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${adsense.client}`}
              crossOrigin="anonymous"
            />
          </>
        )}

        {/*
          左上のメニューを、React が繋がる前から開けるようにする。

          ボタンは HTML には最初から出ているのに、onClick が付くのは
          hydration のあと。実測で、押しても何も起きない時間が物件検索で
          4.6 秒（良い回線）・8.7 秒（遅い回線）あった。利用者からの
          「反応が悪い」はこれ。

          開閉は <html data-menu> だけが持ち、見た目は globals.css が
          その属性を見て描く。React（GlobalSidebar）は読むだけで、
          切り替えはここ 1 か所。二重に切り替わらない。

          head に素で置く。next/script の afterInteractive では、
          結局 hydration と同じころまで待たされて意味が無い。
        */}
        <script
          dangerouslySetInnerHTML={{
            __html: `
              document.addEventListener('click', function (e) {
                var el = e.target && e.target.closest
                  ? e.target.closest('[data-menu-toggle],[data-menu-close]')
                  : null;
                if (!el) return;
                var root = document.documentElement;
                var open = root.getAttribute('data-menu') === 'open';
                var next = el.hasAttribute('data-menu-close')
                  ? 'closed'
                  : (open ? 'closed' : 'open');
                root.setAttribute('data-menu', next);
                var btn = document.querySelector('[data-menu-toggle]');
                if (btn) btn.setAttribute('aria-expanded', next === 'open');
              });
              document.addEventListener('keydown', function (e) {
                if (e.key !== 'Escape') return;
                if (document.documentElement.getAttribute('data-menu') !== 'open') return;
                document.documentElement.setAttribute('data-menu', 'closed');
                var btn = document.querySelector('[data-menu-toggle]');
                if (btn) { btn.setAttribute('aria-expanded', 'false'); btn.focus(); }
              });
            `,
          }}
        />

        <script
          dangerouslySetInnerHTML={{
            __html: `
              if ('serviceWorker' in navigator) {
                window.addEventListener('load', function() {
                  /* 開発環境（next dev・localhost）では登録しない。前に登録された
                     SW と控え（cloud-palette-*）が残っていれば外して消す。
                     v2 の SW が開発サーバーの CSS を控えて配り続け、新しい
                     クラスが当たらず画面が崩れて見えたため（2026-12-13）。
                     外したあと 1 度だけ読み直して、新しい CSS で描き直す。 */
                  var dev = ${JSON.stringify(process.env.NODE_ENV !== "production")} ||
                    ['localhost', '127.0.0.1', '[::1]'].indexOf(location.hostname) >= 0;
                  if (dev) {
                    var hadController = !!navigator.serviceWorker.controller;
                    navigator.serviceWorker.getRegistrations().then(function(regs) {
                      return Promise.all(regs.map(function(r) { return r.unregister(); }));
                    }).then(function() {
                      if (!('caches' in window)) return;
                      return caches.keys().then(function(names) {
                        return Promise.all(names.filter(function(n) {
                          return n.indexOf('cloud-palette-') === 0;
                        }).map(function(n) { return caches.delete(n); }));
                      });
                    }).then(function() {
                      try {
                        if (hadController && !sessionStorage.getItem('sw-dev-cleared')) {
                          sessionStorage.setItem('sw-dev-cleared', '1');
                          location.reload();
                        }
                      } catch (e) {}
                    }).catch(function() {});
                    return;
                  }
                  if (navigator.webdriver === true) return;
                  navigator.serviceWorker.register('/sw.js').catch(function(err) {
                    console.log('SW registration failed: ', err);
                  });
                });
              }
            `,
          }}
        />
        <style
          dangerouslySetInnerHTML={{
            __html: `
          :root {
            --glow-color: ${glowColor} !important;
            --glow-intensity: ${glowIntensity} !important;
            --animation-speed: ${animationSpeed} !important;
            --noise-opacity: ${noiseOpacity} !important;
            --border-radius: ${borderRadius} !important;
            --font-family: ${fontVarName} !important;
            /* 明朝体が届くまでの既定。届くと next/font の変数クラスが
               body で上書きする（SerifFontLoader）。 */
            --font-shippori-mincho: "Hiragino Mincho ProN", "Yu Mincho", YuMincho, serif;
          }
          
          body {
            background: var(--background) !important;
            color: var(--foreground) !important;
            font-family: var(--font-family), sans-serif !important;
          }

          /* Global borders and card radius scaling */
          .rounded-xl {
            border-radius: var(--border-radius) !important;
          }
          .rounded-2xl {
            border-radius: calc(var(--border-radius) * 1.5) !important;
          }
          .rounded-lg {
            border-radius: calc(var(--border-radius) * 0.8) !important;
          }

          /* Ambient Glow bindings */
          .text-glow {
            text-shadow: 0 0 10px var(--glow-color), 0 0 20px var(--glow-color) !important;
            opacity: var(--glow-intensity);
          }

          /* Screen grain noise overlay */
          body::before {
            content: "";
            position: fixed;
            top: 0;
            left: 0;
            width: 100vw;
            height: 100vh;
            opacity: var(--noise-opacity);
            pointer-events: none;
            z-index: 9999;
            background-image: url("data:image/svg+xml,%3Csvg viewBox='0 0 200 200' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='noiseFilter'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.65' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23noiseFilter)'/%3E%3C/svg%3E");
          }
        `,
          }}
        />
      </head>
      <body
        className={`${geistSans.variable} ${geistMono.variable} antialiased`}
      >
        <SerifFontLoader />
        <ChunkLoadRecovery />
        <AdminDocumentWatcher />
        <AccountClearedWatcher />
        <PageViewBeacon />
        <div className="flex min-h-screen">
          <GlobalSidebar />
          {/* 投稿欄はここに置かない。記事（/blog/[slug]）だけに出す
              （利用者の指示）。以前は PageComments を置いて中核 9 頁
              すべてに出していた。 */}
          <div className="flex min-w-0 w-full flex-1 flex-col">
            <main className="site-main-content flex-1 w-full min-w-0 pt-14 lg:pt-0">
              {children}
            </main>
            <SiteFooter />
          </div>
        </div>
        {/* 画面の中を歩き回って案内するしるべ（管理画面などには出ない） */}
        <SiteShirube />
      </body>
    </html>
  );
}
