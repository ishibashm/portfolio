import Link from "next/link";
import { DIRECTION_LABELS } from "@/utils/directionGeo";
import type {
  Aspiration,
  Candidate,
  FunnelStep,
} from "@/utils/satisficingFilter";

interface Props {
  funnel: FunnelStep[];
  level: Aspiration;
  luckyToo: boolean;
  candidates: Candidate[];
  total: number;
  hint: Aspiration | null;
  calendarHref: string;
}

const WEEKDAY_KANJI = ["日", "月", "火", "水", "木", "金", "土"] as const;

function levelLabel(level: Aspiration): string {
  if (level === "S") return "三盤吉（S）だけ";
  if (level === "B") return "吉が1盤以上（B以上）";
  return "凶が入らない日（C以上）";
}

export function SatisficingFunnel({
  funnel,
  level,
  luckyToo,
  candidates,
  total,
  hint,
  calendarHref,
}: Props) {
  const baseCount = funnel[0]?.count ?? 0;
  const realCount = funnel[1]?.count ?? 0;
  // 縁起日の段はファネルでは三盤吉の次にしかない。C・B に縁起日を重ねたときは
  // 段階の段を強調し、件数は下の「条件に合う日」で出す。
  const activeKey: FunnelStep["key"] =
    luckyToo && level === "S" ? "lucky" : level;

  return (
    <section className="wg-card space-y-5 p-6">
      <h2 className="text-xl font-bold">現実の都合から先に絞る</h2>

      <ol className="space-y-2">
        {funnel.map((step) => {
          const pct = baseCount > 0 ? (step.count / baseCount) * 100 : 0;
          const isActive = step.key === activeKey;
          return (
            <li
              key={step.key}
              className={
                isActive
                  ? "border-l-4 border-theme-gold pl-3 font-bold"
                  : "pl-4"
              }
            >
              <div className="flex items-baseline justify-between gap-4 text-sm">
                <span>{step.label}</span>
                <span className="shrink-0 tabular-nums">{step.count}日</span>
              </div>
              <div className="mt-1 h-2.5 w-full overflow-hidden rounded bg-theme-subtle">
                {step.count > 0 && (
                  <div
                    className="h-full bg-accent"
                    style={{
                      width: `${pct}%`,
                      minWidth: "2px",
                    }}
                  />
                )}
              </div>
            </li>
          );
        })}
      </ol>

      {realCount > 30 && (
        <p className="text-sm">
          候補が多いと、かえって迷いますよね。都合を先に絞って、凶が入らない日の直近から見ていけば十分です。
        </p>
      )}

      <div className="space-y-3">
        <h3 className="text-lg font-bold">
          まずはこの候補から見比べる（直近{candidates.length}日）
        </h3>
        <p className="text-sm">
          選んだ条件（{levelLabel(level)}
          {luckyToo ? "＋縁起日" : ""}）に合う日：{total}日
        </p>

        {candidates.length > 0 ? (
          <ul className="space-y-2">
            {candidates.map((c) => (
              <li
                key={c.date}
                className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b pb-2 text-sm"
              >
                <span className="font-semibold tabular-nums">
                  {c.date}（{WEEKDAY_KANJI[c.weekday] ?? ""}）
                </span>
                <span>
                  {c.directions
                    .map((d) => `${DIRECTION_LABELS[d.direction]} ${d.tier}`)
                    .join(" / ")}
                </span>
                {c.lucky.length > 0 && (
                  <span className="flex flex-wrap gap-1">
                    {c.lucky.map((tag) => (
                      <span key={tag} className="wg-chip">
                        {tag}
                      </span>
                    ))}
                  </span>
                )}
              </li>
            ))}
          </ul>
        ) : hint ? (
          <p className="text-sm">
            {hint === level
              ? "この条件では候補が0日です。縁起日を重ねる条件を外すと候補が出ます。"
              : `この条件では候補が0日です。『${levelLabel(hint)}』まで緩め${
                  luckyToo ? "、縁起日を重ねる条件も外す" : "る"
                }と候補が出ます。`}
          </p>
        ) : (
          <p className="text-sm">
            この条件では候補がありません。期限を延ばすか、曜日・方位の条件を外してみてください。
          </p>
        )}

        {total > candidates.length && (
          <p className="text-sm">
            <Link href={calendarHref} className="underline underline-offset-2">
              条件に合う残り{total - candidates.length}日は日取りカレンダーで
            </Link>
          </p>
        )}
      </div>

      <p className="text-xs opacity-80">
        段階（S〜C）は既存の判定そのままです。この欄は並べ方を変えるだけで、判定は変えていません。占い上の目安です。
      </p>
    </section>
  );
}
