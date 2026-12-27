import { MetadataRoute } from "next";
import { NON_CORE_DISALLOW } from "@/lib/siteStructure";

/**
 * 公開範囲は src/lib/siteStructure.ts に一本化している。
 *
 * 引越しの方位とタイミングというテーマから外れるページ（株価トレンド、
 * X閲覧、可視化ツールなど）を検索とAIクローラから閉じる。何のサイトか
 * 定まらないと回遊も広告カテゴリも決まらないため、露出を中核に絞る。
 * ページ自体は消していないので、URL を知っていれば従来どおり使える。
 */
export default function robots(): MetadataRoute.Robots {
  const baseUrl =
    process.env.NEXT_PUBLIC_BASE_URL || "https://cloud-palette.com";

  const disallow = [
    "/admin/",
    "/api/",
    "/relocation/candidates",
    /*
      /bunseki は索引しない頁（NOINDEX_ROBOTS）だが、noindex は「取りに来る」
      ことを止めない。2026-12-09 21:14 UTC の #1978 でサイドバー（全頁）に
      入口が付き、頁の中の SummaryCard が range・s・pref・tf・stl の組み
      合わせで URL を作るので、クローラが辿る先が組み合わせの数だけ増える。
      この頁は revalidate = 0 で、開くたびに十数本の取得と相関などの計算を
      走らせる（キャッシュに載らない）。

      その翌日から本番が詰まった。/api/health（何も import しない）が
      0.3 秒前後 → 5.4 秒・8.6 秒（keep-warm の記録、12-11）、夜間監査では
      ふつうの頁が 429（Cloud Run の受け付け待ち切れ）と 5〜11 秒を返した
      （12-10 23:43 の手動実行で 347 件中 429 が 48 件、12-11 の定時で
      304 件中 56 件）。

      利用者が開く分は今までどおり使える。行儀のよいクローラだけを止める。

      以前は "/bunseki" と書いていたが、robots.txt は前方一致なので
      /bunseki/methodology 以下（INDEXED_ROBOTS で索引させ、sitemap にも
      載せている解説頁）まで取りに来られなくなっていた。本体だけに絞る。
      - "/bunseki$" … 末尾の $ は URL の終わり（Google の robots.txt 仕様）
      - "/bunseki?" … 負荷の元はクエリの組み合わせなので、こちらも要る。
        $ だけにすると /bunseki?range=… が素通りになる（? は字面どおり）
    */
    "/bunseki$",
    "/bunseki?",
    /*
      /houi/planner 本体（クエリなし）は索引する頁として残しつつ、
      クエリ付きの組合せ（?from=<code>&star=...&purpose=...&weeks=...）は
      noindex かつ force-dynamic の重い計算を走らせるため辿らせない。
      前方一致の "/houi/planner" にすると本体まで止まるため "?" 付きだけ塞ぐ。
    */
    "/houi/planner?",
    ...NON_CORE_DISALLOW,
  ];

  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow,
      },
      // Explicit rules for AI Search & Agent Crawlers (LLMO / GEO)
      //
      // 中身は "*" と同じ。名前を挙げるのは、AI の検索・回答に引かれて
      // よいと明示するため。検索用（索引を作る）と、利用者の依頼で頁を
      // 取りに来るもの（-User）は別の名前で来るので両方挙げる。
      // Claude-Web は Anthropic が使わなくなった名前なので外した
      // （外しても "*" に落ちるだけで、許す範囲は変わらない）。
      {
        userAgent: [
          "GPTBot",
          "OAI-SearchBot",
          "ChatGPT-User",
          "Google-Extended",
          "PerplexityBot",
          "Perplexity-User",
          "ClaudeBot",
          "Claude-SearchBot",
          "Claude-User",
          "Bytespider",
          "Applebot-Extended",
          "Amazonbot",
          "meta-externalagent",
          "meta-webindexer",
          "DuckAssistBot",
          "MistralAI-User",
          "cohere-ai",
        ],
        allow: ["/", "/llms.txt", "/llms-full.txt"],
        disallow,
      },
      {
        userAgent: "SERankingBacklinksBot",
        allow: "/",
        disallow,
      },
    ],
    sitemap: `${baseUrl}/sitemap.xml`,
  };
}
