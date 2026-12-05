import { InfoTile } from "@/components/bunseki/InfoTile";
import type { buildTodayCalendarSummary } from "@/lib/bunseki/todayCalendar";

interface CalendarSectionProps {
  summary: ReturnType<typeof buildTodayCalendarSummary>;
}

const SITE_CALENDAR_NOTE =
  "cloud-palette の暦・方位ロジック（九星気学・六曜・暦注）";

export function CalendarSection({ summary }: CalendarSectionProps) {
  const commonHeadline =
    summary.common.length > 0
      ? summary.common.map((c) => `${c.label}（${c.reason}）`).join("・")
      : "なし";

  const luckySub =
    summary.luckyLabels.length > 0
      ? summary.luckyLabels.join("・")
      : "吉日の印なし";

  const doyouStatus = summary.inDoyou
    ? summary.isMabi
      ? "期間内（間日）"
      : "期間内"
    : "期間外";

  return (
    <section
      id="calendar"
      aria-labelledby="calendar-heading"
      className="space-y-4"
    >
      <div className="space-y-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <h2 id="calendar-heading" className="text-xl font-bold">
            今日の暦と方位
          </h2>
          <span className="wg-chip">占い上の目安</span>
        </div>
        <p className="text-xs leading-relaxed text-ink-muted">
          占い上の目安です。効果が科学的に確かめられたものではありません。
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        <InfoTile
          label="今日の日盤（九星）"
          chips={["占い上の目安", "日盤"]}
          headline={`中宮 ${summary.centerStarName}`}
          sub={`${summary.date}（JST）`}
          baseDate={summary.date}
          links={[
            { text: "今日の吉方位を時間別に見る", href: "/houi/today" },
            { text: "本命星から調べる", href: "/houi" },
          ]}
          note={SITE_CALENDAR_NOTE}
        />

        <InfoTile
          label="全員に避けたい方位"
          chips={["占い上の目安", "日盤"]}
          headline={commonHeadline}
          headlineTone={summary.common.length > 0 ? "down" : "neutral"}
          body="本命星にかかわらず、その日の日盤で全員に凶とされる方位（五黄殺・暗剣殺・日破）です。"
          baseDate={summary.date}
          links={[{ text: "今日の吉方位を時間別に見る", href: "/houi/today" }]}
          note={SITE_CALENDAR_NOTE}
        />

        <InfoTile
          label="今日の六曜・吉日"
          chips={["占い上の目安", "暦"]}
          headline={summary.rokuyo || "—"}
          sub={luckySub}
          rows={[
            { label: "干支（日）", value: summary.kanshiDay || "—" },
            { label: "土用", value: doyouStatus },
          ]}
          baseDate={summary.date}
          links={[{ text: "月別カレンダーを見る", href: "/calendar" }]}
          note={SITE_CALENDAR_NOTE}
        />

        <InfoTile
          label="次の天赦日"
          chips={["占い上の目安", "吉日"]}
          headline={
            summary.nextTensha
              ? `${summary.nextTensha.date}（あと ${summary.nextTensha.daysUntil}日）`
              : "直近4か月なし"
          }
          sub={
            summary.nextTensha
              ? `${summary.nextTensha.weekdayLabel}曜・${summary.nextTensha.rokuyo}`
              : undefined
          }
          baseDate={summary.date}
          links={[{ text: "月別カレンダーを見る", href: "/calendar" }]}
          note={SITE_CALENDAR_NOTE}
        />

        <InfoTile
          label="次の一粒万倍日"
          chips={["占い上の目安", "吉日"]}
          headline={
            summary.nextIchiryu
              ? `${summary.nextIchiryu.date}（あと ${summary.nextIchiryu.daysUntil}日）`
              : "直近4か月なし"
          }
          sub={
            summary.nextIchiryu
              ? `${summary.nextIchiryu.weekdayLabel}曜・${summary.nextIchiryu.rokuyo}`
              : undefined
          }
          baseDate={summary.date}
          links={[{ text: "月別カレンダーを見る", href: "/calendar" }]}
          note={SITE_CALENDAR_NOTE}
        />

        <InfoTile
          label="引越しに向く次の日"
          chips={["占い上の目安", "引越し日取り"]}
          headline={
            summary.nextRecommendedMove
              ? `${summary.nextRecommendedMove.date}（${summary.nextRecommendedMove.weekdayLabel}）${summary.nextRecommendedMove.rokuyo}`
              : "直近4か月なし"
          }
          sub={
            summary.nextRecommendedMove
              ? summary.nextRecommendedMove.luckyLabels.length > 0
                ? `${summary.nextRecommendedMove.luckyLabels.join("・")}（あと ${summary.nextRecommendedMove.daysUntil}日）`
                : `あと ${summary.nextRecommendedMove.daysUntil}日`
              : undefined
          }
          body="大安または天赦日・一粒万倍日で、仏滅・赤口と土用の障りを除いた日（既存の月別カレンダーの基準）です。"
          baseDate={summary.date}
          links={[
            {
              text: "引越し日取りカレンダー",
              href: "/houi/relocation-calendar",
            },
            { text: "月別カレンダー", href: "/calendar" },
          ]}
          note={SITE_CALENDAR_NOTE}
        />

        <InfoTile
          label="二十四節気"
          chips={["暦", "計算値"]}
          headline={
            summary.nextSolarTerm
              ? `次は ${summary.nextSolarTerm.name} あと ${summary.nextSolarTerm.daysUntil}日`
              : "—"
          }
          rows={[
            {
              label: "前の節気",
              value: summary.previousSolarTerm
                ? `${summary.previousSolarTerm.name}（${summary.previousSolarTerm.date}）`
                : "—",
            },
            {
              label: "次の節気",
              value: summary.nextSolarTerm
                ? `${summary.nextSolarTerm.name}（${summary.nextSolarTerm.date}）`
                : "—",
            },
          ]}
          body="節気は太陽黄経15度ごと（計算値）です。"
          baseDate={summary.date}
          source={{
            text: "国立天文台 令和8年暦要項（二十四節気・雑節）",
            url: "https://eco.mtk.nao.ac.jp/koyomi/yoko/2026/rekiyou262.html",
          }}
          note="サイトの節気時刻は太陽黄経からの計算値で、公式暦と数分の差があり得ます"
        />
      </div>
    </section>
  );
}
