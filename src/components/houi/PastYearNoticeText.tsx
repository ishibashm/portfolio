"use client";

import Link from "next/link";
import { useCallback, useSyncExternalStore } from "react";
import { subscribeJapanDay, useJapanYear } from "@/components/JapanToday";
import { todayInJapan } from "@/utils/japanDate";

/** 0: その年のうち（何も出さない） 1: 年明けから立春まで 2: 立春の後 */
function phaseAt(year: number, endsAt: number, now: number): 0 | 1 | 2 {
  if (now >= endsAt) return 2;
  return Number(todayInJapan(new Date(now)).slice(0, 4)) > year ? 1 : 0;
}

/**
 * 年明け後も残す年の頁の案内（値は PastYearNotice がサーバーで計算して渡す）。
 *
 * /houi/{年} 以下は次のデプロイまで描き直さないので、どの文を出すかは開いた時刻で
 * 選ぶ。水和の間は描いた時刻（renderedAt）で選び、HTML と食い違わせない（React #418）。
 */
export function PastYearNoticeText({
  year,
  endsAt,
  endsLabel,
  renderedAt,
  renderedYear,
  about,
  basePath,
  subPath,
}: {
  year: number;
  /** 翌年の立春。年盤が替わる瞬間 */
  endsAt: number;
  endsLabel: string;
  renderedAt: number;
  renderedYear: number;
  /** 頁の中身についての一文（「2026年の日取りは過ぎました。」など） */
  about: string;
  basePath: "/houi" | "/calendar";
  /** 年より下の区間（"/3" など） */
  subPath: string;
}) {
  const subscribe = useCallback(
    (onChange: () => void) => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      // 立春は日の途中に来る。setTimeout の上限より遠いときは、日ごとに掛け直す。
      const arm = () => {
        clearTimeout(timer);
        const left = endsAt - Date.now();
        if (left > 0 && left < 2 ** 31) timer = setTimeout(onChange, left);
      };
      arm();
      const stop = subscribeJapanDay(() => {
        arm();
        onChange();
      });
      return () => {
        stop();
        clearTimeout(timer);
      };
    },
    [endsAt],
  );
  // 端末の時計が遅れていても、描いた時刻より前の文には戻さない。
  const phase = useSyncExternalStore(
    subscribe,
    () => phaseAt(year, endsAt, Math.max(renderedAt, Date.now())),
    () => phaseAt(year, endsAt, renderedAt),
  );
  const thisYear = useJapanYear(renderedYear);
  if (phase === 0) return null;
  return (
    <p
      data-testid="past-year-notice"
      className="mt-4 rounded-2xl border border-theme-border bg-theme-gold-soft px-4 py-3 text-sm leading-relaxed text-theme-gold"
    >
      {about}
      {phase === 1
        ? `${year}年の年盤は、立春の${endsLabel}（日本時間・計算値）まで有効です。その後は${year + 1}年の年盤に替わります。`
        : `年盤は立春の${endsLabel}（日本時間・計算値）に${year + 1}年のものへ替わりました。このページは${year}年の記録として残しています。`}
      <Link
        prefetch={false}
        href={`${basePath}/${thisYear}${subPath}`}
        className="ml-1 font-bold underline hover:text-accent"
      >
        {thisYear}年の{basePath === "/houi" ? "吉方位" : "日取り"}を見る
      </Link>
    </p>
  );
}
