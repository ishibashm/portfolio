"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";
import { monthlyDirectionsHref } from "@/lib/calendarMonths";
import { todayInJapan } from "@/utils/japanDate";

export interface MonthlyDirectionsTerm {
  year: number;
  month: number;
  /** 月盤の適用期間（YYYY-MM-DD、日本時間、両端を含む） */
  start: string;
  end: string;
}

const subscribe = () => () => {};
const dayLabel = (iso: string) =>
  `${Number(iso.slice(5, 7))}月${Number(iso.slice(8, 10))}日`;

/**
 * 静的な頁（/houi/area/[code] など）は次のデプロイまで描き直さないので、
 * 節入りをまたぐと前の月へのリンクが残る。頁の再生成を増やさず、開いた日の
 * 日付でここで選び直す。暦の計算はサーバーで済ませ、期間だけを受け取る。
 *
 * 水和の間は renderedOn（描いた日）を使うので HTML と食い違わない。
 * JavaScript が無いときは描いた日の月のまま。期間を文言に出しておく。
 */
export function MonthlyDirectionsAnchor({
  terms,
  renderedOn,
  className,
}: {
  terms: MonthlyDirectionsTerm[];
  renderedOn: string;
  className?: string;
}) {
  const today = useSyncExternalStore(
    subscribe,
    () => todayInJapan(),
    () => renderedOn,
  );
  const term =
    terms.find((t) => today >= t.start && today <= t.end) ??
    terms[terms.length - 1];
  if (!term) return null;
  return (
    <Link
      prefetch={false}
      href={monthlyDirectionsHref(term)}
      className={className}
    >
      今月の本命星別・吉方位（{dayLabel(term.start)}〜{dayLabel(term.end)}）
    </Link>
  );
}
