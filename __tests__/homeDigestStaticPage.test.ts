import { afterEach, describe, expect, it, vi } from "vitest";

const cacheSpy = vi.hoisted(() => vi.fn());
vi.mock("next/cache", () => ({ unstable_cache: cacheSpy }));

import { getHomeDigestWithin } from "@/lib/home/todayDigest";

/**
 * 指標の取得は no-store の fetch なので、頁から直に呼ぶとホームが
 * 毎回の動的描画に落ちる。頁の入口が Next のキャッシュを通ることを見張る。
 */
describe("ホームの指標は Next のキャッシュ越しに読む", () => {
  afterEach(() => {
    vi.useRealTimers();
    cacheSpy.mockReset();
  });

  it("県と日本時間の日付を鍵にし、5 分で作り直す", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const digest = { prefCode: 27 };
    cacheSpy.mockReturnValue(async () => digest);

    // 日本時間ではもう 12 月 15 日
    vi.setSystemTime(new Date("2026-12-14T15:30:00Z"));
    expect(await getHomeDigestWithin(27, 1000)).toBe(digest);

    const [, key, options] = cacheSpy.mock.calls[0];
    expect(key).toEqual(["home-digest", "27", "2026-12-15"]);
    expect(options).toEqual({ revalidate: 300 });
  });

  it("キャッシュの側が失敗しても、頁は落とさず null を返す", async () => {
    cacheSpy.mockReturnValue(async () => {
      throw new Error("cache");
    });
    expect(await getHomeDigestWithin(13, 1000)).toBeNull();
  });
});
