// @vitest-environment node
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { crowdCounterExample } from "@/lib/bunseki/behavior/counterexample";
import { eventWindowAverage } from "@/lib/bunseki/hero/events";

/*
  2026-12-16、正規化の写しをさらに 2 つ消して葉 `lib/bunseki/datePoints` から
  引くようにした。`behavior/counterexample.ts` は字面まで同じ写し、
  `hero/events.ts` は関数の中に直接書いてあったもの。

  寄せる前の実装が出した値を sha256 で固定した。前後で同じ値になることを
  確かめてある（型検査を通した一時テストで比較）。系列と事象日の作り方を
  変えるとこの値も変わるので、下の mk と eventDatesFor を触らないこと。

  **空回り対策。**`eventWindowAverage` は使える事象が 20 件（MIN_EVENT_SAMPLE）
  に満たないと ok:false で帰る。最初の突き合わせでは事象日が 12 件しかなく、
  **全部 ok:false のまま「失敗どうしが一致する」だけの検査**になっていた。
  端と欠測日を避けて 20 件以上拾うようにし、下で ok の件数を先に確かめる。
*/
const sha256 = (v: unknown) =>
  createHash("sha256").update(JSON.stringify(v)).digest("hex");

/** 29 点ごとに NaN を混ぜた合成系列。落とす規則も見るため。 */
function mk(seed: number, n: number) {
  const out: { date: string; value: number }[] = [];
  let v = 100 + seed;
  for (let i = 0; i < n; i++) {
    v += Math.sin((i + seed) / 7) * 0.5;
    out.push({
      date: new Date(Date.UTC(2021, 0, 1) + i * 86400000)
        .toISOString()
        .slice(0, 10),
      value: i % 29 === 0 ? NaN : v,
    });
  }
  return out;
}

/** 端（前後 40 点）と欠測日を避けて 17 点おきに拾う。 */
function eventDatesFor(points: readonly { date: string }[], n: number) {
  return points
    .map((x, i) => ({ x, i }))
    .filter(({ i }) => i > 40 && i < n - 40 && i % 29 !== 0 && i % 17 === 0)
    .map(({ x }) => x.date);
}

const SHAPES = [
  [1, 1900],
  [5, 400],
  [9, 30],
] as const;

describe("残りの写しを寄せても答えは変わらない", () => {
  it("群衆の反例（字面まで同じ写しだった側）", () => {
    const out: unknown[] = [];
    for (const [seed, n] of SHAPES) {
      const p = mk(seed, n);
      for (const windowYears of [1, 5]) {
        for (const tailPct of [10, 25]) {
          out.push(crowdCounterExample(p, { windowYears, tailPct }));
          out.push(
            crowdCounterExample(p, { windowYears, tailPct, horizonMonths: 3 }),
          );
          out.push(
            crowdCounterExample(p, { windowYears, tailPct, horizonWeeks: 4 }),
          );
        }
      }
    }
    out.push(crowdCounterExample([], {}));

    // 空回りしていないこと（12 件は標本が足りている）を先に見る
    expect(
      out.filter(
        (x) => x && typeof x === "object" && "enough" in x && x.enough === true,
      ),
    ).toHaveLength(12);

    expect(sha256(out)).toBe(
      "65a0f253f49a7d8dca0fc55a143d2239a994f6e90836db9142d2a2672dd4802c",
    );
  });

  it("事象前後の平均（関数の中に直接書いてあった側）", () => {
    const out: unknown[] = [];
    for (const [seed, n] of SHAPES) {
      const p = mk(seed, n);
      const eventDates = eventDatesFor(p, n);
      for (const halfWindow of [1, 10, 30]) {
        out.push(eventWindowAverage({ points: p, eventDates, halfWindow }));
      }
      out.push(eventWindowAverage({ points: p, eventDates: [] }));
    }
    out.push(eventWindowAverage({ points: [], eventDates: [] }));

    /* ok:true が 3 件あること。ここが 0 だと、失敗どうしを比べるだけの
       空回りした検査になる（実際に最初そうなっていた）。 */
    expect(
      out.filter(
        (x) => x && typeof x === "object" && "ok" in x && x.ok === true,
      ),
    ).toHaveLength(3);

    expect(sha256(out)).toBe(
      "54467b008766e79cab5742ebac5558cf59a06f0d56b98084f831231f919c61ab",
    );
  });
});
