export interface LicenseBasis {
  readonly label: string;
  readonly url: string;
}

export interface LicenseVerdict {
  readonly name: string;
  readonly verdict: "載せた" | "載せない";
  readonly basis: readonly LicenseBasis[];
  readonly condition: string;
  readonly contact: string | null;
  readonly fee: string | null;
}

export const LICENSE_CHECKED_AT = "2026-12-05（JST）";

export const LICENSE_VERDICTS: readonly LicenseVerdict[] = [
  {
    name: "ドル円（FRB H.10）",
    verdict: "載せた",
    basis: [
      {
        label: "FRB 利用案内（パブリックドメイン・出典明記）",
        url: "https://www.federalreserve.gov/disclaimer.htm",
      },
    ],
    condition:
      "出典を FRB と明記し、加工（変化率・z スコア）した旨を書く。印章・ロゴは使わない。",
    contact: null,
    fee: null,
  },
  {
    name: "米10年債利回り（FRB H.15）",
    verdict: "載せた",
    basis: [
      {
        label: "FRB 利用案内",
        url: "https://www.federalreserve.gov/disclaimer.htm",
      },
    ],
    condition: "同上。",
    contact: null,
    fee: null,
  },
  {
    name: "日本10年債利回り（財務省）",
    verdict: "載せた",
    basis: [
      {
        label: "財務省 国債金利情報（公共データ利用規約 第1.0版）",
        url: "https://www.mof.go.jp/jgbs/reference/interest_rate/index.htm",
      },
    ],
    condition: "出典を財務省と明記し「加工して作成」と書く。",
    contact: null,
    fee: null,
  },
  {
    name: "CFTC 建玉（TFF）と CP-ANX-W",
    verdict: "載せた",
    basis: [
      {
        label: "CFTC Web Policy（政府情報・パブリックドメイン）",
        url: "https://www.cftc.gov/MarketReports/CommitmentsofTraders/index.htm",
      },
    ],
    condition:
      "出典を CFTC と明記し加工した旨を書く。印章・ロゴは使わない。VIX 指数ではない旨を併記。",
    contact: null,
    fee: null,
  },
  {
    name: "気温・降水（気象庁・代表地点）",
    verdict: "載せた",
    basis: [
      {
        label: "気象庁ホームページ利用規約（公共データ利用規約 第1.0版）",
        url: "https://www.jma.go.jp/jma/kishou/info/coment.html",
      },
    ],
    condition:
      "「出典：気象庁ホームページ（過去の気象データ検索）」と書き、加工した旨を書く。",
    contact: null,
    fee: null,
  },
  {
    name: "原油 WTI（EIA、FRED 経由）",
    verdict: "載せた",
    basis: [
      {
        label:
          "EIA Copyrights and Reuse（米政府刊行物はパブリックドメイン。データの利用・配布可、出典に公表日を添える）",
        url: "https://www.eia.gov/about/copyrights_reuse.php",
      },
      {
        label:
          "FRED 利用条件（著作権表示のない系列は出典明記で利用可、過度なアクセスは禁止）",
        url: "https://fred.stlouisfed.org/legal/terms",
      },
      {
        label: "FRED 系列 DCOILWTICO（出典 EIA、著作権表示なし）",
        url: "https://fred.stlouisfed.org/series/DCOILWTICO",
      },
    ],
    condition:
      "「Source: U.S. Energy Information Administration, via FRED」と書き、変化率に加工した旨を書く。取得は24時間に1回までキャッシュ。",
    contact: null,
    fee: null,
  },
  {
    name: "VIX 指数（Cboe）",
    verdict: "載せない",
    basis: [
      {
        label:
          "Cboe ウェブサイト利用条件（個人・非商用の1部の利用に限り、複製・表示・配布は不可）",
        url: "https://www.cboe.com/common/terms-and-conditions-for-use-of-cboe-websites",
      },
      {
        label:
          "Cboe DataShop（外部への再配布は厳禁、問い合わせ先 marketdata@cboe.com）",
        url: "https://datashop.cboe.com/main-channel-end-of-day-summary",
      },
      {
        label: "FRED VIXCLS（Cboe の著作権表示、許可のうえ転載）",
        url: "https://fred.stlouisfed.org/series/VIXCLS",
      },
    ],
    condition: "許諾なしにサイトへ値を載せられない。再配布は要契約。",
    contact:
      "marketdata@cboe.com ／ Cboe Multi-Asset Solutions +1 312 786 7764（https://www.cboe.com/data/global-indices-feed）",
    fee: "料金額は一次情報で確認できず（VIX 計算入力の配布では追加料金が発生と記載：https://datashop.cboe.com/vix-index-eod-calculation-inputs）",
  },
  {
    name: "日経平均株価",
    verdict: "載せない",
    basis: [
      {
        label:
          "日経平均プロフィル 利用規約（データ・コンテンツを有料・無料を問わず第三者に提供しないこと）",
        url: "https://indexes.nikkei.co.jp/nkave/archives/file/terms_of_use_jp.pdf",
      },
      {
        label:
          "日経指数の利用許諾について（終値の継続的な対外提供は「確認書」の提出、遅延・リアルタイムは利用許諾契約が必要）",
        url: "https://indexes.nikkei.co.jp/nkave/archives/file/license_agreement_jp.pdf",
      },
      {
        label:
          "ユーザーズ・ガイド（CSV 等を第三者に流布、加工して流布することも不可）",
        url: "https://indexes.nikkei.co.jp/nkave/archives/file/users_guide_jp.pdf",
      },
      {
        label: "FRED NIKKEI225（第三者への再配布は日経の許可が必要）",
        url: "https://fred.stlouisfed.org/series/NIKKEI225",
      },
    ],
    condition:
      "終値の継続掲載は「確認書」の提出が条件。サイトの CSV をそのまま使うことはできないため、確認書の提出とデータ取得経路の確認が済むまで載せない。",
    contact:
      "日本経済新聞社 インデックス事業室 index@nex.nikkei.co.jp ／ 03-6256-7341",
    fee: "料金額は一次情報で確認できず",
  },
  {
    name: "S&P 500",
    verdict: "載せない",
    basis: [
      {
        label: "FRED SP500（S&P Dow Jones Indices の書面許可なしに複製不可）",
        url: "https://fred.stlouisfed.org/series/SP500",
      },
      {
        label:
          "S&P DJI Data & Index Licensing（ウェブサイト表示向けのリアルタイム値は媒体向けにライセンス）",
        url: "https://www.spglobal.com/spdji/en/about-us/data-index-licensing/",
      },
      {
        label: "S&P DJI Legal Disclaimers（書面許可なしの再配布・複製は禁止）",
        url: "https://www.spglobal.com/spdji/en/disclaimers/",
      },
    ],
    condition: "書面許可が必要。FRED 経由でも同じ。",
    contact: "index_services@spdji.com（FRED 系列注記）",
    fee: "料金額は一次情報で確認できず",
  },
  {
    name: "ダウ平均（DJIA）",
    verdict: "載せない",
    basis: [
      {
        label:
          "S&P DJI Legal Disclaimers（DJIA 商標・書面許可なしの再配布は禁止）",
        url: "https://www.spglobal.com/spdji/en/disclaimers/",
      },
      {
        label:
          "S&P DJI Data & Index Licensing（DJIA のリアルタイム値は媒体向けにライセンス）",
        url: "https://www.spglobal.com/spdji/en/about-us/data-index-licensing/",
      },
    ],
    condition: "S&P 500 と同じ提供元で、許諾が必要と解釈。",
    contact:
      "index_services@spdji.com（S&P DJI の問い合わせ先、S&P 500 の FRED 注記と同じ）",
    fee: "料金額は一次情報で確認できず",
  },
  {
    name: "TOPIX（東証株価指数）",
    verdict: "載せない",
    basis: [
      {
        label:
          "JPX 各指数ライセンス（第三者への配信・ホームページ掲載にはライセンス契約が必要で、料金が発生する場合あり。自己利用は不要）",
        url: "https://www.jpx.co.jp/markets/indices/licence/",
      },
      {
        label: "JPX サイトのご利用上の注意（許諾なしの二次利用・再配信は不可）",
        url: "https://www.jpx.co.jp/term-of-use/",
      },
    ],
    condition: "サイト掲載にはライセンス契約が必要。",
    contact: "JPX総研 クライアントサービス部 index-license@jpx.co.jp",
    fee: "レファレンス情報の料金表あり（月額・税抜）：https://www.jpx.co.jp/markets/paid-info-equities/reference/tvdivq00000024wc-att/fee_schedule_ref_data.pdf。ホームページ掲載の料金額は確認できず",
  },
  {
    name: "ナスダック総合",
    verdict: "載せない",
    basis: [
      {
        label:
          "Nasdaq Index Data Usage and Distribution Policy（CSV・JSON・API の配布は事前承認、過去データの配布も対象）",
        url: "https://assets.ctfassets.net/mx0rke14e5yt/6HcbUEVbkBsdmwwe4ekxgV/67a77206836f5005e609ecec4e05103f/Nasdaq_Global_Index_Data_Policies_08032026_Updates.pdf",
      },
      {
        label: "FRED NASDAQCOM（NASDAQ OMX Group の著作権表示）",
        url: "https://fred.stlouisfed.org/series/NASDAQCOM",
      },
    ],
    condition: "配布には Nasdaq とのデータ契約が必要。",
    contact:
      "datasales@nasdaqomx.com ／ nasdaqlicensing@nasdaqomx.com ／ +1 301 978 5307（https://indexes.nasdaqomx.com/docs/Index_Overview_FS.pdf）",
    fee: "料金額は一次情報で確認できず（学術向けの料金免除の記載はあり）",
  },
  {
    name: "SOX（フィラデルフィア半導体指数）",
    verdict: "載せない",
    basis: [
      {
        label:
          "Nasdaq が算出する指数（PHLX Semiconductor）。Nasdaq の指数データ配布ポリシーに従う",
        url: "https://www.nasdaq.com/docs/global-indexes/SOX",
      },
      {
        label: "Nasdaq Index Data Usage and Distribution Policy",
        url: "https://assets.ctfassets.net/mx0rke14e5yt/6HcbUEVbkBsdmwwe4ekxgV/67a77206836f5005e609ecec4e05103f/Nasdaq_Global_Index_Data_Policies_08032026_Updates.pdf",
      },
    ],
    condition: "無償で掲載できる条件を確認できず、ナスダックと同じ扱い。",
    contact: "datasales@nasdaqomx.com",
    fee: "料金額は一次情報で確認できず",
  },
  {
    name: "金（ゴールド）",
    verdict: "載せない",
    basis: [
      {
        label: "LBMA 貴金属価格（過去の表は MyLBMA ポータルへ移行）",
        url: "https://www.lbma.org.uk/prices-and-data/lbma-precious-metal-prices",
      },
      {
        label:
          "FRED は ICE Benchmark Administration のデータを2022年1月31日に削除",
        url: "https://fred.stlouisfed.org/news/2022/01/ice-benchmark-administration-ltd-iba-data-to-be-removed-from-fred",
      },
    ],
    condition:
      "キーなしで条件を確認できる公的機関の日次系列を確認できていない。",
    contact: "LBMA（上記ページの問い合わせ）",
    fee: "一次情報で確認できず",
  },
  {
    name: "ビットコイン（Coinbase、FRED 経由）",
    verdict: "載せない",
    basis: [
      {
        label: "FRED CBBTCUSD（Coinbase データの複製は書面許可なしに禁止）",
        url: "https://fred.stlouisfed.org/series/CBBTCUSD",
      },
    ],
    condition:
      "Coinbase の書面許可が必要。公的機関の代替系列は確認できていない。",
    contact: "Coinbase（FRED の注記には窓口の記載なし）",
    fee: "一次情報で確認できず",
  },
];
