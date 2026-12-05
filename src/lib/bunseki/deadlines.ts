import { weekdayOf } from "./anomalyRules";
import type { SourceInfo } from "./decisionSources";
import { daysUntil } from "./decisionStats";

export const DEADLINES_CHECKED_AT = "2026-12-05";

export interface DeadlineSourceLink {
  readonly label: string;
  readonly url: string;
}

export interface VerifiedDeadline {
  readonly id: string;
  readonly title: string;
  readonly startDate: string /* YYYY-MM-DD */;
  readonly endDate: string /* YYYY-MM-DD */;
  readonly summary: string;
  readonly checkedAt: string;
  readonly sources: readonly DeadlineSourceLink[];
  readonly sourceInfo: SourceInfo;
}

export interface NotShownDeadline {
  readonly id: string;
  readonly name: string;
  readonly officialFact: string;
  readonly reasonNotShown: string;
  readonly checkedAt: string;
  readonly sources: readonly DeadlineSourceLink[];
}

export interface DeadlineStatusLine {
  readonly id: string;
  readonly title: string;
  readonly status: "upcoming" | "open" | "closed";
  readonly startDate: string;
  readonly endDate: string;
  readonly daysToStart: number;
  readonly daysToEnd: number;
  readonly checkedAt: string;
  readonly text: string;
  readonly sources: readonly SourceInfo[];
}

const WEEKDAY_JP = ["日", "月", "火", "水", "木", "金", "土"] as const;

function formatFullDateWithWeekday(iso: string): string {
  const y = Number(iso.slice(0, 4));
  const m = Number(iso.slice(5, 7));
  const d = Number(iso.slice(8, 10));
  const wd = WEEKDAY_JP[weekdayOf(iso)] ?? "";
  return `${y}/${m}/${d}（${wd}）`;
}

function formatMonthDayWithWeekday(iso: string): string {
  const m = Number(iso.slice(5, 7));
  const d = Number(iso.slice(8, 10));
  const wd = WEEKDAY_JP[weekdayOf(iso)] ?? "";
  return `${m}/${d}（${wd}）`;
}

export const VERIFIED_DEADLINES: readonly VerifiedDeadline[] = [
  {
    id: "income-tax-r08",
    title: "確定申告（令和8年分）",
    startDate: "2027-02-16",
    endDate: "2027-03-15",
    summary:
      "受付 2027-02-16（火）〜2027-03-15（月）。所得税の申告・納付期限は 2027-03-15（月）。",
    checkedAt: DEADLINES_CHECKED_AT,
    sources: [
      {
        label: "国税庁 確定申告特集",
        url: "https://www.nta.go.jp/taxes/shiraberu/shinkoku/tokushu/index.htm",
      },
      {
        label: "国税庁 令和8年分 確定申告会場のご案内",
        url: "https://www.nta.go.jp/information/other/data/r08/kakushin_kaijo/index.htm",
      },
      {
        label: "国税庁 暮らしの税情報（確定申告）",
        url: "https://www.nta.go.jp/publication/pamph/koho/kurashi/html/06_1.htm",
      },
    ],
    sourceInfo: {
      name: "国税庁（令和8年分 確定申告）",
      url: "https://www.nta.go.jp/taxes/shiraberu/shinkoku/tokushu/index.htm",
      termsUrl:
        "https://www.nta.go.jp/taxes/shiraberu/shinkoku/tokushu/index.htm",
      termsLabel: `国税庁 公式ページ（確認日：${DEADLINES_CHECKED_AT}）`,
      note: "国税庁公式ページで確認した令和8年分の確定申告受付期間・納付期限。",
    },
  },
];

export const NOT_SHOWN_DEADLINES: readonly NotShownDeadline[] = [
  {
    id: "furusato-tax",
    name: "ふるさと納税（寄附の年内期限・ワンストップ特例の申請期限）",
    officialFact:
      "総務省ポータルに手続きの流れは掲載されているが、公式ページ上で統一の締切日付の記載を確認できなかった（自治体・民間サイトでは「寄附の翌年1月10日必着」と案内されているが公式での確認は未了）。",
    reasonNotShown:
      "総務省・国税庁の公式ページ上で日付の記載を確認できていないため、日付は出していません。",
    checkedAt: DEADLINES_CHECKED_AT,
    sources: [
      {
        label: "総務省 ふるさと納税ポータル（手続きの流れ）",
        url: "https://www.soumu.go.jp/main_sosiki/jichi_zeisei/czaisei/czaisei_seido/furusato/mechanism/procedure.html",
      },
    ],
  },
  {
    id: "nisa-annual-limit",
    name: "NISA 年間投資枠",
    officialFact:
      "金融庁の案内は「年間投資枠 つみたて120万円＋成長240万円（年間360万円）」。",
    reasonNotShown:
      "年内の約定・受渡の締め日は金融機関ごとに異なり、公式の統一日付が確認できないため日付は出していません。",
    checkedAt: DEADLINES_CHECKED_AT,
    sources: [
      {
        label: "金融庁 NISAを知る",
        url: "https://www.fsa.go.jp/policy/nisa2/about/nisa2024/index.html",
      },
    ],
  },
  {
    id: "ideco-contribution",
    name: "iDeCo（掛金額の変更・拠出限度額）",
    officialFact:
      "拠出限度額の引き上げは 2026年12月分（2027年1月引落し分）から。掛金額の変更は原則1年に1回。",
    reasonNotShown:
      "受付の締め日は運営管理機関ごとに異なるため、日付は出していません。",
    checkedAt: DEADLINES_CHECKED_AT,
    sources: [
      {
        label: "厚生労働省 iDeCo制度改正の案内（PDF）",
        url: "https://www.mhlw.go.jp/content/12500000/001726959.pdf",
      },
    ],
  },
];

/**
 * 確定申告（令和8年分）の受付開始まで／受付中／終了の1行テキストを返す。
 */
export function nextDeadlineLine(todayJst: string): DeadlineStatusLine {
  const item = VERIFIED_DEADLINES[0];
  const daysToStart = daysUntil(todayJst, item.startDate);
  const daysToEnd = daysUntil(todayJst, item.endDate);

  const startFull = formatFullDateWithWeekday(item.startDate);
  const endShort = formatMonthDayWithWeekday(item.endDate);
  const endFull = formatFullDateWithWeekday(item.endDate);

  let status: "upcoming" | "open" | "closed";
  let text: string;

  if (daysToStart > 0) {
    status = "upcoming";
    text = `${item.title}：${startFull}受付開始まであと${daysToStart}日、期限は${endShort}`;
  } else if (daysToEnd >= 0) {
    status = "open";
    text =
      daysToEnd === 0
        ? `${item.title}：受付中（本日${endFull}が期限）`
        : `${item.title}：受付中（期限${endShort}まであと${daysToEnd}日）`;
  } else {
    status = "closed";
    text = `${item.title}：受付終了（期限は${endFull}でした）`;
  }

  return {
    id: item.id,
    title: item.title,
    status,
    startDate: item.startDate,
    endDate: item.endDate,
    daysToStart,
    daysToEnd,
    checkedAt: item.checkedAt,
    text,
    sources: [item.sourceInfo],
  };
}
