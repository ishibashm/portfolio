// @vitest-environment node
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { getMonthDirections, kigakuMonthRange } from "@/lib/kigakuContent";

/*
  2026-12-14、節月の範囲（節入りの前後を 1 日ずつ数えて端を探す。1 回 10ms）を
  年・月・流派ごとに 1 回だけ求めるようにした。**答えが変わっていないこと**を
  ここで固定する。

  記憶を入れる前の実装が出した 2020〜2032 年の 1,716 通り（12 年 × 12 か月 ×
  古典/物理の 2 流派 + 9 星ぶんの方位一覧）を sha256 で固定した。前後で同じ
  値になることを確かめてある（手元の一時スクリプト）。

  判定の規則を**意図して**変えたときは、この値が変わるのが正しい。変えた
  理由をコミットに書いて値を更新する。
*/
const sha256 = (v: unknown) =>
  createHash("sha256").update(JSON.stringify(v)).digest("hex");

describe("節月の範囲を覚えておいても答えは変わらない", () => {
  it("記憶を入れる前の実装と同じ（2020〜2032 年）", () => {
    const out: unknown[] = [];
    for (let year = 2020; year <= 2032; year++) {
      for (let month = 1; month <= 12; month++) {
        for (const system of ["classical", "physical"] as const) {
          out.push(kigakuMonthRange(year, month, system));
        }
        for (let star = 1; star <= 9; star++) {
          out.push(getMonthDirections(year, month, star));
        }
      }
    }
    expect(sha256(out)).toBe(
      "407ed648ece3f8923b87a50e3ff49e82fb60b6a5185acd501c35e9b924b362ce",
    );
  });

  it("流派が違えば別に数える（鍵に流派が入っている）", () => {
    const classical = kigakuMonthRange(2026, 12, "classical");
    const physical = kigakuMonthRange(2026, 12, "physical");
    expect(classical.centerStar).not.toBe(physical.centerStar);
  });

  it("返す Date を書き換えても、覚えてあるものは壊れない", () => {
    const first = kigakuMonthRange(2026, 12);
    const before = first.start.toISOString();
    first.start.setUTCDate(1);
    first.end.setUTCFullYear(1999);
    const second = kigakuMonthRange(2026, 12);
    expect(second.start.toISOString()).toBe(before);
    expect(second.end.getUTCFullYear()).toBe(2027);
    // 毎回ちがう器を返す（同じ器を配ると上の事故が起きる）
    expect(second.start).not.toBe(first.start);
  });

  it("月が違えば別の範囲を返す", () => {
    const dec = kigakuMonthRange(2026, 12);
    const jan = kigakuMonthRange(2027, 1);
    expect(dec.centerStar).not.toBe(jan.centerStar);
    expect(dec.end.getTime()).toBeLessThan(jan.start.getTime());
  });
});
