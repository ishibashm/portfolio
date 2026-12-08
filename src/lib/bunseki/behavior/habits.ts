import type { HeroRowId } from "../hero/rows";

export interface HeuristicTag {
  readonly tag: string;
  readonly term: string;
  readonly explain: string;
  readonly whenItMisleads: string;
}

/**
 * ヒーロー時間軸の各行に対応する「心のくせ」タグ（行動経済学の代表的なバイアス）。
 * 各タグ文は全角12字以内を目安にし、当てはまらない反例（whenItMisleads）を必ず1つ添える。
 */
export const HEURISTIC_TAGS: Readonly<Record<HeroRowId, HeuristicTag>> = {
  weather: {
    tag: "いつも通りだと思う",
    term: "正常性バイアス",
    explain:
      "普段と違う気温や雨が続いても、すぐいつもの気候に戻ると軽く見やすい傾向です。",
    whenItMisleads:
      "異常気象や季節の変わり目には、平年の幅を超えた状態が長く続くことがあります。",
  },
  usdjpy: {
    tag: "直近の値に引きずられる",
    term: "アンカリング",
    explain:
      "最近よく見た水準を基準にしてしまい、数年単位の幅や1年前の水準を忘れやすい傾向です。",
    whenItMisleads:
      "金利差や物価の構造が変わったときは、過去の基準値に戻らず新しい水準に定着することがあります。",
  },
  "koyomi-events": {
    tag: "当たった例だけ覚える",
    term: "確証バイアス",
    explain:
      "暦や節目の出来事と値動きが重なった記憶だけが残り、外れた多くの例を見落としやすい傾向です。",
    whenItMisleads:
      "同じ節目でも過去の動きは上下にばらついており、毎回同じ向きに動くとは限りません。",
  },
  rates: {
    tag: "数字の見かけに惑わされる",
    term: "お金の錯覚",
    explain:
      "表面の金利（名目）だけを見て判断し、物価の変化を差し引いた実質的な買う力の増減を見落としやすい傾向です。",
    whenItMisleads:
      "物価が落ち着いている時期や借入の返済額そのものを比べるときは、名目金利の水準がそのまま負担に直結します。",
  },
  "cot-jpy": {
    tag: "みんなに合わせたくなる",
    term: "群集心理",
    explain:
      "参加者の建玉が大きく一方へ偏ると、周囲の動きにつられて同じ判断を選びやすくなる傾向です。",
    whenItMisleads:
      "建玉が極端な端に振れたあとでも、流れが反転せずさらに同じ向きへ動き続けた例が過去にもあります。",
  },
  watcher: {
    tag: "今の気分が続くと思う",
    term: "直近バイアス",
    explain:
      "足元の景況感の良さや悪さがそのまま先まで続くと感じやすく、数年単位の波を小さく見がちな傾向です。",
    whenItMisleads:
      "景気の局面が実際に切り替わった直後は、足元の変化がそのまま数か月以上続くこともあります。",
  },
  cpi: {
    tag: "待つコストが見えにくい",
    term: "現在バイアス",
    explain:
      "いまの支出を先送りする安心感を大きく見積もり、その間に物価の動きで品物の価格や買う力が変わる点を軽く見やすい傾向です。",
    whenItMisleads:
      "物価が横ばいや下落局面のとき、または価格改定や値引きが重なる時期は、待つことで支出が抑えられる場合もあります。",
  },
  housing: {
    tag: "買った値段にこだわる",
    term: "サンクコスト・損失回避",
    explain:
      "過去の購入価格やこれまでの支出を基準にしてしまい、現在の市場水準や今後の使い勝手だけで判断しにくくなる傾向です。",
    whenItMisleads:
      "住宅ローンの残債や税制の条件など、取得価格が実際の手残り資金に直結する場面では過去の価格も無視できません。",
  },
};

export function formatHeuristicLabel(rowId: HeroRowId): string {
  const entry = HEURISTIC_TAGS[rowId];
  return `${entry.tag}（${entry.term}）`;
}
