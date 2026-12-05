import { InfoTile } from "@/components/bunseki/InfoTile";
import { SeasonalBars } from "@/components/bunseki/SeasonalBars";
import { ANOMALIES, type AnomalyId } from "@/lib/bunseki/anomalyContent";
import {
  defaultIsHoliday,
  defaultTermDate,
  sellInMay,
  setsubunHigan,
  sqWeek,
  turnOfMonth,
  yearEndRally,
  type PeriodState,
} from "@/lib/bunseki/anomalyRules";
import { formatSigned } from "@/lib/bunseki/marketStats";
import type {
  MonthlySeasonality,
  TurnOfMonthStats,
} from "@/lib/bunseki/seasonalStats";

interface AnomalySectionProps {
  today: string;
  seasonal: MonthlySeasonality | null;
  tom: TurnOfMonthStats | null;
  historyFailed: boolean;
}

function getAnomaly(id: AnomalyId) {
  return ANOMALIES.find((a) => a.id === id)!;
}

function formatPeriodState(state: PeriodState): string {
  if (state.state === "in") {
    return state.daysLeft === 0
      ? "期間内（最終日）"
      : `期間内（あと${state.daysLeft}日）`;
  }
  return `あと${state.daysUntil}日で期間入り`;
}

function stateChip(state: PeriodState): string {
  return state.state === "in" ? "期間内" : "期間外";
}

const FRB_ATTRIBUTION = "出典：米連邦準備制度理事会（FRB）H.10 を加工して作成";
const PAST_CAUTION = "過去の傾向であり、将来を示すものではありません。";

export function AnomalySection({
  today,
  seasonal,
  tom,
  historyFailed,
}: AnomalySectionProps) {
  const currentMonth = Number(today.slice(5, 7));

  const rallyItem = getAnomaly("year-end-rally");
  const rally = yearEndRally(today);

  const setsubunItem = getAnomaly("setsubun-higan");
  const setsubun = setsubunHigan(today, defaultTermDate);
  const firstSetsubun = setsubun.next[0];

  const mayItem = getAnomaly("sell-in-may");
  const may = sellInMay(today);

  const tomItem = getAnomaly("turn-of-month");
  const tomRule = turnOfMonth(today);

  const sqItem = getAnomaly("sq-week");
  const sq = sqWeek(today, defaultIsHoliday);

  const monthlyItem = getAnomaly("usdjpy-monthly");
  const curMonthStat =
    seasonal?.months.find((m) => m.month === currentMonth) ?? null;

  const tomDiffSmall =
    tom !== null && Math.abs(tom.turn.meanPct - tom.other.meanPct) < 0.02;

  return (
    <section
      id="anomaly"
      aria-labelledby="anomaly-heading"
      className="space-y-4"
    >
      <div className="space-y-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <h2 id="anomaly-heading" className="text-xl font-bold">
            アノマリー
          </h2>
          <span className="wg-chip">経験則</span>
          <span className="wg-chip">投資助言ではありません</span>
        </div>
        <p className="text-xs leading-relaxed text-ink-muted">
          季節の癖を、今日がどの期間にあたるかと一緒に出します。数字（勝率・平均）は、掲載できるデータ（FRBのドル円）から自分で計算したものだけです。日経平均・S&amp;P500・VIX指数の値や、それを使った統計は載せていません。
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        <InfoTile
          label={rallyItem.name}
          chips={["解説のみ", stateChip(rally.state)]}
          headline={formatPeriodState(rally.state)}
          rows={[{ label: "期間", value: rally.windowText }]}
          body={rallyItem.explain}
          baseDate={today}
          sources={rallyItem.sources}
          note={rally.approxNote}
        />

        <InfoTile
          label={setsubunItem.name}
          chips={[
            "解説のみ",
            firstSetsubun ? stateChip(firstSetsubun.state) : "期間外",
          ]}
          headline={
            firstSetsubun
              ? `${firstSetsubun.label}：${formatPeriodState(firstSetsubun.state)}`
              : "—"
          }
          rows={setsubun.next.map((ev) => ({
            label: ev.label,
            value: ev.start === ev.end ? ev.start : `${ev.start}〜${ev.end}`,
          }))}
          body={setsubunItem.explain}
          baseDate={today}
          sources={setsubunItem.sources}
          note={setsubunItem.methodNote}
        />

        <InfoTile
          label={mayItem.name}
          chips={["解説のみ", `${may.phaseLabel}の期間`]}
          headline={`${may.phaseLabel}の期間`}
          sub={`次の切替 ${may.nextSwitch}（あと${may.daysToSwitch}日）`}
          rows={[
            { label: "現在の区分", value: may.phaseLabel },
            { label: "次の切替日", value: may.nextSwitch },
          ]}
          body={mayItem.explain}
          baseDate={today}
          sources={mayItem.sources}
        />

        {historyFailed || !tom ? (
          <InfoTile
            label={tomItem.name}
            chips={["統計あり", stateChip(tomRule.state)]}
            headline=""
            failed
            sources={tomItem.sources}
            note={`${FRB_ATTRIBUTION}。${PAST_CAUTION}`}
          />
        ) : (
          <InfoTile
            label={tomItem.name}
            chips={["統計あり", stateChip(tomRule.state)]}
            headline={
              tomDiffSmall
                ? "ドル円では差は小さい"
                : `月末月初の平均 ${formatSigned(tom.turn.meanPct, 3)}% / 通常日 ${formatSigned(tom.other.meanPct, 3)}%`
            }
            sub={`${formatPeriodState(tomRule.state)}（${tomRule.start}〜${tomRule.end}）`}
            rows={[
              {
                label: "月末月初の日",
                value: `${tom.turn.n}日 / 平均 ${formatSigned(tom.turn.meanPct, 3)}% / 上昇の割合 ${(tom.turn.upShare * 100).toFixed(1)}%`,
              },
              {
                label: "通常日",
                value: `${tom.other.n}日 / 平均 ${formatSigned(tom.other.meanPct, 3)}% / 上昇の割合 ${(tom.other.upShare * 100).toFixed(1)}%`,
              },
              {
                label: "集計期間",
                value: `${tom.fromYear}〜${tom.toYear}年（完了した${tom.toYear - tom.fromYear + 1}年）`,
              },
              {
                label: "今回の期間",
                value: `${tomRule.start}〜${tomRule.end}`,
              },
            ]}
            body={tomItem.explain}
            baseDate={seasonal?.latestDate}
            sources={tomItem.sources}
            note={`${tom.definition}。${tomRule.approxNote} ${FRB_ATTRIBUTION}。${PAST_CAUTION}`}
          />
        )}

        <InfoTile
          label={sqItem.name}
          chips={[
            "解説のみ",
            sq.major ? "メジャーSQ" : "通常SQ",
            stateChip(sq.state),
          ]}
          headline={`${sq.major ? "メジャーSQ" : "SQ"}：${formatPeriodState(sq.state)}`}
          rows={[
            { label: "SQ日", value: sq.sqDate },
            { label: "期間", value: `${sq.weekStart}〜${sq.sqDate}` },
          ]}
          body={sqItem.explain}
          baseDate={today}
          sources={sqItem.sources}
        />

        {historyFailed || !seasonal || !curMonthStat ? (
          <InfoTile
            label={monthlyItem.name}
            chips={["統計あり", `${currentMonth}月`]}
            headline=""
            failed
            sources={monthlyItem.sources}
            note={`${FRB_ATTRIBUTION}。${PAST_CAUTION}`}
          />
        ) : (
          <InfoTile
            label={monthlyItem.name}
            chips={["統計あり", `${currentMonth}月`]}
            headline={`${currentMonth}月の平均 ${formatSigned(curMonthStat.meanPct, 2)}%`}
            sub={`${seasonal.fromYear}〜${seasonal.toYear}年（完了した${seasonal.toYear - seasonal.fromYear + 1}年）`}
            extra={
              <SeasonalBars
                months={seasonal.months}
                currentMonth={currentMonth}
              />
            }
            rows={[
              {
                label: `${currentMonth}月の平均`,
                value: `${formatSigned(curMonthStat.meanPct, 2)}%`,
              },
              {
                label: `${currentMonth}月の中央値`,
                value: `${formatSigned(curMonthStat.medianPct, 2)}%`,
              },
              {
                label: "上昇した年",
                value: `${curMonthStat.positive}/${curMonthStat.n}年`,
              },
              {
                label: "集計期間",
                value: `${seasonal.fromYear}〜${seasonal.toYear}年`,
              },
            ]}
            body={monthlyItem.explain}
            baseDate={seasonal.latestDate}
            sources={monthlyItem.sources}
            note={`各年の『前月の最終営業日の値』から『当月の最終営業日の値』までの変化率の、年ごとの値を月別に集計。${FRB_ATTRIBUTION}。${PAST_CAUTION}`}
          />
        )}
      </div>
    </section>
  );
}
