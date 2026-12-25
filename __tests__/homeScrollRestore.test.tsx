import { render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ScrollReset } from "@/components/home/ScrollReset";

/*
 * ホームへ戻ったとき、遅れて差し替わる札の高さぶん位置がずれた不具合の再発防止。
 * jsdom には配置もスクロールアンカーも無いので、「守る間はアンカーを切り、
 * 利用者が触ったらすぐ手を引く」という約束のほうを見る。
 */
const SAVED = 3131;
const anchor = () =>
  document.documentElement.style.getPropertyValue("overflow-anchor");

let scroll: ReturnType<typeof vi.spyOn>;
let frames: Map<number, FrameRequestCallback>;
const runFrames = () => {
  const pending = [...frames.values()];
  frames.clear();
  pending.forEach((callback) => callback(0));
};

function arriveBy(type: NavigationTimingType) {
  vi.spyOn(performance, "getEntriesByType").mockReturnValue([
    { type } as PerformanceNavigationTiming,
  ]);
}

function setGlobal(target: object, key: string, value: unknown) {
  Object.defineProperty(target, key, { value, configurable: true });
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  frames = new Map();
  let id = 0;
  vi.spyOn(window, "requestAnimationFrame").mockImplementation((callback) => {
    frames.set(++id, callback);
    return id;
  });
  vi.spyOn(window, "cancelAnimationFrame").mockImplementation((handle) => {
    frames.delete(handle);
  });
  scroll = vi.spyOn(window, "scrollTo").mockImplementation(() => {});
  setGlobal(document, "readyState", "interactive");
  window.history.scrollRestoration = "manual";
  window.history.replaceState({ __cloudPaletteHomeScrollY: SAVED }, "");
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  Reflect.deleteProperty(document, "readyState");
  Reflect.deleteProperty(navigator, "userActivation");
  setGlobal(window, "scrollY", 0);
  window.history.scrollRestoration = "auto";
  window.history.replaceState({}, "");
});

describe("ホームへ戻ったときの位置の復元", () => {
  it("読み込みが終わって札が差し替わるまで、スクロールアンカーを切っておく", () => {
    arriveBy("back_forward");
    render(<ScrollReset />);
    runFrames();
    expect(scroll).toHaveBeenCalledTimes(2);
    expect(scroll).toHaveBeenLastCalledWith({
      top: SAVED,
      left: 0,
      behavior: "instant",
    });
    expect(anchor()).toBe("none");

    // load の前は、どれだけ待っても解かない（回線が遅いとき）
    vi.advanceTimersByTime(60_000);
    expect(anchor()).toBe("none");

    // React は読み込みの開始から最大 2.3 秒ほど溜めてから差し替える
    window.dispatchEvent(new Event("load"));
    vi.advanceTimersByTime(2_300);
    expect(anchor()).toBe("none");
    vi.advanceTimersByTime(1_000);
    expect(anchor()).toBe("");
  });

  it.each(["wheel", "touchstart", "pointerdown", "keydown"])(
    "利用者の操作（%s）で、すぐ復元をやめる",
    (type) => {
      arriveBy("back_forward");
      render(<ScrollReset />);
      expect(scroll).toHaveBeenCalledTimes(1);
      window.dispatchEvent(new Event(type));
      runFrames();
      expect(scroll).toHaveBeenCalledTimes(1);
      expect(anchor()).toBe("");
    },
  );

  it("復元の前に利用者がもうスクロールしていたら、位置を動かさない", () => {
    arriveBy("back_forward");
    setGlobal(window, "scrollY", 400);
    render(<ScrollReset />);
    runFrames();
    expect(scroll).not.toHaveBeenCalled();
    expect(anchor()).toBe("");
  });

  it("復元の前に利用者がもうタップしていたら、位置を動かさない", () => {
    arriveBy("back_forward");
    setGlobal(navigator, "userActivation", { hasBeenActive: true });
    render(<ScrollReset />);
    runFrames();
    expect(scroll).not.toHaveBeenCalled();
  });

  it("bfcache から戻ったときは、前の操作に関わらず保存した位置へ戻す", () => {
    arriveBy("navigate");
    setGlobal(document, "readyState", "complete");
    setGlobal(navigator, "userActivation", { hasBeenActive: true });
    render(<ScrollReset />);
    scroll.mockClear();
    const event = new Event("pageshow");
    setGlobal(event, "persisted", true);
    window.dispatchEvent(event);
    expect(scroll).toHaveBeenCalledWith({
      top: SAVED,
      left: 0,
      behavior: "instant",
    });
    vi.advanceTimersByTime(3_000);
    expect(anchor()).toBe("");
  });

  it("通常の遷移ではアンカーに触らず先頭へ送る", () => {
    arriveBy("navigate");
    render(<ScrollReset />);
    expect(scroll).toHaveBeenCalledExactlyOnceWith({
      top: 0,
      left: 0,
      behavior: "instant",
    });
    expect(anchor()).toBe("");
  });

  it("途中で離れたら後始末をする", () => {
    arriveBy("back_forward");
    const { unmount } = render(<ScrollReset />);
    unmount();
    runFrames();
    expect(scroll).toHaveBeenCalledTimes(1);
    expect(anchor()).toBe("");
  });
});
