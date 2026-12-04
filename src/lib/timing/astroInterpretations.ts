export type AstroInterpretationKey =
  | "mercury-retrograde"
  | "retrograde"
  | "eclipse"
  | "ingress";

export const ASTRO_INTERPRETATION_ORDER: readonly AstroInterpretationKey[] = [
  "mercury-retrograde",
  "retrograde",
  "eclipse",
  "ingress",
];

export const ASTRO_INTERPRETATION_NOTE =
  "ここから下は、古くから伝えられてきた西洋占星術の見立て（占い上の参考）です。上の天文計算の事実とは切り分けて、予定を見直すきっかけ程度にお読みください。";

export const ASTRO_INTERPRETATIONS: Record<AstroInterpretationKey, string> = {
  "mercury-retrograde":
    "西洋占星術の伝統では、水星の逆行の時期は、連絡の行き違いや契約書類・移動経路の再確認を意識する時期として語られることがあります（占い上の参考）。",
  retrograde:
    "西洋占星術の伝統では、惑星の逆行の時期は、物事を見直す時期として語られることがあります（占い上の参考）。",
  eclipse:
    "占星術の文脈では、日食・月食は暮らしや区切りを静かに振り返る節目として扱われることがあります（占い上の参考）。",
  ingress:
    "太陽や惑星が黄道30度の区切りを越える時期は、季節や気分の切り替わりを重ねて読まれることがあります（占い上の参考）。",
};

export const ASTRO_PANEL_TITLE = "天体の事実カレンダー";

export const ASTRO_PANEL_INTRO =
  "空のめぐりの中で、計算から日時が定まる出来事を並べています。西洋占星術の読み方は、下の別枠に占い上の参考として分けています。";

export const ASTRO_PANEL_NO_INPUT_NOTE =
  "出生地の入力なしで見られる、地球・日本標準時基準の天文の事実です。";

export const ASTRO_RETROGRADE_EXPLANATION =
  "逆行は、地球との公転速度の差によって、地球から見た惑星の見かけの進む向きが西向きになる期間です。始まりと終わりの『留』は、見かけの動きが止まって向きが変わる時刻です。";

export const ASTRO_SOURCE_NOTE =
  "惑星の位置は astronomy-engine（Don Cross、MIT License）で地心の視黄経（当日の真黄道）を計算し、留と30度の境界を通る時刻を日本標準時（JST）の分単位に直しています（加工）。代表的な時刻は NASA/JPL Horizons System の値と照らし、数分以内で合うことを確かめています（2026年12月5日）。太陽の黄経の入りは、このサイトの二十四節気の計算をそのまま使っています。日食・月食は同じ計算で求め、東京で見えるかは最大食の時刻に月（日食は東京での食の最大時刻に太陽）が地平線より上にあるかで示しています。NASA/Caltech/JPL の後援や保証を意味するものではありません。";

export const ASTRO_SOURCE_LINKS: readonly {
  label: string;
  url: string;
  note: string | null;
}[] = [
  {
    label: "NASA/JPL Horizons System",
    url: "https://ssd.jpl.nasa.gov/horizons/",
    note: null,
  },
  {
    label: "NASA Eclipse Web Site",
    url: "https://eclipse.gsfc.nasa.gov/",
    note: "食の検算参照",
  },
  {
    label: "国立天文台 暦計算室",
    url: "https://eco.mtk.nao.ac.jp/koyomi/",
    note: "国内の暦・可視の検算参照",
  },
  {
    label: "astronomy-engine",
    url: "https://github.com/cosinekitty/astronomy",
    note: null,
  },
];

export const ASTRO_NON_INTERFERENCE_NOTE =
  "このパネルの天文計算は、九星の段階や天体ライン（太陽・金星・木星）の表示・加点には合算していません。";
