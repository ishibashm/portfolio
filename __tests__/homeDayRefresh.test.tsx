import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  HOME_REFRESH_DELAYS_MS,
  HomeDayRefresh,
} from "@/components/home/HomeDayRefresh";
import { digestRevalidateSeconds } from "@/lib/home/todayDigest";

const { router } = vi.hoisted(() => ({ router: { refresh: vi.fn() } }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));

describe("控えの期限は日本時間の 0 時を越えない", () => {
  it.each([
    ["2026-12-28T12:00:00", 300],
    ["2026-12-28T23:55:00", 300],
    ["2026-12-28T23:58:30", 90],
    ["2026-12-28T23:59:59.500", 1],
    ["2026-12-29T00:00:00", 300],
  ])("%s に作った控えは %i 秒", (jst, seconds) => {
    expect(digestRevalidateSeconds(new Date(`${jst}+09:00`))).toBe(seconds);
  });
});

let serverOffset = 0;
let online = true;
const fetchMock = vi.fn(async () => {
  if (!online) throw new TypeError("offline");
  return new Response("{}", {
    headers: { date: new Date(Date.now() + serverOffset).toUTCString() },
  });
});
let visibility: DocumentVisibilityState = "visible";

const at = (jst: string) => vi.setSystemTime(new Date(`${jst}+09:00`));
const pass = (ms: number) =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
const HOUR = 3_600_000;

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("fetch", fetchMock);
  vi.spyOn(document, "visibilityState", "get").mockImplementation(
    () => visibility,
  );
  window.sessionStorage.clear();
  serverOffset = 0;
  online = true;
  visibility = "visible";
  router.refresh.mockClear();
  fetchMock.mockClear();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("前の日に作られたホームを今日の内容へ取り直す", () => {
  it("日付が合っていれば、通信も取り直しも表示もしない", async () => {
    at("2026-12-28T09:00:00");
    const { container } = render(<HomeDayRefresh renderedOn="2026-12-28" />);
    await pass(10 * HOUR);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(router.refresh).not.toHaveBeenCalled();
    expect(container.innerHTML).toBe("");
  });

  // UTC ではまだ 28 日。端末の時差ではなく日本時間の日付で比べる
  it("日本時間で日付が違えば取り直し、今日の内容が届いたら止まる", async () => {
    at("2026-12-29T00:30:00");
    const view = render(<HomeDayRefresh renderedOn="2026-12-28" />);
    await pass(0);
    expect(screen.getByRole("status").textContent).toContain("12月28日の内容");
    await pass(HOME_REFRESH_DELAYS_MS[0]);
    expect(router.refresh).toHaveBeenCalledTimes(1);
    view.rerender(<HomeDayRefresh renderedOn="2026-12-29" />);
    expect(screen.queryByRole("status")).toBeNull();
    await pass(10 * HOUR);
    expect(router.refresh).toHaveBeenCalledTimes(1);
  });

  it("取り直しても古いままなら、決めた回数で止まる", async () => {
    at("2026-12-29T09:00:00");
    const view = render(<HomeDayRefresh renderedOn="2026-12-28" />);
    await pass(HOUR);
    const max = HOME_REFRESH_DELAYS_MS.length;
    expect(router.refresh).toHaveBeenCalledTimes(max);
    expect(screen.getByRole("button", { name: "読み直す" })).toBeTruthy();
    // 読み直しても、画面を出し入れしても、数え直さない
    view.unmount();
    render(<HomeDayRefresh renderedOn="2026-12-28" />);
    document.dispatchEvent(new Event("visibilitychange"));
    await pass(HOUR);
    expect(router.refresh).toHaveBeenCalledTimes(max);
  });

  it("開いたまま 0 時を過ぎたら取り直す", async () => {
    at("2026-12-28T23:59:00");
    render(<HomeDayRefresh renderedOn="2026-12-28" />);
    await pass(59_000);
    expect(fetchMock).not.toHaveBeenCalled();
    // 0 時から 2〜22 秒ずらして動き、取り直しはその 2.5 秒後
    await pass(1_000 + 22_000 + HOME_REFRESH_DELAYS_MS[0]);
    expect(router.refresh).toHaveBeenCalled();
  });

  it("裏にある間は取り直さず、見えたときに取り直す", async () => {
    at("2026-12-28T23:59:00");
    render(<HomeDayRefresh renderedOn="2026-12-28" />);
    visibility = "hidden";
    await pass(8 * HOUR);
    expect(fetchMock).not.toHaveBeenCalled();
    visibility = "visible";
    document.dispatchEvent(new Event("visibilitychange"));
    await pass(HOME_REFRESH_DELAYS_MS[0]);
    expect(router.refresh).toHaveBeenCalledTimes(1);
  });

  it("端末の時計だけが進んでいるときは、確かめるだけで取り直さない", async () => {
    at("2026-12-30T09:00:00");
    serverOffset = -48 * HOUR;
    const { container } = render(<HomeDayRefresh renderedOn="2026-12-28" />);
    await pass(10 * HOUR);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(router.refresh).not.toHaveBeenCalled();
    expect(container.innerHTML).toBe("");
  });

  it("通信できないときは画面を触らず、回数にも上限がある", async () => {
    at("2026-12-29T09:00:00");
    online = false;
    render(<HomeDayRefresh renderedOn="2026-12-28" />);
    await pass(HOUR);
    expect(fetchMock).toHaveBeenCalledTimes(HOME_REFRESH_DELAYS_MS.length);
    expect(router.refresh).not.toHaveBeenCalled();
  });
});
