/**
 * 社会・住宅の公表カレンダー（「いつ」画面の別パネルB・/koyomi-jijitsu の公表日程タブ）。
 *
 * 設計書 docs/antigravity/2026-12-04-timing-fact-calendars-and-decision-history.md 3.3 の
 * B-1（公表・日程）と B-4（災害の一次情報への案内）だけを持つ。B-2・B-3（測った値の
 * 月次記録）は第2段で、ここには無い。
 *
 * 2026-12-04 の本人決定:
 * - 日本銀行の金融政策決定会合とフラット35の金利は、公式ページへのリンクと短い引用だけ。
 *   日程表・金利表は写さない（自動取得もしない）。
 * - 選挙日程は、総務省ページの二次利用条件が分かるまでリンクだけ。
 * 外部への通信は無い。日付はすべて公表の規則から決まるものか、年次の公表月だけ。
 */

export type SocialDatedRow = {
  id: string;
  /** YYYY-MM-DD（目安日）または YYYY-MM（公表月だけが決まっているもの）。 */
  date: string;
  title: string;
  detail: string;
  /** 規則から計算した目安日であることの短い札。全文は CPI_RULE_NOTE を一覧の下に1回だけ出す。公表月だけの行は null。 */
  caveat: string | null;
  source: { label: string; url: string };
};

export type SocialLinkRow = {
  id: string;
  title: string;
  note: string;
  /** 公式ページからの短い引用（出所つき）。無ければ null。 */
  quote: string | null;
  links: { label: string; url: string }[];
};

const CPI_SOURCE = {
  label: "総務省統計局「消費者物価指数 よくある質問 C-1」",
  url: "https://www.stat.go.jp/data/cpi/4-1.htm",
};
const CPI_LATEST = {
  label: "総務省統計局「消費者物価指数（CPI）全国 最新の結果」",
  url: "https://www.stat.go.jp/data/cpi/sokuhou/tsuki/index-z.html",
};
const CHIKA_SOURCE = {
  label: "国土交通省「地価公示」",
  url: "https://www.mlit.go.jp/totikensangyo/totikensangyo_fr4_000043.html",
};
const REINFOLIB = {
  label: "国土交通省「不動産情報ライブラリ」",
  url: "https://www.reinfolib.mlit.go.jp/",
};

export const CPI_RULE_NOTE =
  "消費者物価指数の日付は、統計局の「原則として毎月19日を含む週の金曜日の午前8時30分」から計算した目安日です。祝日などで変わることがあるため、実際の日付は統計局の公表で確かめてください。";

export const SOCIAL_PANEL_INTRO =
  "暮らしや住まいの予定を立てるときに、世の中で公表される日程を並べています。これからの動きを予想するものではありません。";

const ymKey = (year: number, month: number) =>
  `${year}-${String(month).padStart(2, "0")}`;

function shiftMonth(year: number, month: number, delta: number) {
  const index = year * 12 + (month - 1) + delta;
  return { year: Math.floor(index / 12), month: (index % 12) + 1 };
}

/** その年月日の曜日（0=日）。暦日だけを扱うので UTC で数える（実行環境の時差に依らない）。 */
function weekdayOf(year: number, month: number, day: number): number {
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
}

const WEEKDAY_JP = ["日", "月", "火", "水", "木", "金", "土"];

/**
 * 全国CPI（前月分）の公表の原則「毎月19日を含む週の金曜日」から目安日を出す。
 * 週は日曜はじまりで数える（19日が日曜の月は 24日〜25日の金曜になる。
 * 例：2025年10月は24日（金）に9月分が公表された）。祝日などの例外は反映しない。
 */
export function cpiRuleDate(year: number, month: number): string {
  const wd = weekdayOf(year, month, 19);
  const day = 19 + (5 - wd);
  return `${ymKey(year, month)}-${String(day).padStart(2, "0")}`;
}

function cpiRow(year: number, month: number): SocialDatedRow {
  const date = cpiRuleDate(year, month);
  const day = Number(date.slice(8, 10));
  const prev = shiftMonth(year, month, -1);
  return {
    id: `cpi-${ymKey(year, month)}`,
    date,
    title: `消費者物価指数（全国・${prev.year}年${prev.month}月分）の公表`,
    detail: `${month}月${day}日（${WEEKDAY_JP[weekdayOf(year, month, day)]}）8:30 ごろ`,
    caveat: "原則から計算した目安日",
    source: CPI_SOURCE,
  };
}

function landPriceRows(year: number, month: number): SocialDatedRow[] {
  if (month === 3) {
    return [
      {
        id: `chika-koji-${year}`,
        date: ymKey(year, 3),
        title: `地価公示（${year}年1月1日時点の価格）`,
        detail:
          "毎年3月に公示されます。具体的な日はその年の国土交通省の発表によります。",
        caveat: null,
        source: CHIKA_SOURCE,
      },
    ];
  }
  if (month === 9) {
    return [
      {
        id: `chika-chosa-${year}`,
        date: ymKey(year, 9),
        title: `都道府県地価調査（${year}年7月1日時点の価格）`,
        detail: "例年9月に公表されます。具体的な日はその年の発表によります。",
        caveat: null,
        source: REINFOLIB,
      },
    ];
  }
  return [];
}

/**
 * 選んだ月の前後 `span` か月（既定は設計どおり前後2か月）に入る、日付のある公表予定。
 */
export function socialDatedRowsAround(
  year: number,
  month: number,
  span = 2,
): SocialDatedRow[] {
  const rows: SocialDatedRow[] = [];
  for (let d = -span; d <= span; d++) {
    const m = shiftMonth(year, month, d);
    rows.push(cpiRow(m.year, m.month), ...landPriceRows(m.year, m.month));
  }
  return rows.sort((a, b) => a.date.localeCompare(b.date));
}

/** 1年ぶん（/koyomi-jijitsu の公表日程タブ）。 */
export function socialDatedRowsForYear(year: number): SocialDatedRow[] {
  const rows: SocialDatedRow[] = [];
  for (let m = 1; m <= 12; m++) {
    rows.push(cpiRow(year, m), ...landPriceRows(year, m));
  }
  return rows.sort((a, b) => a.date.localeCompare(b.date));
}

/** 日付を写さず、公式ページへ案内するだけの行（本人決定 2026-12-04）。 */
export const SOCIAL_LINK_ROWS: readonly SocialLinkRow[] = [
  {
    id: "boj-mpm",
    title: "日本銀行 金融政策決定会合の日程",
    note: "金融政策の方針が公表される定例会合の日程です。最新の日程は日本銀行の公式ページで確認できます。",
    quote: null,
    links: [
      {
        label: "日本銀行「金融政策決定会合の運営」（開催日程の一覧）",
        url: "https://www.boj.or.jp/mopo/mpmsche_minu/index.htm",
      },
    ],
  },
  {
    id: "flat35",
    title: "フラット35の金利の更新",
    note: "金利の値はここには載せていません。最新の値は住宅金融支援機構の公式ページで確認してください。特定のローン契約を勧めるものではありません。",
    quote:
      "「毎月の借入金利は毎月第１営業日の正午ごろに更新しております。」（出所：住宅金融支援機構 フラット35 金利情報ページ、2026年12月4日確認）",
    links: [
      {
        label: "住宅金融支援機構「フラット35 金利情報」",
        url: "https://www.simulation.jhf.go.jp/flat35/kinri/index.php/rates/top",
      },
    ],
  },
  {
    id: "senkyo",
    title: "国政・地方選挙の日程",
    note: "転入届の時期によっては投票の手続きや選挙人名簿の扱いが関わるため、日程確認の参考として、公式発表への案内を置いています。",
    quote: null,
    links: [
      {
        label: "総務省「選挙・政治資金」",
        url: "https://www.soumu.go.jp/senkyo/",
      },
    ],
  },
  {
    id: "cpi-latest",
    title: "消費者物価指数の最新の結果",
    note: "公表された値は統計局のページで確認できます（値の月次の記録は、この画面ではまだ扱っていません）。",
    quote: null,
    links: [CPI_LATEST],
  },
];

export const DISASTER_PANEL_INTRO =
  "土地の揺れやすさや気象の備えは、地図のハザード重ねとあわせて、公的機関の一次情報からも確かめられます。";

/** B-4：災害の一次情報への案内。データの取得や再掲はしない。 */
export const DISASTER_LINKS: readonly {
  label: string;
  url: string;
  note: string;
}[] = [
  {
    label: "J-SHIS 地震ハザードステーション（防災科学技術研究所）",
    url: "https://www.j-shis.bosai.go.jp/",
    note: "地点ごとの地震の揺れやすさを公式の地図で見られます。",
  },
  {
    label: "気象庁 防災情報",
    url: "https://www.jma.go.jp/bosai/",
    note: "警報・注意報や気象の情報は気象庁の発表で確かめてください。",
  },
  {
    label: "内閣府 防災情報のページ",
    url: "https://www.bousai.go.jp/",
    note: "国の防災の取り組みと、備えの案内がまとまっています。",
  },
];

export const DISASTER_INTERNAL_LINK = {
  href: "/relocation/arbitrage",
  label: "引越し先を地図で探す（ハザードの重ね表示つき）",
};
