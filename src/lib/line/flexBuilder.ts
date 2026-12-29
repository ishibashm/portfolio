import { SITE_URL } from "@/lib/siteUrl";
import { STAR_NAMES } from "@/lib/kigakuContent";
import { CITY_ORIGINS } from "@/lib/todayWeather/origin";
import {
  buildCurrentDirections,
  buildTodayDayBoards,
  buildTodayDirections,
  nextLuckyHour,
} from "@/lib/todayDirections";
import type { ResolvedOrigin } from "./parsers";

/**
 * 紺と金＋生成りのブランド配色（docs/official-line/assets/rich-menu-2500x843.svg と統一）。
 * 緑と赤は吉・避けたい方位の判定バッジにのみ使う。
 */
export const LINE_BRAND_COLORS = {
  navy: "#172b54",
  navyDeep: "#1e3a6e",
  gold: "#c9a54a",
  goldText: "#6f4e10",
  goldBorder: "#8a6216",
  cream: "#faf7f2",
  creamSub: "#f3ede2",
  ink: "#1e293b",
  muted: "#475569",
  white: "#ffffff",
  luckyBg: "#dcfce7",
  luckyText: "#166534",
  unluckyBg: "#fee2e2",
  unluckyText: "#991b1b",
} as const;

export type LineQuickReplyAction =
  | { type: "message"; label: string; text: string }
  | {
      type: "postback";
      label: string;
      data: string;
      displayText?: string;
      inputOption?: "openKeyboard";
      fillInText?: string;
    };

export interface LineQuickReply {
  items: Array<{ type: "action"; action: LineQuickReplyAction }>;
}

export interface LineFlexBox {
  type: "box";
  layout: "vertical" | "horizontal" | "baseline";
  contents: LineFlexComponent[];
  spacing?: string;
  margin?: string;
  paddingAll?: string;
  paddingTop?: string;
  paddingBottom?: string;
  paddingStart?: string;
  paddingEnd?: string;
  backgroundColor?: string;
  cornerRadius?: string;
  borderColor?: string;
  borderWidth?: string;
  justifyContent?: string;
  alignItems?: string;
  height?: string;
  flex?: number;
}

export interface LineFlexText {
  type: "text";
  text: string;
  size?: string;
  weight?: "regular" | "bold";
  color?: string;
  wrap?: boolean;
  margin?: string;
  align?: "start" | "center" | "end";
  flex?: number;
}

export interface LineFlexSeparator {
  type: "separator";
  margin?: string;
  color?: string;
}

export interface LineFlexButton {
  type: "button";
  style?: "primary" | "secondary" | "link";
  color?: string;
  height?: "sm" | "md";
  margin?: string;
  action:
    | { type: "uri"; label: string; uri: string }
    | { type: "postback"; label: string; data: string; displayText?: string }
    | { type: "message"; label: string; text: string };
}

export type LineFlexComponent =
  | LineFlexBox
  | LineFlexText
  | LineFlexSeparator
  | LineFlexButton;

export interface LineFlexBubble {
  type: "bubble";
  size?: "nano" | "micro" | "deca" | "hecto" | "kilo" | "mega" | "giga";
  header?: LineFlexBox;
  body?: LineFlexBox;
  footer?: LineFlexBox;
  styles?: {
    header?: { backgroundColor?: string };
    body?: { backgroundColor?: string };
    footer?: {
      backgroundColor?: string;
      separator?: boolean;
      separatorColor?: string;
    };
  };
}

export interface LineFlexMessage {
  type: "flex";
  altText: string;
  contents: LineFlexBubble;
  quickReply?: LineQuickReply;
}

export interface LineTextMessage {
  type: "text";
  text: string;
  quickReply?: LineQuickReply;
}

export type LineOutboundMessage = LineFlexMessage | LineTextMessage;

const WEEKDAYS_JA = ["日", "月", "火", "水", "木", "金", "土"] as const;

export function formatJstMonthDayWeekday(ymd: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd);
  if (!m) return ymd;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const dow = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  return `${month}月${day}日（${WEEKDAYS_JA[dow]}）`;
}

export function buildTodayPageUrl(star: number, pref: number): string {
  const safeStar = Math.min(Math.max(Math.trunc(star), 1), 9);
  const safePref = Math.min(Math.max(Math.trunc(pref), 1), 47);
  return `${SITE_URL}/houi/today?star=${safeStar}&pref=${safePref}`;
}

function joinList(items: readonly string[]): string {
  return items.length > 0 ? items.join("・") : "なし";
}

function clampAltText(text: string): string {
  return text.length <= 400 ? text : `${text.slice(0, 397)}…`;
}

function jstStartHour(iso: string): { day: string; hour: number } {
  const d = new Date(Date.parse(iso) + 9 * 3_600_000);
  return { day: d.toISOString().slice(0, 10), hour: d.getUTCHours() };
}

function selectDaytimeLuckySlots(
  hours: ReadonlyArray<{
    start: string;
    branch: string;
    time: string;
    lucky: string[];
  }>,
  todayYmd: string,
  maxSlots = 3,
): Array<{ branch: string; time: string; lucky: string[] }> {
  const seen = new Set<string>();
  const picked: Array<{ branch: string; time: string; lucky: string[] }> = [];
  for (const h of hours) {
    if (seen.has(h.start)) continue;
    seen.add(h.start);
    if (h.lucky.length === 0) continue;
    const { day, hour } = jstStartHour(h.start);
    if (day !== todayYmd || hour < 7 || hour >= 21) continue;
    picked.push({ branch: h.branch, time: h.time, lucky: h.lucky });
    if (picked.length >= maxSlots) break;
  }
  return picked;
}

function buildHeaderBox(
  subtitle: string,
  title: string,
  meta: string,
): LineFlexBox {
  return {
    type: "box",
    layout: "vertical",
    backgroundColor: LINE_BRAND_COLORS.navy,
    paddingAll: "16px",
    spacing: "xs",
    contents: [
      {
        type: "text",
        text: subtitle,
        size: "xs",
        weight: "bold",
        color: LINE_BRAND_COLORS.gold,
        wrap: true,
      },
      {
        type: "text",
        text: title,
        size: "lg",
        weight: "bold",
        color: LINE_BRAND_COLORS.white,
        wrap: true,
      },
      {
        type: "text",
        text: meta,
        size: "xs",
        color: LINE_BRAND_COLORS.cream,
        wrap: true,
      },
    ],
  };
}

function buildGoldAccentStrip(): LineFlexBox {
  return {
    type: "box",
    layout: "vertical",
    backgroundColor: LINE_BRAND_COLORS.gold,
    height: "4px",
    contents: [],
  };
}

function buildVerdictRow(
  badgeText: string,
  badgeBg: string,
  badgeColor: string,
  valueText: string,
): LineFlexBox {
  return {
    type: "box",
    layout: "vertical",
    spacing: "xs",
    contents: [
      {
        type: "box",
        layout: "horizontal",
        contents: [
          {
            type: "box",
            layout: "vertical",
            backgroundColor: badgeBg,
            cornerRadius: "4px",
            paddingTop: "3px",
            paddingBottom: "3px",
            paddingStart: "8px",
            paddingEnd: "8px",
            flex: 0,
            contents: [
              {
                type: "text",
                text: badgeText,
                size: "xs",
                weight: "bold",
                color: badgeColor,
              },
            ],
          },
        ],
      },
      {
        type: "text",
        text: valueText,
        size: "md",
        weight: "bold",
        color: LINE_BRAND_COLORS.navy,
        wrap: true,
      },
    ],
  };
}

export function buildStandardQuickReply(): LineQuickReply {
  return {
    items: [
      {
        type: "action",
        action: { type: "message", label: "今日の方位", text: "今日の方位" },
      },
      {
        type: "action",
        action: { type: "message", label: "今の時間", text: "今の時間" },
      },
      {
        type: "action",
        action: { type: "message", label: "明日の方位", text: "明日の方位" },
      },
      {
        type: "action",
        action: { type: "message", label: "設定変更", text: "設定変更" },
      },
      {
        type: "action",
        action: { type: "message", label: "配信停止", text: "配信停止" },
      },
    ],
  };
}

export interface DailyHouiCardInput {
  honmeiStar: number;
  origin: Pick<ResolvedOrigin, "originLabel" | "originPref" | "originLon">;
  now?: Date;
}

/**
 * 毎朝 06:37 JST 自動配信用の紺と金 Flex Message カード（1 通）。
 */
export function buildDailyMorningFlexMessage(
  input: DailyHouiCardInput,
): LineFlexMessage {
  const now = input.now ?? new Date();
  const data = buildTodayDirections(now, input.origin.originLon);
  const starData =
    data.stars.find((s) => s.star === input.honmeiStar) ?? data.stars[0];
  const starName = STAR_NAMES[input.honmeiStar] ?? starData.name;
  const dateLabel = formatJstMonthDayWeekday(data.date);
  const luckyText = joinList(starData.today.lucky);
  const unluckyText = joinList(starData.today.unlucky);
  const daytimeSlots = selectDaytimeLuckySlots(
    [...starData.hours, ...starData.lateHours],
    data.date,
    3,
  );
  const todayUrl = buildTodayPageUrl(input.honmeiStar, input.origin.originPref);

  const slotComponents: LineFlexComponent[] =
    daytimeSlots.length > 0
      ? daytimeSlots.map((slot) => ({
          type: "box" as const,
          layout: "vertical" as const,
          backgroundColor: LINE_BRAND_COLORS.creamSub,
          cornerRadius: "6px",
          paddingAll: "8px",
          spacing: "xs",
          contents: [
            {
              type: "text" as const,
              text: `${slot.time}（${slot.branch}）`,
              size: "xs",
              weight: "bold" as const,
              color: LINE_BRAND_COLORS.goldText,
              wrap: true,
            },
            {
              type: "text" as const,
              text: `吉の目安：${joinList(slot.lucky)}`,
              size: "sm",
              color: LINE_BRAND_COLORS.navy,
              wrap: true,
            },
          ],
        }))
      : [
          {
            type: "text",
            text: "07:00〜21:00開始で吉方位がそろう時間帯はありません。",
            size: "xs",
            color: LINE_BRAND_COLORS.muted,
            wrap: true,
          },
        ];

  const altText = clampAltText(
    `おはようございます、しるべです。${dateLabel}の方位の目安（${starName}・${input.origin.originLabel}基準） 吉方位：${luckyText}／避けたい方位：${unluckyText}`,
  );

  return {
    type: "flex",
    altText,
    contents: {
      type: "bubble",
      size: "mega",
      header: buildHeaderBox(
        "案内役 しるべ｜毎朝の方位の目安",
        `${dateLabel}の吉方位`,
        `${starName}・${input.origin.originLabel}基準`,
      ),
      body: {
        type: "box",
        layout: "vertical",
        backgroundColor: LINE_BRAND_COLORS.cream,
        paddingAll: "0px",
        contents: [
          buildGoldAccentStrip(),
          {
            type: "box",
            layout: "vertical",
            paddingAll: "16px",
            spacing: "md",
            contents: [
              {
                type: "text",
                text: "おはようございます、案内役のしるべです。今日のお出かけの目安をお届けします。",
                size: "xs",
                color: LINE_BRAND_COLORS.muted,
                wrap: true,
              },
              buildVerdictRow(
                "今日の吉方位",
                LINE_BRAND_COLORS.luckyBg,
                LINE_BRAND_COLORS.luckyText,
                luckyText,
              ),
              {
                type: "separator",
                color: LINE_BRAND_COLORS.gold,
              },
              {
                type: "box",
                layout: "vertical",
                spacing: "xs",
                contents: [
                  {
                    type: "text",
                    text: "良さそうな時間帯（07:00〜21:00開始）",
                    size: "xs",
                    weight: "bold",
                    color: LINE_BRAND_COLORS.goldText,
                    wrap: true,
                  },
                  ...slotComponents,
                ],
              },
              {
                type: "separator",
                color: LINE_BRAND_COLORS.gold,
              },
              buildVerdictRow(
                "避けたい方位",
                LINE_BRAND_COLORS.unluckyBg,
                LINE_BRAND_COLORS.unluckyText,
                unluckyText,
              ),
            ],
          },
        ],
      },
      footer: {
        type: "box",
        layout: "vertical",
        backgroundColor: LINE_BRAND_COLORS.cream,
        paddingAll: "14px",
        spacing: "sm",
        contents: [
          {
            type: "button",
            style: "primary",
            color: LINE_BRAND_COLORS.navy,
            height: "sm",
            action: {
              type: "uri",
              label: "時間別の詳しい表を見る",
              uri: todayUrl,
            },
          },
          {
            type: "text",
            text: "方位の判定は占い上の目安です。天気やご予定と合わせて参考になさってください。",
            size: "xxs",
            color: LINE_BRAND_COLORS.muted,
            wrap: true,
          },
        ],
      },
    },
  };
}

/**
 * 「今日の方位」Reply 用 Flex カード（無料無制限）。
 */
export function buildTodayReplyFlexMessage(
  input: DailyHouiCardInput,
): LineFlexMessage {
  const now = input.now ?? new Date();
  const data = buildTodayDirections(now, input.origin.originLon);
  const starData =
    data.stars.find((s) => s.star === input.honmeiStar) ?? data.stars[0];
  const starName = STAR_NAMES[input.honmeiStar] ?? starData.name;
  const dateLabel = formatJstMonthDayWeekday(data.date);
  const luckyText = joinList(starData.today.lucky);
  const unluckyText = joinList(starData.today.unlucky);
  const nextSlot = nextLuckyHour(data, input.honmeiStar, now);
  const daytimeSlots = selectDaytimeLuckySlots(
    [...starData.hours, ...starData.lateHours],
    data.date,
    3,
  );
  const todayUrl = buildTodayPageUrl(input.honmeiStar, input.origin.originPref);

  const nextLine = nextSlot
    ? `次の吉の目安：${nextSlot.time}（${nextSlot.branch}）→ ${joinList(nextSlot.lucky)}`
    : "これから始まる吉の時間帯は今日はありません。";

  const slotRows: LineFlexComponent[] = daytimeSlots.map((slot) => ({
    type: "text",
    text: `・${slot.time}（${slot.branch}）：${joinList(slot.lucky)}`,
    size: "xs",
    color: LINE_BRAND_COLORS.navy,
    wrap: true,
  }));

  return {
    type: "flex",
    altText: clampAltText(
      `しるべのご案内｜${dateLabel}の吉方位（${starName}・${input.origin.originLabel}） 吉：${luckyText}／避けたい：${unluckyText}`,
    ),
    quickReply: buildStandardQuickReply(),
    contents: {
      type: "bubble",
      size: "mega",
      header: buildHeaderBox(
        "案内役 しるべ｜今日の方位",
        `${dateLabel}の吉方位`,
        `${starName}・${input.origin.originLabel}基準`,
      ),
      body: {
        type: "box",
        layout: "vertical",
        backgroundColor: LINE_BRAND_COLORS.cream,
        paddingAll: "0px",
        contents: [
          buildGoldAccentStrip(),
          {
            type: "box",
            layout: "vertical",
            paddingAll: "16px",
            spacing: "md",
            contents: [
              buildVerdictRow(
                "今日の吉方位",
                LINE_BRAND_COLORS.luckyBg,
                LINE_BRAND_COLORS.luckyText,
                luckyText,
              ),
              {
                type: "box",
                layout: "vertical",
                backgroundColor: LINE_BRAND_COLORS.creamSub,
                cornerRadius: "6px",
                paddingAll: "10px",
                spacing: "xs",
                contents: [
                  {
                    type: "text",
                    text: nextLine,
                    size: "xs",
                    weight: "bold",
                    color: LINE_BRAND_COLORS.goldText,
                    wrap: true,
                  },
                  ...slotRows,
                ],
              },
              buildVerdictRow(
                "避けたい方位",
                LINE_BRAND_COLORS.unluckyBg,
                LINE_BRAND_COLORS.unluckyText,
                unluckyText,
              ),
            ],
          },
        ],
      },
      footer: {
        type: "box",
        layout: "vertical",
        backgroundColor: LINE_BRAND_COLORS.cream,
        paddingAll: "14px",
        spacing: "sm",
        contents: [
          {
            type: "button",
            style: "primary",
            color: LINE_BRAND_COLORS.navy,
            height: "sm",
            action: {
              type: "uri",
              label: "時間別の詳しい表を見る",
              uri: todayUrl,
            },
          },
          {
            type: "text",
            text: "方位は占い上の目安です。ご予定や体調と合わせてお使いください。",
            size: "xxs",
            color: LINE_BRAND_COLORS.muted,
            wrap: true,
          },
        ],
      },
    },
  };
}

/**
 * 「今の時間」Reply 用 Flex カード（無料無制限）。
 */
export function buildCurrentHourReplyFlexMessage(
  input: DailyHouiCardInput,
): LineFlexMessage {
  const now = input.now ?? new Date();
  const current = buildCurrentDirections(
    now,
    undefined,
    input.origin.originLon,
  );
  const starEntry =
    current.stars.find((s) => s.star === input.honmeiStar) ?? current.stars[0];
  const starName = STAR_NAMES[input.honmeiStar] ?? starEntry.name;
  const timeFormatter = new Intl.DateTimeFormat("ja-JP", {
    timeZone: "Asia/Tokyo",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  const span = `${timeFormatter.format(new Date(current.start))}〜${timeFormatter.format(new Date(current.end))}`;
  const luckyText = joinList(starEntry.lucky);
  const unluckyText = joinList(starEntry.unlucky);
  const todayUrl = buildTodayPageUrl(input.honmeiStar, input.origin.originPref);

  return {
    type: "flex",
    altText: clampAltText(
      `しるべのご案内｜今の時間（${current.branch} ${span}）の吉方位（${starName}） 吉：${luckyText}／避けたい：${unluckyText}`,
    ),
    quickReply: buildStandardQuickReply(),
    contents: {
      type: "bubble",
      size: "mega",
      header: buildHeaderBox(
        "案内役 しるべ｜今の時間の方位",
        `${current.branch}（${span}）`,
        `${starName}・${input.origin.originLabel}基準（時盤中宮：${current.center}）`,
      ),
      body: {
        type: "box",
        layout: "vertical",
        backgroundColor: LINE_BRAND_COLORS.cream,
        paddingAll: "0px",
        contents: [
          buildGoldAccentStrip(),
          {
            type: "box",
            layout: "vertical",
            paddingAll: "16px",
            spacing: "md",
            contents: [
              buildVerdictRow(
                "この時間の吉方位",
                LINE_BRAND_COLORS.luckyBg,
                LINE_BRAND_COLORS.luckyText,
                luckyText,
              ),
              {
                type: "separator",
                color: LINE_BRAND_COLORS.gold,
              },
              buildVerdictRow(
                "この時間に避けたい方位",
                LINE_BRAND_COLORS.unluckyBg,
                LINE_BRAND_COLORS.unluckyText,
                unluckyText,
              ),
            ],
          },
        ],
      },
      footer: {
        type: "box",
        layout: "vertical",
        backgroundColor: LINE_BRAND_COLORS.cream,
        paddingAll: "14px",
        spacing: "sm",
        contents: [
          {
            type: "button",
            style: "primary",
            color: LINE_BRAND_COLORS.navy,
            height: "sm",
            action: {
              type: "uri",
              label: "今日の全時間帯を見る",
              uri: todayUrl,
            },
          },
          {
            type: "text",
            text: "日盤の凶は時盤の吉より優先して表示しています。占い上の目安としてご活用ください。",
            size: "xxs",
            color: LINE_BRAND_COLORS.muted,
            wrap: true,
          },
        ],
      },
    },
  };
}

/**
 * 「明日の方位」Reply 用 Flex カード（無料無制限）。
 */
export function buildTomorrowReplyFlexMessage(
  input: DailyHouiCardInput,
): LineFlexMessage {
  const now = input.now ?? new Date();
  const boards = buildTodayDayBoards(now);
  const starEntry =
    boards.stars.find((s) => s.star === input.honmeiStar) ?? boards.stars[0];
  const starName = STAR_NAMES[input.honmeiStar] ?? starEntry.name;
  const dateLabel = formatJstMonthDayWeekday(boards.tomorrow);
  const luckyText = joinList(starEntry.tomorrow.lucky);
  const unluckyText = joinList(starEntry.tomorrow.unlucky);
  const todayUrl = buildTodayPageUrl(input.honmeiStar, input.origin.originPref);

  return {
    type: "flex",
    altText: clampAltText(
      `しるべのご案内｜明日 ${dateLabel}の方位（${starName}） 吉：${luckyText}／避けたい：${unluckyText}`,
    ),
    quickReply: buildStandardQuickReply(),
    contents: {
      type: "bubble",
      size: "mega",
      header: buildHeaderBox(
        "案内役 しるべ｜明日の方位の予告",
        `${dateLabel}の吉方位`,
        `${starName}・${input.origin.originLabel}基準`,
      ),
      body: {
        type: "box",
        layout: "vertical",
        backgroundColor: LINE_BRAND_COLORS.cream,
        paddingAll: "0px",
        contents: [
          buildGoldAccentStrip(),
          {
            type: "box",
            layout: "vertical",
            paddingAll: "16px",
            spacing: "md",
            contents: [
              buildVerdictRow(
                "明日の吉方位",
                LINE_BRAND_COLORS.luckyBg,
                LINE_BRAND_COLORS.luckyText,
                luckyText,
              ),
              {
                type: "separator",
                color: LINE_BRAND_COLORS.gold,
              },
              buildVerdictRow(
                "明日の避けたい方位",
                LINE_BRAND_COLORS.unluckyBg,
                LINE_BRAND_COLORS.unluckyText,
                unluckyText,
              ),
            ],
          },
        ],
      },
      footer: {
        type: "box",
        layout: "vertical",
        backgroundColor: LINE_BRAND_COLORS.cream,
        paddingAll: "14px",
        spacing: "sm",
        contents: [
          {
            type: "button",
            style: "primary",
            color: LINE_BRAND_COLORS.navy,
            height: "sm",
            action: {
              type: "uri",
              label: "詳しい方位表を見る",
              uri: todayUrl,
            },
          },
          {
            type: "text",
            text: "方位の判定は占い上の目安です。明日のご予定の参考にお使いください。",
            size: "xxs",
            color: LINE_BRAND_COLORS.muted,
            wrap: true,
          },
        ],
      },
    },
  };
}

type OriginRef = Pick<
  ResolvedOrigin,
  "originType" | "originCode" | "originLabel"
>;

/**
 * 登録の途中の状態は、サーバーに置かずボタンのデータに持たせる。
 * LINE の識別子は、本命星と出発地がそろって登録が終わるまで保存しない。
 */
function registerData(star: number, origin: OriginRef): string {
  return `reg:${star}:${origin.originType}:${origin.originCode}`;
}

/**
 * 本命星の登録案内（9星 Quick Reply ＋ 生年月日入力案内）。
 * 出発地を先に受け取っているときは、ボタンに出発地を持たせ、選ぶと登録が終わる。
 */
export function buildAskStarMessage(
  isWelcome: boolean,
  origin?: OriginRef,
): LineFlexMessage {
  const starQuickReply: LineQuickReply = {
    items: [1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => ({
      type: "action",
      action: {
        type: "postback",
        label: STAR_NAMES[n],
        data: origin ? registerData(n, origin) : `star:${n}`,
        displayText: STAR_NAMES[n],
      },
    })),
  };

  const lead = origin
    ? `出発地は「${origin.originLabel}」ですね。続けて本命星を選ぶと、登録が終わります（まだ何も保存していません）。`
    : isWelcome
      ? "友だち追加ありがとうございます。案内役のしるべです。本命星と出発地を登録すると、今日の方位をいつでもお届けできます。"
      : "案内役のしるべです。登録する本命星を教えてください。";
  const birthdateHint = origin
    ? `・生年月日と出発地を一緒に送る（例：1985-04-12／${origin.originLabel}）`
    : "・生年月日を送る（例：1985-04-12 / 19850412）";

  return {
    type: "flex",
    altText: clampAltText(
      "しるべのご案内｜本命星を下のボタンから選ぶか、生年月日（例：1985-04-12）を送ってください。",
    ),
    quickReply: starQuickReply,
    contents: {
      type: "bubble",
      size: "mega",
      header: buildHeaderBox(
        origin
          ? "案内役 しるべ｜初期設定（2 / 2）"
          : "案内役 しるべ｜初期設定（1 / 2）",
        "本命星を教えてください",
        "生年月日は計算後に破棄し、保存しません",
      ),
      body: {
        type: "box",
        layout: "vertical",
        backgroundColor: LINE_BRAND_COLORS.cream,
        paddingAll: "0px",
        contents: [
          buildGoldAccentStrip(),
          {
            type: "box",
            layout: "vertical",
            paddingAll: "16px",
            spacing: "sm",
            contents: [
              {
                type: "text",
                text: lead,
                size: "sm",
                color: LINE_BRAND_COLORS.ink,
                wrap: true,
              },
              {
                type: "box",
                layout: "vertical",
                backgroundColor: LINE_BRAND_COLORS.creamSub,
                cornerRadius: "6px",
                paddingAll: "10px",
                spacing: "xs",
                contents: [
                  {
                    type: "text",
                    text: "入力のしかた（どちらか）",
                    size: "xs",
                    weight: "bold",
                    color: LINE_BRAND_COLORS.goldText,
                  },
                  {
                    type: "text",
                    text: `・下のボタンから本命星を直接選ぶ\n${birthdateHint}`,
                    size: "xs",
                    color: LINE_BRAND_COLORS.navy,
                    wrap: true,
                  },
                ],
              },
            ],
          },
        ],
      },
    },
  };
}

/**
 * 生まれ年のみ入力されたときの立春前後 2 択確認。
 */
export function buildAskYearRisshunMessage(
  year: number,
  beforeRisshun: number,
  afterRisshun: number,
): LineTextMessage {
  const beforeName = STAR_NAMES[beforeRisshun];
  const afterName = STAR_NAMES[afterRisshun];
  return {
    type: "text",
    text: `${year}年生まれですね。九星気学は立春（2月4日ごろ）で年が切り替わります。どちらに当てはまりますか？（生まれた年は保存しません）`,
    quickReply: {
      items: [
        {
          type: "action",
          action: {
            type: "postback",
            label: `1/1〜節分（${beforeName}）`,
            data: `star:${beforeRisshun}`,
            displayText: beforeName,
          },
        },
        {
          type: "action",
          action: {
            type: "postback",
            label: `立春以降（${afterName}）`,
            data: `star:${afterRisshun}`,
            displayText: afterName,
          },
        },
      ],
    },
  };
}

/**
 * 出発地の登録案内（代表10都市 Quick Reply ＋ 都道府県/市区町村/郵便番号入力案内）。
 * 選んだ本命星はボタンのデータと、入力欄に先に入れる文字に持たせる。
 * 入力欄に文字を入れる機能は iOS / Android の LINE 12.6.0 以降だけなので、
 * 押したことは postback（typing:）でも受け、送り方を文でも返す。
 */
export function buildAskOriginMessage(star: number): LineFlexMessage {
  const starName = STAR_NAMES[star];
  const cityQuickReply: LineQuickReply = {
    items: [
      {
        type: "action",
        action: {
          type: "postback",
          label: "市区町村・郵便番号を入力",
          data: `typing:${star}`,
          inputOption: "openKeyboard",
          fillInText: `${starName}／`,
        },
      },
      ...CITY_ORIGINS.map((city) => ({
        type: "action" as const,
        action: {
          type: "postback" as const,
          label: city.name,
          data: registerData(star, {
            originType: "city",
            originCode: city.slug,
            originLabel: city.name,
          }),
          displayText: city.name,
        },
      })),
    ],
  };

  return {
    type: "flex",
    altText: clampAltText(
      `本命星を「${starName}」で承りました。次に出発地（代表都市・都道府県・市区町村・7桁郵便番号）を教えてください。`,
    ),
    quickReply: cityQuickReply,
    contents: {
      type: "bubble",
      size: "mega",
      header: buildHeaderBox(
        "案内役 しるべ｜初期設定（2 / 2）",
        "出発地を教えてください",
        `本命星：${starName}（時間帯の計算に代表地点の経度のみ使います）`,
      ),
      body: {
        type: "box",
        layout: "vertical",
        backgroundColor: LINE_BRAND_COLORS.cream,
        paddingAll: "0px",
        contents: [
          buildGoldAccentStrip(),
          {
            type: "box",
            layout: "vertical",
            paddingAll: "16px",
            spacing: "sm",
            contents: [
              {
                type: "text",
                text: "下の代表都市から選ぶか、「市区町村・郵便番号を入力」を押して、本命星のあとに都道府県名・市区町村名・7桁郵便番号を続けて送ってください。",
                size: "sm",
                color: LINE_BRAND_COLORS.ink,
                wrap: true,
              },
              {
                type: "box",
                layout: "vertical",
                backgroundColor: LINE_BRAND_COLORS.creamSub,
                cornerRadius: "6px",
                paddingAll: "10px",
                spacing: "xs",
                contents: [
                  {
                    type: "text",
                    text: "入力例",
                    size: "xs",
                    weight: "bold",
                    color: LINE_BRAND_COLORS.goldText,
                  },
                  {
                    type: "text",
                    text: `・${starName}／渋谷区\n・${starName}／愛知県\n・${starName}／460-0001\n※登録が終わるまで何も保存しないため、本命星と一緒に送っていただきます。郵便番号やご住所そのものは保存せず、地域の代表地点だけを記録します。`,
                    size: "xs",
                    color: LINE_BRAND_COLORS.navy,
                    wrap: true,
                  },
                ],
              },
            ],
          },
        ],
      },
    },
  };
}

/**
 * 「市区町村・郵便番号を入力」を押したときの返事。
 */
export function buildTypeOriginMessage(star: number): LineTextMessage {
  return {
    type: "text",
    text: `「${STAR_NAMES[star]}／渋谷区」「${STAR_NAMES[star]}／460-0001」のように、本命星と出発地を続けて送ってください。`,
  };
}

/**
 * 市区町村名が複数候補に一致したときの絞り込み Quick Reply（例：東京都府中市／広島県府中市）。
 * 本命星がまだ分からなければ、選んだあとに本命星を尋ねる。
 */
export function buildOriginCandidatesMessage(
  candidates: readonly ResolvedOrigin[],
  star?: number,
): LineTextMessage {
  return {
    type: "text",
    text: "当てはまる地域が複数見つかりました。下のボタンから選んでください。",
    quickReply: {
      items: candidates.slice(0, 10).map((c) => ({
        type: "action",
        action: {
          type: "postback",
          label: c.originLabel.slice(0, 20),
          data: star
            ? registerData(star, c)
            : `origin:${c.originType}:${c.originCode}`,
          displayText: c.originLabel,
        },
      })),
    },
  };
}

/**
 * 登録完了カード（毎朝 Push 枠確保時 vs 上限超過による自動 reply_only 振分時）。
 */
export function buildRegistrationCompleteFlexMessage(params: {
  honmeiStar: number;
  origin: Pick<ResolvedOrigin, "originLabel" | "originPref">;
  deliveryMode: "daily_push" | "reply_only" | "paused";
  quotaExceeded: boolean;
}): LineFlexMessage {
  const starName = STAR_NAMES[params.honmeiStar];
  const isDaily = params.deliveryMode === "daily_push";
  const modeTitle = isDaily
    ? "毎朝 06:37 ごろに自動でお届けします"
    : "ワンタップ応答専用で登録しました（無料無制限）";
  const modeDetail = isDaily
    ? "毎朝、今日の吉方位と良さそうな時間帯をお届けします（はじめて登録した方は翌朝から）。トークで「今日の方位」「今の時間」と送るといつでも無料でお返事します。"
    : params.quotaExceeded
      ? "現在、毎朝の自動配信枠がいっぱいのため、トークから「今日の方位」「今の時間」「明日の方位」と送るといつでも無料でお返事する設定で登録しました。"
      : "トークから「今日の方位」「今の時間」「明日の方位」と送るといつでも無料でお返事します。";
  const todayUrl = buildTodayPageUrl(
    params.honmeiStar,
    params.origin.originPref,
  );

  return {
    type: "flex",
    altText: clampAltText(
      `設定が完了しました（${starName}・${params.origin.originLabel}）。${modeTitle}`,
    ),
    quickReply: buildStandardQuickReply(),
    contents: {
      type: "bubble",
      size: "mega",
      header: buildHeaderBox(
        "案内役 しるべ｜設定完了",
        modeTitle,
        `${starName}・${params.origin.originLabel}基準`,
      ),
      body: {
        type: "box",
        layout: "vertical",
        backgroundColor: LINE_BRAND_COLORS.cream,
        paddingAll: "0px",
        contents: [
          buildGoldAccentStrip(),
          {
            type: "box",
            layout: "vertical",
            paddingAll: "16px",
            spacing: "sm",
            contents: [
              {
                type: "text",
                text: modeDetail,
                size: "sm",
                color: LINE_BRAND_COLORS.ink,
                wrap: true,
              },
              {
                type: "box",
                layout: "vertical",
                backgroundColor: LINE_BRAND_COLORS.creamSub,
                cornerRadius: "6px",
                paddingAll: "10px",
                spacing: "xs",
                contents: [
                  {
                    type: "text",
                    text: "記録した内容（最小限）",
                    size: "xs",
                    weight: "bold",
                    color: LINE_BRAND_COLORS.goldText,
                  },
                  {
                    type: "text",
                    text: `・本命星：${starName}\n・出発地：${params.origin.originLabel}\n※生年月日・郵便番号・ご住所は保存していません。`,
                    size: "xs",
                    color: LINE_BRAND_COLORS.navy,
                    wrap: true,
                  },
                ],
              },
            ],
          },
        ],
      },
      footer: {
        type: "box",
        layout: "vertical",
        backgroundColor: LINE_BRAND_COLORS.cream,
        paddingAll: "14px",
        spacing: "sm",
        contents: [
          {
            type: "button",
            style: "primary",
            color: LINE_BRAND_COLORS.navy,
            height: "sm",
            action: {
              type: "uri",
              label: "今日の方位をサイトで見る",
              uri: todayUrl,
            },
          },
          {
            type: "text",
            text: "いつでも「設定変更」「配信停止」「データ削除」と送って操作できます。",
            size: "xxs",
            color: LINE_BRAND_COLORS.muted,
            wrap: true,
          },
        ],
      },
    },
  };
}

export function buildPausedMessage(): LineTextMessage {
  return {
    type: "text",
    text: "毎朝の自動配信を止めました。トークから「今日の方位」「今の時間」「明日の方位」と送れば、いつでも無料でお返事します。再開したいときは「設定変更」と送ってください。",
    quickReply: buildStandardQuickReply(),
  };
}

export function buildDeletedMessage(): LineTextMessage {
  return {
    type: "text",
    text: "ご登録いただいた本命星・出発地・配信設定と、配信の記録をすべて削除しました（LINEのトークに残るやり取りは、この操作では消えません）。また使いたくなったときは、いつでも「設定」と送ってください。",
    quickReply: {
      items: [
        {
          type: "action",
          action: { type: "message", label: "新しく設定する", text: "設定" },
        },
      ],
    },
  };
}

/** 消し切れたと確かめられないときの返事。「削除しました」とは言わない。 */
export function buildDeleteFailedMessage(): LineTextMessage {
  return {
    type: "text",
    text: "申し訳ありません。削除を終えられませんでした。登録した内容が残っている可能性があります。少し時間をおいて、もう一度「データ削除」と送ってください。",
    quickReply: {
      items: [
        {
          type: "action",
          action: {
            type: "message",
            label: "もう一度削除する",
            text: "データ削除",
          },
        },
      ],
    },
  };
}

export function buildNotRegisteredMessage(): LineTextMessage {
  return {
    type: "text",
    text: "まだ本命星と出発地が登録されていません。「設定」と送っていただくと、1分ほどで登録できます（生年月日やご住所は保存しません）。",
    quickReply: {
      items: [
        {
          type: "action",
          action: { type: "message", label: "設定をはじめる", text: "設定" },
        },
      ],
    },
  };
}

export function buildHelpMessage(): LineTextMessage {
  return {
    type: "text",
    text: "案内役のしるべです。下のボタンまたはメッセージでお声がけください。\n・「今日の方位」「今の時間」「明日の方位」\n・「設定変更」「配信停止」「データ削除」",
    quickReply: buildStandardQuickReply(),
  };
}
