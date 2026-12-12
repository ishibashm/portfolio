import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { buildMonthDays, buildMonthlyCalendar } from "@/lib/monthlyCalendar";

/*
  2026-12-12、/bunseki の負荷を下げるために月の暦を覚えておくようにし、
  日ごとの暦を buildMonthDays に切り出した。

  切り出したあとは buildMonthlyCalendar が buildMonthDays を呼ぶので、
  両者を突き合わせても必ず一致する（空回りする）。そこで、切り出す前の
  実装が出した 2026〜2027 年 24 か月の結果を sha256 で固定した。
  切り出し前後で同じ値になることを確かめてある（1990〜2035 年の 552 か月を
  JSON で突き合わせて差 0。手元の一時スクリプト）。

  暦の規則（六曜・吉日・土用・向く日）を**意図して**変えたときは、
  この値が変わるのが正しい。変えた理由をコミットに書いて値を更新する。
*/
const sha256 = (v: unknown) =>
  createHash("sha256").update(JSON.stringify(v)).digest("hex");

function twoYears() {
  const out = [];
  for (const year of [2026, 2027]) {
    for (let month = 1; month <= 12; month++) out.push({ year, month });
  }
  return out;
}

describe("月の暦を覚えておいても答えは変わらない", () => {
  it("日ごとの暦が切り出す前の実装と同じ（2026〜2027 年）", () => {
    const days = twoYears().map(({ year, month }) =>
      buildMonthDays(year, month),
    );
    expect(sha256(days)).toBe(
      "7deedcf8d75b0e3c746161665b9448aad68005f9f4bf6fe711685672459acbff",
    );
  });

  it("月の暦の全体が切り出す前の実装と同じ（2026〜2027 年）", () => {
    const full = twoYears().map(({ year, month }) =>
      buildMonthlyCalendar(year, month),
    );
    expect(sha256(full)).toBe(
      "6a751bb0182620787210a52b8697ab6b64702c03a70132a59034e36ad76e81f3",
    );
  });

  it("2 回目は同じ結果を使い回す（計算し直さない）", () => {
    expect(buildMonthDays(2028, 2)).toBe(buildMonthDays(2028, 2));
    expect(buildMonthlyCalendar(2028, 2)).toBe(buildMonthlyCalendar(2028, 2));
    expect(buildMonthlyCalendar(2028, 2).days).toBe(buildMonthDays(2028, 2));
  });

  it("月が違えば別の結果を返す", () => {
    const feb = buildMonthDays(2028, 2);
    const mar = buildMonthDays(2028, 3);
    expect(feb).toHaveLength(29); // 2028 年はうるう年
    expect(mar).toHaveLength(31);
    expect(feb[0].date).toBe("2028-02-01");
    expect(mar[0].date).toBe("2028-03-01");
  });
});
