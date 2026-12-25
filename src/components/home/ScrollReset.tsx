"use client";

import { useEffect } from "react";

export const HOME_SCROLL_STATE_FIELD = "__cloudPaletteHomeScrollY";

function savedHomeScroll(): number | null {
  const state = window.history.state as Record<string, unknown> | null;
  const value = state?.[HOME_SCROLL_STATE_FIELD];
  return typeof value === "number" && Number.isFinite(value)
    ? Math.max(0, value)
    : null;
}

/** トップページのスクロール制御だけをクライアントで実行する。 */
export function ScrollReset() {
  useEffect(() => {
    const navigation = performance.getEntriesByType("navigation")[0] as
      | PerformanceNavigationTiming
      | undefined;

    /* 戻る・進むでは、ブラウザが持っている同じ履歴項目の位置を使う。
       ここでも先頭へ送ると、ホーム下部から詳細を見て戻った人が現在地を
       失う。通常のリンクや URL 入力でホームを開いたときだけ先頭にする。 */
    const restoreSavedPosition = () => {
      const top = savedHomeScroll();
      if (top === null) return false;
      const restore = () =>
        window.scrollTo({ top, left: 0, behavior: "instant" });
      restore();
      requestAnimationFrame(restore);
      return true;
    };

    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) restoreSavedPosition();
    };
    window.addEventListener("pageshow", onPageShow);

    if (navigation?.type === "back_forward") {
      restoreSavedPosition();
      return () => window.removeEventListener("pageshow", onPageShow);
    }

    const previous = window.history.scrollRestoration;
    window.history.scrollRestoration = "manual";
    window.scrollTo({ top: 0, left: 0, behavior: "instant" });
    return () => {
      window.removeEventListener("pageshow", onPageShow);
      window.history.scrollRestoration = previous;
    };
  }, []);

  return null;
}
