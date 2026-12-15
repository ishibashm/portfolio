// @vitest-environment node
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { buildAnchor, type AnchorKind } from "@/lib/bunseki/behavior/anchors";
import { buildChartReadingData } from "@/lib/bunseki/chart/reading";

/*
  2026-12-15、`todayJst` より後を落とす正規化の写しを 2 つ消して、葉
  `lib/bunseki/datePoints` の `cleanSortedPointsUntil` から引くようにした。

  この 2 つは `cleanSortedUpTo`・`cleanPointsUpTo` という**別の名前**で
  書かれていたので、関数名で探したときは見つからなかった。実装の形
  （`byDate.set(p.date, p.value)`）で引き直して出てきた。

  寄せる前の実装が出した値を sha256 で固定した。前後で同じ値になることを
  確かめてある（型検査を通した一時テストで比較。`npx tsx` は型を見ないので
  引数を間違えても気付けず、#2004 で実際に空回りの検査を書いた）。

  系列の作り方を変えるとこの値も変わるので、下の mk を触らないこと。
*/
const sha256 = (v: unknown) =>
  createHash("sha256").update(JSON.stringify(v)).digest("hex");

/** 29 点ごとに NaN を混ぜた合成系列。落とす規則も境界も見るため。 */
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

/* 2024-06-30 は系列では NaN の日、2024-07-01 は値の入っている日。
   後者を入れないと「当日を含むか（<= か < か）」が検査に掛からない。 */
const DAYS = ["2026-12-14", "2024-06-30", "2024-07-01"] as const;
const KINDS: readonly AnchorKind[] = [
  "usdjpy",
  "us10y",
  "jp10y",
  "cot-jpy",
  "watcher",
];

describe("todayJst で切る正規化を寄せても答えは変わらない", () => {
  it("1 年前との比較（anchors）", () => {
    const out: unknown[] = [];
    for (const [seed, n] of [
      [1, 1900],
      [5, 400],
      [9, 30],
    ] as const) {
      for (const todayJst of DAYS) {
        for (const kind of KINDS) {
          out.push(buildAnchor({ points: mk(seed, n), todayJst, kind }));
        }
      }
    }
    out.push(
      buildAnchor({ points: [], todayJst: "2026-12-14", kind: "usdjpy" }),
    );

    // 空回りしていないこと（46 件は言葉が入っている）を先に見る
    expect(
      out.filter(
        (x) => x && typeof x === "object" && "word" in x && x.word !== "",
      ),
    ).toHaveLength(46);

    expect(sha256(out)).toBe(
      "a3f0082239ce06a6ce8a9dfb85a1144b9e476ecd749078ff0e94a911aed4b6dd",
    );
  });

  it("チャートの読み（reading。1 回の表示で 5 系列を通す側）", () => {
    const out: unknown[] = [];
    for (const [seed, n] of [
      [1, 1900],
      [5, 400],
    ] as const) {
      for (const todayJst of DAYS) {
        for (const tf of ["d", "w", "m", "y"] as const) {
          out.push(
            buildChartReadingData({
              todayJst,
              tf,
              city: "東京",
              watcherRegionLabel: "南関東",
              usdjpy: mk(seed, n),
              us10y: mk(seed + 1, n),
              jp10y: mk(seed + 2, n),
              cotJpy: mk(seed + 3, Math.min(n, 300)),
              watcherPoints: mk(seed + 4, Math.min(n, 200)),
            }),
          );
        }
      }
    }
    // 系列をひとつも渡さない道も通す
    out.push(
      buildChartReadingData({
        todayJst: "2026-12-14",
        tf: "d",
        city: "東京",
        watcherRegionLabel: "南関東",
      }),
    );

    expect(out).toHaveLength(25);
    expect(sha256(out)).toBe(
      "2d2a94e04a9ab9d584dce19aa00b75b1a942109f3f666ee124730eff88f3e499",
    );
  });
});
