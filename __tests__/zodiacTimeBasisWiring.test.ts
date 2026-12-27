import { describe, expect, it } from "vitest";
import { getCurrentZodiac } from "@/utils/ephemerisEngine";

describe("エンジン側の既定は標準時のまま", () => {
  it("第 3 引数を省いた呼び出しは従来どおり経度を見ない", () => {
    const t = new Date("2026-08-18T14:58:00+09:00");
    const answers = new Set(
      [127.68, 135.0, 145.58].map((lon) => getCurrentZodiac(t, lon).hourZodiac),
    );
    expect(answers.size).toBe(1);
  });
});
