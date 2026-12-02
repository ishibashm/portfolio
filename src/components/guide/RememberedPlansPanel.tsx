import Link from "next/link";
import RememberPlanForm, {
  type PlanCityOption,
} from "@/components/guide/RememberPlanForm";
import {
  memoryPlans,
  type GuideMemoryPayload,
  type GuidePlanPurpose,
} from "@/lib/guide/guideMemory";
import {
  formatPlanPeriod,
  judgeRememberedPlan,
  planPurposeLabel,
  plannerHrefForPlan,
  resolveCityCode,
} from "@/lib/guide/guidePlanJudgment";

export default function RememberedPlansPanel({
  memory,
  today,
  formDefaults,
  destCandidates,
  originCandidates,
  notice,
}: {
  memory: GuideMemoryPayload | null;
  today: string;
  formDefaults?: {
    start?: string;
    end?: string;
    purpose?: GuidePlanPurpose;
    destCode?: string;
    destName?: string;
    originCode?: string;
    originName?: string;
  };
  destCandidates?: PlanCityOption[];
  originCandidates?: PlanCityOption[];
  notice?: string;
}) {
  const plans = memoryPlans(memory);
  const star = memory?.star;

  return (
    <section aria-labelledby="plans-heading" className="space-y-5">
      <h2
        id="plans-heading"
        className="text-base font-bold font-serif text-ink"
      >
        これからの移動予定
      </h2>
      {plans.length === 0 ? (
        <p className="text-sm text-ink-muted">
          未来の予定はまだありません。過去の移動は保存せず、予定日を過ぎたものは自動で消えます。最大5件です。
        </p>
      ) : (
        <ul className="space-y-4">
          {plans.map((plan) => {
            const dest = resolveCityCode(plan.dest);
            const origin = plan.origin ? resolveCityCode(plan.origin) : null;
            const judgment = judgeRememberedPlan({ plan, star });
            const plannerUrl = plannerHrefForPlan({ plan, star });
            return (
              <li
                key={plan.id}
                className="rounded-2xl border border-theme-border bg-theme-surface p-5 shadow-sm space-y-3"
              >
                <p className="text-sm font-bold text-ink">
                  {formatPlanPeriod(plan)}　{planPurposeLabel(plan.purpose)}
                </p>
                <p className="text-sm text-ink">
                  行き先: {dest?.name ?? plan.dest}
                  {origin ? `　出発地: ${origin.name}` : "　出発地: 未保存"}
                </p>
                {judgment.status === "ok" && (
                  <div className="text-sm text-ink space-y-1">
                    <p>
                      方位: {judgment.directionLabel}（{judgment.originName}から
                      {judgment.destName}）
                    </p>
                    {judgment.days.length === 0 ? (
                      <p className="text-ink-muted">
                        この期間に、この方位で凶の入らない日は見つかりませんでした。
                      </p>
                    ) : plan.start === plan.end ? (
                      <p>
                        この日の判定: {judgment.days[0]?.tierLabel}
                        {judgment.days[0]?.rokuyo
                          ? `（${judgment.days[0].rokuyo}）`
                          : ""}
                      </p>
                    ) : (
                      <p>
                        より良い候補日:{" "}
                        {judgment.days
                          .slice(0, 5)
                          .map(
                            (d) =>
                              `${d.date.replaceAll("-", "/")}（${d.tierLabel}）`,
                          )
                          .join("、")}
                      </p>
                    )}
                  </div>
                )}
                {judgment.status === "need_origin" && (
                  <p className="text-sm text-ink-muted">
                    出発地を覚えていないため、ここでは方位を出していません。下のフォームで出発地つきの予定を追加するか、プランナーで出発地を入れて確認できます。
                  </p>
                )}
                {judgment.status === "need_star" && (
                  <p className="text-sm text-ink-muted">
                    本命星を覚えていないため、ここでは方位を出していません。案内役で本命星を調べ、「次回も条件を覚える」と合わせると判定できます。
                  </p>
                )}
                {judgment.status === "unknown_city" && (
                  <p className="text-sm text-ink-muted">
                    この市区町村の位置を特定できないため、判定を省略しています。
                  </p>
                )}
                {judgment.status === "too_close" && (
                  <p className="text-sm text-ink-muted">
                    出発地と行き先が近すぎて方位が定まりません。
                  </p>
                )}
                <div className="flex flex-wrap items-center gap-3 text-sm">
                  <Link
                    href={plannerUrl}
                    className="font-semibold text-accent underline hover:text-ink"
                  >
                    吉方位取りプランナーで詳しく見る
                  </Link>
                  <form
                    method="post"
                    action="/annai/memory/plans/delete"
                    className="inline"
                  >
                    <input type="hidden" name="plan_id" value={plan.id} />
                    <button
                      type="submit"
                      className="text-xs font-semibold text-ink-muted underline hover:text-accent"
                    >
                      この予定だけ消す
                    </button>
                  </form>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {plans.length < 5 ? (
        <RememberPlanForm
          today={today}
          start={formDefaults?.start}
          end={formDefaults?.end}
          purpose={formDefaults?.purpose}
          destCode={formDefaults?.destCode}
          destName={formDefaults?.destName}
          originCode={formDefaults?.originCode}
          originName={formDefaults?.originName}
          destCandidates={destCandidates}
          originCandidates={originCandidates}
          notice={notice}
        />
      ) : (
        <p className="text-sm text-ink-muted">
          予定は5件までです。新しい予定を足すときは、先に1件消してください。
        </p>
      )}
    </section>
  );
}
