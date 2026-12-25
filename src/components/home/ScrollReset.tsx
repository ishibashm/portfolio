"use client";

import { useEffect } from "react";

export const HOME_SCROLL_STATE_FIELD = "__cloudPaletteHomeScrollY";

/* 読み込みの完了から、戻した位置を守り続ける時間。React は遅れて届いた札
   （経済指標の Suspense）を、読み込みの開始から最大 2.3 秒ほど溜めてから
   差し替えるので、それより長くとる。 */
const HOLD_AFTER_LOAD_MS = 3000;

const USER_INPUT_EVENTS = [
  "wheel",
  "touchstart",
  "pointerdown",
  "keydown",
] as const;

function savedHomeScroll(): number | null {
  const state = window.history.state as Record<string, unknown> | null;
  const value = state?.[HOME_SCROLL_STATE_FIELD];
  return typeof value === "number" && Number.isFinite(value)
    ? Math.max(0, value)
    : null;
}

/** このコードが動く前に、利用者がもうスクロールやタップをしていたか。 */
function userAlreadyActed(): boolean {
  return (
    navigator.userActivation?.hasBeenActive === true ||
    (window.history.scrollRestoration === "manual" && window.scrollY !== 0)
  );
}

/**
 * 保存した位置へ戻し、頁の中身が出そろうまでその位置を守る。
 *
 * 位置は「中身が出そろった頁」での値なのに、戻した時点では上側の札が
 * まだ仮の表示のことがある。後から本物に差し替わると、ブラウザの
 * スクロールアンカーが伸びた高さ（スマホで約 1,245px）だけ位置を送り、
 * 見ていた場所より下にずれた。守る間だけアンカーを切る。
 *
 * 利用者が触ったらすぐやめる。以後はブラウザの普段の動きに任せる。
 */
function restoreAndHold(top: number): () => void {
  const root = document.documentElement;
  const restore = () => window.scrollTo({ top, left: 0, behavior: "instant" });
  let timer: ReturnType<typeof setTimeout> | undefined;

  const release = () => {
    cancelAnimationFrame(frame);
    clearTimeout(timer);
    root.style.removeProperty("overflow-anchor");
    window.removeEventListener("load", releaseLater);
    for (const type of USER_INPUT_EVENTS)
      window.removeEventListener(type, release, true);
  };
  const releaseLater = () => {
    timer = setTimeout(release, HOLD_AFTER_LOAD_MS);
  };

  root.style.setProperty("overflow-anchor", "none");
  restore();
  const frame = requestAnimationFrame(restore);
  for (const type of USER_INPUT_EVENTS)
    window.addEventListener(type, release, { capture: true, passive: true });
  if (document.readyState === "complete") releaseLater();
  else window.addEventListener("load", releaseLater, { once: true });
  return release;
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
    let release: (() => void) | undefined;
    const restoreSavedPosition = () => {
      const top = savedHomeScroll();
      if (top === null) return;
      release?.();
      release = restoreAndHold(top);
    };

    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) restoreSavedPosition();
    };
    window.addEventListener("pageshow", onPageShow);

    if (navigation?.type === "back_forward") {
      if (!userAlreadyActed()) restoreSavedPosition();
      return () => {
        window.removeEventListener("pageshow", onPageShow);
        release?.();
      };
    }

    const previous = window.history.scrollRestoration;
    window.history.scrollRestoration = "manual";
    window.scrollTo({ top: 0, left: 0, behavior: "instant" });
    return () => {
      window.removeEventListener("pageshow", onPageShow);
      release?.();
      window.history.scrollRestoration = previous;
    };
  }, []);

  return null;
}
