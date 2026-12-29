import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import {
  ACCOUNT_CLEARED_KEY,
  markAccountCleared,
  watchAccountCleared,
} from "@/lib/accountCleared";
import { clearLocalAccountData, deleteAccountData } from "@/lib/accountData";
import { writeLocalSettings } from "@/lib/userSettings";

/**
 * 一括削除のあと、開いたままの別のタブが古い値を書き戻さないこと。
 * 実際の読み直しと書き戻しは、実ブラウザで確かめている。
 */
describe("別のタブの一括削除", () => {
  const discard = vi.fn();
  let stop: () => void;

  beforeEach(() => {
    localStorage.clear();
    discard.mockReset();
    window.history.replaceState(null, "", "/");
    stop = watchAccountCleared(discard);
  });
  afterEach(() => stop());

  /** 別のタブが一括削除した */
  function clearedElsewhere(mark = "other-tab") {
    localStorage.setItem(ACCOUNT_CLEARED_KEY, mark);
  }

  it.each([
    ["storage", () => window.dispatchEvent(new Event("storage"))],
    ["戻るでの復元", () => window.dispatchEvent(new Event("pageshow"))],
    [
      "タブの切り替え",
      () => document.dispatchEvent(new Event("visibilitychange")),
    ],
  ])("%s で気付き、1 回だけ読み直す", (_name, notice) => {
    notice();
    expect(discard).not.toHaveBeenCalled();
    clearedElsewhere();
    notice();
    notice();
    expect(discard).toHaveBeenCalledTimes(1);
  });

  it("一括削除をしていなければ、ほかのタブの保存や消去では読み直さない", () => {
    writeLocalSettings({ birth_date: "1990-01-02" });
    window.dispatchEvent(new Event("storage"));
    localStorage.clear();
    window.dispatchEvent(new Event("storage"));
    expect(discard).not.toHaveBeenCalled();
  });

  it("前に一括削除したことがあるだけでは読み直さない", () => {
    stop();
    clearedElsewhere("old");
    stop = watchAccountCleared(discard);
    window.dispatchEvent(new Event("pageshow"));
    expect(discard).not.toHaveBeenCalled();
  });

  it("消したタブ自身は読み直さない（結果の文を残す）", () => {
    markAccountCleared();
    document.dispatchEvent(new Event("visibilitychange"));
    expect(discard).not.toHaveBeenCalled();
  });

  it("書きかけの問い合わせは消さず、ほかのページに移ってから読み直す", () => {
    window.history.replaceState(null, "", "/contact");
    clearedElsewhere();
    window.dispatchEvent(new Event("storage"));
    expect(discard).not.toHaveBeenCalled();
    window.history.replaceState(null, "", "/profile");
    document.dispatchEvent(new Event("visibilitychange"));
    expect(discard).toHaveBeenCalledTimes(1);
  });

  it("値を消し終えてから知らせる。失敗したら知らせない", async () => {
    const removed: string[] = [];
    clearLocalAccountData({
      removeItem: (key) => {
        expect(localStorage.getItem(ACCOUNT_CLEARED_KEY)).toBeNull();
        removed.push(key);
      },
    });
    expect(removed.length).toBeGreaterThan(20);
    const mark = localStorage.getItem(ACCOUNT_CLEARED_KEY);
    expect(mark).not.toBeNull();

    const failing = vi.fn(async () => new Response("{}", { status: 500 }));
    expect(await deleteAccountData(failing, localStorage)).toBe("failed");
    expect(localStorage.getItem(ACCOUNT_CLEARED_KEY)).toBe(mark);
  });

  it("すべてのページで見張る", () => {
    expect(readFileSync("src/app/layout.tsx", "utf8")).toContain(
      "<AccountClearedWatcher />",
    );
  });
});
