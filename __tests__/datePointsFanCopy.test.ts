// @vitest-environment node
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { buildFanBand } from "@/lib/bunseki/hero/fan";

/*
  2026-12-16、正規化の**最後の写し**（`hero/fan.ts` の `buildFanBand` の中に
  直接書いてあったもの）を消して、葉 `lib/bunseki/datePoints` の
  `cleanSortedPointsUntil` から引くようにした。これで `byDate.set(p.date,
  p.value)` の形は葉 1 つだけになる（`decisionSources.ts` にも似た形が
  あるが、あちらは前年同月を引くための索引で別物）。

  寄せる前の実装が出した 37 通りを sha256 で固定した。前後で同じ値になる
  ことを確かめてある（型検査を通した一時テストで比較）。

  `2024-07-01` は系列に実在して値も入っている日。この日を入れないと
  「`todayJst` の当日を含むか」が検査に掛からない（`2024-06-30` は
  欠測日なので、含めても含めなくても同じ答えになる）。
*/
const sha256 = (v: unknown) =>
  createHash("sha256").update(JSON.stringify(v)).digest("hex");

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

describe("扇形の土台の正規化を寄せても答えは変わらない", () => {
  it("記憶を入れる前の実装と同じ（37 通り）", () => {
    const out: unknown[] = [];
    for (const [seed, n] of [
      [1, 1900],
      [5, 400],
      [9, 30],
    ] as const) {
      const points = mk(seed, n);
      for (const todayJst of ["2026-12-14", "2024-06-30", "2024-07-01"]) {
        for (const kind of ["pct", "diff"] as const) {
          for (const horizonDays of [10, 30]) {
            out.push(buildFanBand({ points, kind, horizonDays, todayJst }));
          }
        }
      }
    }
    out.push(
      buildFanBand({
        points: [],
        kind: "pct",
        horizonDays: 30,
        todayJst: "2026-12-14",
      }),
    );

    /* 空回りしていないこと。37 通りのうち 12 通りは実際に帯が出る
       （残りは標本が足りずに null になる、意図どおりの道）。 */
    expect(out).toHaveLength(37);
    expect(out.filter((x) => x !== null)).toHaveLength(12);

    expect(sha256(out)).toBe(
      "0b52ba68d02d5e2b7547ce6e1f41ae5f8fa80500d6fdbe1bc5fa7d8a741160fc",
    );
  });
});
