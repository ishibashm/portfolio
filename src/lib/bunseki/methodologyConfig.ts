export const METHODOLOGY_BASE = "/bunseki/methodology" as const;

export const METHODOLOGY_POLICY = {
  pageName: "ものさしの作り方",
  slugLanguage: "en",
  doi: null as string | null,
  peerReviewed: false,
  reportType: "技術報告（未査読）",
  license: null as string | null, // 未決: 決まるまで /terms に従う
  licenseFallbackUrl: "/terms",
  supersededVersionRobots: "noindex",
  provisional: [
    "ライセンス",
    "参照実装の言語",
    "スラッグの言語（英字で仮置き）",
    "旧版のnoindex",
    "DOI（取らない前提で仮置き）",
  ],
} as const;

export const UNREVIEWED_NOTICE =
  "本文書は外部の専門家による査読を受けた学術論文ではありません。サイト運営者が計算手順と限界を隠さず公開し、誰でも検算できるように論文形式で記した技術報告（定義書）です。" as const;

export const VIX_NOTICE =
  "これは VIX（恐怖指数）そのものではありません。公開データから作った別の指標です。" as const;

export const CBOE_VIX_URL =
  "https://www.cboe.com/tradable_products/vix/" as const;

export const REPRO_PENDING_NOTICE =
  "再現用ファイル（定義JSON・入出力CSV・参照実装）は、利用条件（ライセンス）が決まってから公開します。" as const;
