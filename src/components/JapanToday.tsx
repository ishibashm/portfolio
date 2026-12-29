"use client";

import { useSyncExternalStore } from "react";
import { msUntilNextJapanDay, todayInJapan } from "@/utils/japanDate";

/** 開いたまま日本時間の 0 時をまたいだ画面と、裏から戻った画面でも読み直す。 */
export function subscribeJapanDay(onChange: () => void) {
  let timer: ReturnType<typeof setTimeout>;
  const arm = () => {
    timer = setTimeout(() => {
      onChange();
      arm();
    }, msUntilNextJapanDay(new Date()));
  };
  arm();
  document.addEventListener("visibilitychange", onChange);
  return () => {
    clearTimeout(timer);
    document.removeEventListener("visibilitychange", onChange);
  };
}

/**
 * 日本時間の「今日」（YYYY-MM-DD）。静的な頁は次のデプロイまで描き直さないので、
 * 頁に焼いた日付は翌日には古い。頁の再生成を増やさず、開いた時刻で選び直す
 * （MonthlyDirectionsAnchor と同じ考え方）。
 *
 * renderedOn には頁を描いた日を**サーバー部品から**渡す。水和の間はそれを使うので
 * HTML と食い違わない。画面側で new Date() を初期値にすると、描いた日と開いた日が
 * 違うだけで水和に失敗する（React #418。/calendar で起きていた）。
 */
export function useJapanToday(renderedOn: string): string {
  return useSyncExternalStore(
    subscribeJapanDay,
    () => todayInJapan(),
    () => renderedOn,
  );
}

/**
 * 日本時間の「今年」。端末の時計が遅れていても、描いた年より前には戻さない。
 */
export function useJapanYear(renderedYear: number): number {
  return useSyncExternalStore(
    subscribeJapanDay,
    () => Math.max(renderedYear, Number(todayInJapan().slice(0, 4))),
    () => renderedYear,
  );
}

/** 「今年」の数字だけを出す（フッターの © など）。 */
export function JapanYear({ renderedYear }: { renderedYear: number }) {
  return <>{useJapanYear(renderedYear)}</>;
}
