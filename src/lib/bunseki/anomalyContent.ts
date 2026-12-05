export type AnomalyId =
  | "year-end-rally"
  | "setsubun-higan"
  | "sell-in-may"
  | "turn-of-month"
  | "sq-week"
  | "usdjpy-monthly";

export interface AnomalySource {
  text: string;
  url: string;
}

export interface AnomalyItem {
  id: AnomalyId;
  name: string;
  mode: "stats" | "explain";
  explain: string;
  sources: AnomalySource[];
  methodNote?: string;
}

export const ANOMALIES: readonly AnomalyItem[] = [
  {
    id: "year-end-rally",
    name: "年末ラリー（サンタクロース・ラリー）",
    mode: "explain",
    explain:
      "米国株で、12月の最後の5営業日と翌年1月の最初の2営業日に株価が上がりやすいとされる経験則です。節税のための売りが一巡して買い戻しが入ることや、機関投資家が休暇に入ることが理由に挙げられますが、理論的な根拠はないとされています。日本株では『掉尾の一振』という相場格言があります。",
    sources: [
      {
        text: "SMBC日興証券 クリスマスラリー",
        url: "https://www.smbcnikko.co.jp/terms/japan/ku/J0937.html",
      },
      {
        text: "日本経済新聞（会員限定）",
        url: "https://www.nikkei.com/article/DGXZQOUB0517I0V01C25A2000000/",
      },
    ],
  },
  {
    id: "setsubun-higan",
    name: "節分天井・彼岸底",
    mode: "explain",
    explain:
      "年明けに上昇した株式相場が節分（2月上旬）ごろに天井をつけ、春の彼岸（3月中旬〜下旬）ごろに底をつけるという相場の言い伝えです。もとは米相場の格言とされ、3月決算の売りが背景に挙げられます。一方で、実際の検証では規則性は見られず有効ではないとする解説もあります。",
    sources: [
      {
        text: "野村證券",
        url: "https://www.nomura.co.jp/terms/japan/se/A02124.html",
      },
      {
        text: "SMBC日興証券",
        url: "https://www.smbcnikko.co.jp/terms/japan/se/J0939.html",
      },
      {
        text: "東海東京証券",
        url: "https://www.tokaitokyo.co.jp/kantan/term/detail_0585.html",
      },
      {
        text: "国立天文台 令和8年暦要項",
        url: "https://eco.mtk.nao.ac.jp/koyomi/yoko/2026/rekiyou262.html",
      },
    ],
    methodNote:
      "節分＝立春の前日、春の彼岸＝春分の日の前後3日（計7日間）。日付はサイトの節気計算から求めています。",
  },
  {
    id: "sell-in-may",
    name: "Sell in May（ハロウィン指標）",
    mode: "explain",
    explain:
      "『5月に売って去れ』という格言で、株式の収益率は5〜10月より11〜4月のほうが高いとされます。Bouman & Jacobsen (2002) は1970〜1998年の各国の株価指数でこの違いを報告しています。当サイトでは株価指数の値を扱えないため、自前の統計は出しません。",
    sources: [
      {
        text: "Bouman & Jacobsen (2002), American Economic Review 92(5)",
        url: "https://www.aeaweb.org/articles?id=10.1257%2F000282802762024683",
      },
    ],
  },
  {
    id: "turn-of-month",
    name: "月末月初",
    mode: "stats",
    explain:
      "株式では、月末の最終営業日から翌月の最初の数営業日に収益率が高いと報告されてきました（Lakonishok & Smidt 1988、Ariel 1987）。ここでは株価指数ではなく、FRBが公表するドル円で同じ見方を自分で計算しました。",
    sources: [
      {
        text: "Lakonishok & Smidt (1988)",
        url: "https://academic.oup.com/rfs/article-abstract/1/4/403/1566965",
      },
      {
        text: "Ariel (1987)",
        url: "https://doi.org/10.1016/0304-405X(87)90066-3",
      },
      {
        text: "FRB H.10",
        url: "https://www.federalreserve.gov/releases/h10/",
      },
    ],
  },
  {
    id: "sq-week",
    name: "SQ週",
    mode: "explain",
    explain:
      "SQ（特別清算数値）は、株価指数先物の最終決済やオプションの権利行使に使う値です。日経225先物・オプションでは限月の第2金曜日が基準で、休業日にあたる場合は繰り上がります。3・6・9・12月はメジャーSQと呼ばれます。SQ週の値動きの傾向は株価指数の値が必要なため、当サイトでは確かめていません。",
    sources: [
      {
        text: "JPX 用語集",
        url: "https://www.jpx.co.jp/glossary/ta/326.html",
      },
      {
        text: "JPX 取引最終日・受渡決済期日",
        url: "https://www.jpx.co.jp/derivatives/rules/last-trading-day/index.html",
      },
      {
        text: "MUFG モルガン・スタンレー証券",
        url: "https://www.sc.mufg.jp/learn/terms/sa/174.html",
      },
    ],
  },
  {
    id: "usdjpy-monthly",
    name: "ドル円の月別の癖",
    mode: "stats",
    explain:
      "FRBのドル円（ニューヨーク正午）で、月ごとの月間変化率を過去20年について自分で集計しました。標本は月ごとに20件と小さく、偶然の範囲かもしれません。",
    sources: [
      {
        text: "FRB H.10",
        url: "https://www.federalreserve.gov/releases/h10/",
      },
    ],
  },
];
