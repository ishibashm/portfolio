/**
 * 意思決定の歴史観点（参考ライブラリ /rekishi）の固定データ。
 *
 * 正本は設計書 docs/antigravity/2026-12-04-timing-fact-calendars-and-decision-history.md
 * 3.4.2 の 19 項目。文は人手で書いた静的な要約で、原文の転載はしない。
 * 点数・順位・おすすめ度は持たせない（判定を作らない）。
 *
 * 出典 URL は 2026-12-05 に開けることを確かめた。設計書で「公開前に一次学術URL確定」
 * とされていた 5 項目（甲骨・鳥占・抽籤・宗教的権威・祖先）は、ここで一次機関・
 * 学術事典の URL に差し替えた（理由は各 source の note）。
 */
import type { FactLabelKey } from "@/lib/timing/factLabels";

export type RekishiEra = "ancient" | "medieval" | "modern";
export type RekishiKind = "omen" | "community" | "nature" | "probability";
export type RekishiNature = "fortune" | "history" | "modern";

export type RekishiLink = { href: string; label: string };
export type RekishiSource = { label: string; url: string };

export type RekishiItem = {
  no: number;
  id: string;
  name: string;
  /** 時代順の並びに使うおおよその起点（西暦。紀元前は負）。表示には使わない。 */
  sortYear: number;
  era: RekishiEra;
  eraLabel: string;
  kind: RekishiKind;
  /** 性質フィルタの区分。 */
  nature: RekishiNature;
  /** カードに付ける札。占星術・農の暦のように事実と参考が混ざる項目は 2 枚。 */
  labels: FactLabelKey[];
  basis: string;
  factOrLore: string;
  placement: string;
  links: RekishiLink[];
  sources: RekishiSource[];
};

export const REKISHI_ERA_LABEL: Record<RekishiEra, string> = {
  ancient: "古代",
  medieval: "中世・近世",
  modern: "近代・現代",
};

export const REKISHI_KIND_LABEL: Record<RekishiKind, string> = {
  omen: "兆しと占術・暦",
  community: "共同体と権威・くじ",
  nature: "自然観察と生活暦",
  probability: "確率・統計と現代の意思決定支援",
};

export const REKISHI_NATURE_LABEL: Record<RekishiNature, string> = {
  fortune: "占い上の参考（言い伝え・占術）",
  history: "歴史上の参考（制度・生活知）",
  modern: "現代の考え方（数理・統計）",
};

export const REKISHI_INTRO =
  "人は古くから、大切な節目でさまざまな手がかりに耳を傾けてきました。言い伝えから数理の考え方まで、時代や種類ごとに静かに並べています。どれか一つを正解とするものではありません。";

export const REKISHI_OUTRO =
  "占いや暦の言い伝えも、統計の測った値も、人の迷いに形を与えるために生まれてきました。どれをどのくらい参考にするかは、ご自身の暮らしに合わせてお選びください。";

const NDL_KOYOMI: RekishiSource = {
  label: "国立国会図書館「日本の暦」",
  url: "https://www.ndl.go.jp/koyomi/",
};
const NAOJ_KOYOMI: RekishiSource = {
  label: "国立天文台 暦計算室",
  url: "https://eco.mtk.nao.ac.jp/koyomi/",
};
const NIRC_ONMYODO: RekishiSource = {
  label:
    "増尾伸一郎「Chinese Religion and the Formation of Onmyōdō」Japanese Journal of Religious Studies 40/1（南山宗教文化研究所、2013）",
  url: "https://nirc.nanzan-u.ac.jp/journal/6/article/1363/pdf/download",
};
const SEP_SOCIAL_CHOICE: RekishiSource = {
  label: "Stanford Encyclopedia of Philosophy「Social Choice Theory」",
  url: "https://plato.stanford.edu/entries/social-choice/",
};

export const REKISHI_ITEMS: readonly RekishiItem[] = [
  {
    no: 1,
    id: "koukotsu",
    name: "甲骨と占卜",
    sortYear: -1300,
    era: "ancient",
    eraLabel: "古代（殷代・紀元前14〜11世紀ごろ）",
    kind: "omen",
    nature: "fortune",
    labels: ["fortune"],
    basis:
      "牛の肩甲骨や亀の甲羅を熱して生じたひび割れ（卜兆）の形を読み、祭祀・天候・収穫・遠征・往来などを占いました。問いと結果は骨に刻まれ、甲骨文字として残っています。",
    factOrLore:
      "占卜が行われ、記録が残っていることは史実です。ひび割れに意味を読み取ること自体は言い伝え（占い上の参考）です。",
    placement:
      "読み物としてだけ並べています。古代の国家が移動や祭祀を決めた手がかりの一つとして紹介し、機能にはしていません。",
    links: [],
    sources: [
      {
        label:
          "UNESCO Memory of the World「Chinese Oracle-Bone Inscriptions」（2017年登録）",
        url: "https://www.unesco.org/en/memory-world/chinese-oracle-bone-inscriptions",
      },
    ],
  },
  {
    no: 2,
    id: "augurium",
    name: "ローマの鳥占（アウグリウム）",
    sortYear: -700,
    era: "ancient",
    eraLabel: "古代（ローマ）",
    kind: "omen",
    nature: "fortune",
    labels: ["fortune"],
    basis:
      "鳥の飛ぶ方角や鳴き声、餌のついばみ方などの兆しを、神官（アウグル）が決まった作法で観察しました。公の行事や決定の前に、神々の意向を確かめる手続きとされました。",
    factOrLore:
      "神官団と鳥占の制度が存在したことは史実です。兆しの読み方は言い伝え（占い上の参考）です。",
    placement:
      "読み物としてだけ並べています。公的な行事の日取りを確かめた古い例として紹介し、機能にはしていません。",
    links: [],
    sources: [
      {
        label:
          "William Smith ed.「A Dictionary of Greek and Roman Antiquities」(1890) AUGUR（Perseus Digital Library, Tufts University）",
        url: "https://www.perseus.tufts.edu/hopper/text?doc=Perseus%3Atext%3A1999.04.0063%3Aentry%3Daugur-cn",
      },
    ],
  },
  {
    no: 3,
    id: "delphi",
    name: "デルフォイの神託",
    sortYear: -800,
    era: "ancient",
    eraLabel: "古代（ギリシア）",
    kind: "omen",
    nature: "fortune",
    labels: ["fortune"],
    basis:
      "アポロン神殿の巫女（ピュティア）が伝える言葉（神託）に、植民や移住、戦いの前の相談が持ち込まれました。",
    factOrLore:
      "聖域と神託の制度は史実で、遺跡は世界遺産です。託宣の中身の解釈は宗教上の言い伝え（占い上の参考）です。",
    placement:
      "読み物としてだけ並べています。移住や大きな決断の前に人が相談に訪れた場所として紹介しています。",
    links: [],
    sources: [
      {
        label: "UNESCO World Heritage Centre「Archaeological Site of Delphi」",
        url: "https://whc.unesco.org/en/list/393",
      },
    ],
  },
  {
    no: 4,
    id: "astrology",
    name: "占星術",
    sortYear: -1000,
    era: "ancient",
    eraLabel: "古代〜現代",
    kind: "omen",
    nature: "fortune",
    labels: ["astro", "fortune"],
    basis:
      "太陽・月・惑星の位置や並び（天体暦の計算）に、象徴の体系を重ねて読みます。",
    factOrLore:
      "天体がいつどこにあるかは計算で求めた天文の事実です。その位置に意味を重ねる読み方は占い上の参考です。この二つは分けて扱います。",
    placement:
      "天体の事実カレンダーで、逆行・黄経の入り・食を「計算で求めた天文の事実」として並べ、西洋占星術の読み方は別の折りたたみ枠に「占い上の参考」として分けています。既存の天体ラインの表示や加点には足していません。",
    links: [
      { href: "/koyomi-jijitsu", label: "年間の事実カレンダー（天文の事実）" },
    ],
    sources: [
      {
        label: "NASA/JPL Horizons System（天体位置の検算）",
        url: "https://ssd.jpl.nasa.gov/horizons/",
      },
      NDL_KOYOMI,
    ],
  },
  {
    no: 5,
    id: "eki",
    name: "易（『易経』・占筮）",
    sortYear: -900,
    era: "ancient",
    eraLabel: "古代〜現代",
    kind: "omen",
    nature: "fortune",
    labels: ["fortune"],
    basis:
      "陰陽の変化を表す六十四卦と古典『易経』の文、筮竹などで偶然に卦を選ぶ手続きに拠ります。",
    factOrLore:
      "変化を観察する古典哲学として読まれてきた一方、占いとしての用い方は言い伝え（占い上の参考）です。",
    placement:
      "読み物としてだけ並べています。変化の局面を言葉にする古典の枠組みとして紹介し、新しい占いの機能は作っていません。",
    links: [],
    sources: [
      {
        label:
          "Stanford Encyclopedia of Philosophy「Chinese Philosophy of Change (Yijing)」",
        url: "https://plato.stanford.edu/entries/chinese-change/",
      },
    ],
  },
  {
    no: 6,
    id: "onmyodo",
    name: "陰陽道",
    sortYear: 675,
    era: "medieval",
    eraLabel: "古代末〜中世（日本）",
    kind: "omen",
    nature: "fortune",
    labels: ["fortune"],
    basis:
      "陰陽五行説をもとにした暦法・天文観測と、方位や日時の吉凶の体系です。律令のもとで陰陽寮という役所が置かれました。",
    factOrLore:
      "陰陽寮が置かれ、儀礼が行われたことは文化史上の史実です。吉凶の読み方は言い伝え（占い上の参考）です。",
    placement:
      "読み物としてだけ並べ、このサイトの九星や天中殺の表示の文化的な背景として紹介しています。新しい判定は作っていません。",
    links: [{ href: "/houi", label: "本命星と吉方位の早見表" }],
    sources: [NIRC_ONMYODO],
  },
  {
    no: 7,
    id: "katatagae",
    name: "方違え",
    sortYear: 900,
    era: "medieval",
    eraLabel: "平安〜中世（日本）",
    kind: "omen",
    nature: "fortune",
    labels: ["fortune"],
    basis:
      "陰陽道の方位の忌み（天一神・太白神など）を避けるため、いったん別の方角に泊まってから目的地へ向かう移動の慣わしです。",
    factOrLore:
      "平安貴族などの生活の慣わしとしては史実です。方位を忌むこと自体は言い伝え（占い上の参考）です。",
    placement:
      "読み物として並べ、方位と引越し時期の画面への歴史的な背景として紹介しています。方違えの判定は作っていません。",
    links: [
      { href: "/houi", label: "本命星と吉方位の早見表" },
      { href: "/relocation/timing", label: "引越し時期の分析" },
    ],
    sources: [NIRC_ONMYODO],
  },
  {
    no: 8,
    id: "rokuyo",
    name: "六曜・暦注（九星・天中殺の案内つき）",
    sortYear: 1700,
    era: "medieval",
    eraLabel: "近世〜現代（日本）",
    kind: "omen",
    nature: "fortune",
    labels: ["fortune"],
    basis:
      "暦に書き添えられた日の注記（先勝・友引・大安などの六曜、選日、干支・九星など）です。",
    factOrLore:
      "江戸時代以降の民間の暦や慣わしとして広まった言い伝え（占い上の参考）です。",
    placement:
      "ここでは作り直しません。日取りの画面にある六曜・暦注・九星・天中殺の由来を短く紹介し、その画面へ案内するだけです。",
    links: [
      { href: "/calendar", label: "引越しの日取りを選ぶ" },
      { href: "/houi/tenchusatsu", label: "天中殺の早見" },
    ],
    sources: [NDL_KOYOMI, NAOJ_KOYOMI],
  },
  {
    no: 9,
    id: "zencho",
    name: "前兆",
    sortYear: -1500,
    era: "ancient",
    eraLabel: "古代〜近世（各地）",
    kind: "omen",
    nature: "fortune",
    labels: ["fortune"],
    basis:
      "彗星・日食・天候の異変・動物の異変など、日常から外れた出来事を吉凶のしるしとみなす見方です。",
    factOrLore:
      "自然現象そのものは事実です。それを人の出来事に結びつけることは言い伝え（占い上の参考）です。",
    placement:
      "読み物として並べ、日食・月食をまず計算で日時が決まる事実として眺め直せるよう、事実カレンダーへ案内しています。",
    links: [
      {
        href: "/koyomi-jijitsu?tab=astro&kind=eclipse",
        label: "日食・月食の事実カレンダー",
      },
    ],
    sources: [
      NDL_KOYOMI,
      { label: "NASA Eclipse Web Site", url: "https://eclipse.gsfc.nasa.gov/" },
    ],
  },
  {
    no: 10,
    id: "kuji",
    name: "くじ（抽籤）",
    sortYear: -500,
    era: "ancient",
    eraLabel: "古代〜現代",
    kind: "community",
    nature: "history",
    labels: ["history"],
    basis:
      "人の偏りを入れずに選ぶ手続きです。神意の表れとみなした古い例から、古代アテネで役職や陪審員を選んだ抽籤器（クレロテリオン）、近代の無作為抽出まで続きます。",
    factOrLore:
      "制度・手続きとしては史実です。神意とみる解釈は言い伝えで、公平に選ぶ手続きとしては実務の知恵です（歴史上の参考）。",
    placement:
      "読み物としてだけ並べています。決めきれない選択や公平な割り振りで使われてきた手続きとして紹介し、くじの機能は作っていません。",
    links: [],
    sources: [
      {
        label:
          "Alan L. Boegehold「The Athenian Agora XXVIII: The Lawcourts at Athens」（American School of Classical Studies at Athens, 1995）Kleroterion の章",
        url: "https://ascsa.edu.gr/uploads/media/oa_ebooks/oa_agora/Agora_XXVIII.pdf",
      },
      SEP_SOCIAL_CHOICE,
    ],
  },
  {
    no: 11,
    id: "gougi",
    name: "合議",
    sortYear: -450,
    era: "ancient",
    eraLabel: "古代〜現代",
    kind: "community",
    nature: "history",
    labels: ["history"],
    basis:
      "当事者が論点を出し合い、多数決・全会一致・話し合いなどで結論をまとめる手続きです。",
    factOrLore:
      "家族・地域・議会などで実際に使われてきた合意の仕組みです（歴史上の参考）。",
    placement:
      "読み物として並べています。複数の条件を比べる、事前に失敗を想定するといった行動経済の機能は設計済み（未公開）で、ここでは位置づけだけ触れます。",
    links: [],
    sources: [SEP_SOCIAL_CHOICE],
  },
  {
    no: 12,
    id: "shukyo",
    name: "宗教的権威",
    sortYear: -1000,
    era: "ancient",
    eraLabel: "古代〜現代",
    kind: "community",
    nature: "history",
    labels: ["history"],
    basis:
      "聖典や教え、聖職者・寺社の助言や祈りなど、共同体が共有する信仰上のよりどころです。日本では家を建てる前の地鎮祭のような儀礼として、暮らしの節目に残っています。",
    factOrLore:
      "信仰や文化の実践に基づく参考で、測った値ではありません（歴史上の参考）。",
    placement:
      "読み物としてだけ並べています。地鎮祭や厄払いなど、暮らしの節目で気持ちを整える慣わしとして、特定の立場に寄らずに紹介しています。",
    links: [],
    sources: [
      {
        label: "國學院大學「Encyclopedia of Shinto」Jichinsai（地鎮祭）",
        url: "https://d-museum.kokugakuin.ac.jp/eos/detail/?id=8916",
      },
    ],
  },
  {
    no: 13,
    id: "sosen",
    name: "祖先",
    sortYear: -1000,
    era: "ancient",
    eraLabel: "古代〜現代",
    kind: "community",
    nature: "history",
    labels: ["history"],
    basis:
      "家系や先人の記録、言い伝え、墓参りや祭祀を通して、過去の経験や家の慣わしに照らして考える態度です。",
    factOrLore:
      "家族や共同体の歴史に基づく生活の知恵・文化の規範です（歴史上の参考）。",
    placement:
      "読み物として並べています。先例を振り返る見方として紹介し、自分の経験を記録して振り返る現代版（較正ログ）は設計済み（未公開）として触れるだけです。",
    links: [],
    sources: [
      {
        label: "國學院大學「Encyclopedia of Shinto」Senzo saishi（祖先祭祀）",
        url: "https://d-museum.kokugakuin.ac.jp/eos/detail/?id=9019",
      },
    ],
  },
  {
    no: 14,
    id: "nouyomi",
    name: "農の暦と暦本",
    sortYear: -100,
    era: "ancient",
    eraLabel: "古代〜近世",
    kind: "nature",
    nature: "history",
    labels: ["astro", "history"],
    basis:
      "太陽の動き（二十四節気・雑節）や、気候・動植物の季節の観察をまとめた暦書・農書です。",
    factOrLore:
      "太陽の黄経は計算で求めた天文の事実です。季節の目安としての使い方は経験に基づく歴史上の参考です。",
    placement:
      "二十四節気と、事実カレンダーの「黄経の入り」へ案内しています。季節の移り変わりと暮らしをつなぐ読み物として並べています。",
    links: [
      {
        href: "/koyomi-jijitsu?tab=astro&kind=ingress",
        label: "黄経の入り（事実カレンダー）",
      },
    ],
    sources: [NDL_KOYOMI, NAOJ_KOYOMI],
  },
  {
    no: 15,
    id: "toukei",
    name: "確率と統計",
    sortYear: 1654,
    era: "modern",
    eraLabel: "17世紀〜現代",
    kind: "probability",
    nature: "modern",
    labels: ["modern"],
    basis:
      "過去に観測したデータ（測った値）と、頻度・分布・ばらつきを表す数理のモデルです。",
    factOrLore:
      "過去の事実を要約する考え方で、未来を言い当てるものではありません（現代の考え方）。",
    placement:
      "公的統計の測った値を並べる画面と、統計的な検証のページへ案内しています。多角分析（設計済み・未公開）は位置づけだけ触れます。",
    links: [{ href: "/kensho", label: "統計的な検証" }],
    sources: [
      {
        label:
          "Stanford Encyclopedia of Philosophy「Interpretations of Probability」",
        url: "https://plato.stanford.edu/entries/probability-interpret/",
      },
    ],
  },
  {
    no: 16,
    id: "decision-theory",
    name: "意思決定理論",
    sortYear: 1944,
    era: "modern",
    eraLabel: "20世紀〜現代",
    kind: "probability",
    nature: "modern",
    labels: ["modern"],
    basis:
      "選択肢・起こりうる状態・それぞれの価値を書き出し、不確かさのもとでの選び方を整理する理論です。",
    factOrLore:
      "判断の材料を整理する道具で、唯一の正解を自動で決めるものではありません（現代の考え方）。",
    placement:
      "読み物として並べています。基準率や総コストを見る行動経済の機能は設計済み（未公開）で、ここでは位置づけだけ触れます。",
    links: [],
    sources: [
      {
        label: "Stanford Encyclopedia of Philosophy「Decision Theory」",
        url: "https://plato.stanford.edu/entries/decision-theory/",
      },
    ],
  },
  {
    no: 17,
    id: "scenario",
    name: "シナリオ・プランニング",
    sortYear: 1970,
    era: "modern",
    eraLabel: "20世紀後半〜現代",
    kind: "probability",
    nature: "modern",
    labels: ["modern"],
    basis:
      "一つの予測に賭けず、起こりうる複数の将来像（シナリオ）を並べて、備えを点検する手法です。",
    factOrLore:
      "未来を一点に決めつけないための考え方の枠組みです（現代の考え方）。",
    placement:
      "読み物として並べています。事前に失敗を想定するプリモーテムなど、設計済み（未公開）の機能と並ぶ位置づけだけ触れ、新しい道具は作っていません。",
    links: [],
    sources: [
      {
        label:
          "Pierre Wack「Scenarios: Uncharted Waters Ahead」Harvard Business Review (1985)",
        url: "https://hbr.org/1985/09/scenarios-uncharted-waters-ahead",
      },
    ],
  },
  {
    no: 18,
    id: "prediction-market",
    name: "予測市場",
    sortYear: 1988,
    era: "modern",
    eraLabel: "20世紀末〜現代",
    kind: "probability",
    nature: "modern",
    labels: ["modern"],
    basis:
      "多くの参加者の見立てを価格の形で集める仕組みを、情報の集まり方として研究する見方です。",
    factOrLore:
      "集団の見立てを集める研究の対象で、何かを約束するものではありません（現代の考え方）。",
    placement:
      "研究の見方として紹介するだけです。このサイトで予測市場を運営したり、取引や参加を勧めたりはしません。",
    links: [],
    sources: [
      {
        label: "University of Iowa「Iowa Electronic Markets」",
        url: "https://iemweb.biz.uiowa.edu/",
      },
    ],
  },
  {
    no: 19,
    id: "expected-value",
    name: "期待値",
    sortYear: 1657,
    era: "modern",
    eraLabel: "17世紀〜現代",
    kind: "probability",
    nature: "modern",
    labels: ["modern"],
    basis:
      "起こりうる結果の大きさに、それぞれの起こりやすさを掛けて足し合わせる数理の指標です。",
    factOrLore:
      "長い目で見た平均の物差しです。一度きりの大きな決断では、下振れの幅も別に見る必要があります（現代の考え方）。",
    placement:
      "読み物として並べています。一度きりの引越しや住まいの決断では、平均だけでなく総コストや最悪の場合もあわせて見る考え方（行動経済の機能。設計済み・未公開）に短く触れます。",
    links: [],
    sources: [
      {
        label:
          "Stanford Encyclopedia of Philosophy「Normative Theories of Rational Choice: Expected Utility」",
        url: "https://plato.stanford.edu/entries/rationality-normative-utility/",
      },
    ],
  },
];

export type RekishiOrder = "era" | "kind";
export type RekishiFilter = "all" | RekishiNature;

export function parseRekishiOrder(value: unknown): RekishiOrder {
  return value === "kind" ? "kind" : "era";
}

export function parseRekishiFilter(value: unknown): RekishiFilter {
  return value === "fortune" || value === "history" || value === "modern"
    ? value
    : "all";
}

/** 並び替えとフィルタ。見出しごとのまとまり（時代または種類）で返す。 */
export function groupRekishiItems(
  order: RekishiOrder,
  filter: RekishiFilter,
): { key: string; label: string; items: RekishiItem[] }[] {
  const items = REKISHI_ITEMS.filter(
    (item) => filter === "all" || item.nature === filter,
  );
  if (order === "kind") {
    return (Object.keys(REKISHI_KIND_LABEL) as RekishiKind[])
      .map((kind) => ({
        key: kind,
        label: REKISHI_KIND_LABEL[kind],
        items: items.filter((i) => i.kind === kind).sort((a, b) => a.no - b.no),
      }))
      .filter((g) => g.items.length > 0);
  }
  return (Object.keys(REKISHI_ERA_LABEL) as RekishiEra[])
    .map((era) => ({
      key: era,
      label: REKISHI_ERA_LABEL[era],
      items: items
        .filter((i) => i.era === era)
        .sort((a, b) => a.sortYear - b.sortYear || a.no - b.no),
    }))
    .filter((g) => g.items.length > 0);
}
