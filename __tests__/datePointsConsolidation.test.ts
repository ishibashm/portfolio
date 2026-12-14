// @vitest-environment node
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { crowdMood, type CrowdMoodInput } from "@/lib/bunseki/behavior/crowd";
import {
  regimeWords,
  sma,
  smaSlopeWord,
  volatilityWord,
} from "@/lib/bunseki/hero/stats";

/*
  2026-12-14、系列の正規化の写しを `lib/bunseki/datePoints` の 1 つに寄せた。
  `hero/stats.ts` は字面まで同じ写し、`behavior/crowd.ts` は todayJst で切る
  変種だった（#2003 で置き場を作り、ここで 2 か所を寄せる）。

  **答えが変わっていないこと**をここで固定する。寄せる前の実装が出した値を
  sha256 で固定した。前後で同じ値になることを確かめてある（手元の一時
  スクリプト）。系列の作り方を変えるとこの値も変わるので、下の mk を
  触らないこと。

  crowd 側は「切るのは正規化のあと」が肝。先に filter で新しい配列を作ると
  datePoints 側の記憶（鍵は配列そのもの）が毎回外れるので、順序を逆にしない。
*/
const sha256 = (v: unknown) =>
  createHash("sha256").update(JSON.stringify(v)).digest("hex");

/** 検査用の合成系列。29 点ごとに NaN を混ぜて、落とす規則も見る。 */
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

const SHAPES = [
  [1, 1900],
  [5, 400],
  [9, 30],
] as const;

describe("正規化を寄せても答えは変わらない", () => {
  it("群衆の気分（todayJst で切る変種だった側）", () => {
    const inputs: CrowdMoodInput[] = [];
    for (const [seed, n] of SHAPES) {
      /* 2024-07-01 は系列に実在して値も入っている日。この日を入れないと
         「todayJst の当日を含むか（<= か < か）」が検査に掛からない。
         最初 2024-06-30 だけを置いていたが、その日はちょうど NaN の点で、
         どちらでも落ちるので変異を素通りさせた。 */
      for (const todayJst of [
        "2026-12-14",
        "2024-06-30",
        "2024-07-01",
        undefined,
      ]) {
        for (const windowYears of [1, 5]) {
          for (const tailPct of [10, 25]) {
            inputs.push({
              cot: mk(seed, n),
              watcher: mk(seed + 2, n),
              todayJst,
              windowYears,
              tailPct,
            });
          }
        }
      }
    }
    // 点が無い・未定義・片方だけ、の道も通す
    inputs.push({}, { cot: [], watcher: [] }, { cot: mk(1, 1900) });

    const out = inputs.map((input) => crowdMood(input));

    /* **空回りしていないことを先に確かめる。**最初にこの検査を書いたとき、
       存在しない `points` という欄を渡していたので両系列とも null になり、
       「空の結果どうしが一致する」だけの検査になっていた（tsx は型を見ない
       ので気付けず、`npx tsc --noEmit` が教えた）。 */
    expect(out.flatMap((r) => r.items)).toHaveLength(41);
    expect(out.filter((r) => r.active)).toHaveLength(22);

    expect(sha256(out)).toBe(
      "def3c8e4b84aaa5b6b4f491d64a9171f1a66e9b61f1864eed16e37958c7a9222",
    );
  });

  it("移動平均・傾き・振れ幅・調子（字面まで同じ写しだった側）", () => {
    const out: unknown[] = [];
    for (const [seed, n] of SHAPES) {
      const p = mk(seed, n);
      for (const k of [5, 25, 200]) out.push(sma(p, k));
      out.push(
        smaSlopeWord(p, 25),
        volatilityWord(p, 20, "pct"),
        volatilityWord(p, 20, "diff"),
        regimeWords(p, "pct"),
        regimeWords(p, "diff"),
      );
    }

    /* ここも空回りの確認。24 件のうち 18 件が中身つき（残り 6 件は 30 点の
       系列で 200 本平均などが出せず null になる、意図どおりの道）。 */
    const withContent = out.filter(
      (x) => x !== null && (!Array.isArray(x) || x.length > 0),
    );
    expect(withContent).toHaveLength(18);

    expect(sha256(out)).toBe(
      "89446306ccb9054b5573d6c0c8659b14dd96562dbebb4b53dd185a932ad6d27b",
    );
  });
});
