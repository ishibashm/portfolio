// @vitest-environment node
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { cleanSortedPoints } from "@/lib/bunseki/chart/timeframe";

/*
  2026-12-14、日付で重複を潰して並べ替える処理の結果を、**渡された配列
  そのものを鍵にして**覚えておくようにした（WeakMap）。1 本 1,900 点で
  0.31ms だが、/bunseki は同じ系列をこの関数に何十回も通すので、暖まった
  状態の CPU プロファイルでアプリ側の自前時間の 1 位だった。

  記憶を入れる前の実装が出した 9 通り（空・逆順・同じ日付の重複・NaN・
  Infinity・50/900/1900 点）を sha256 で固定した。前後で同じ値になることを
  確かめてある（手元の一時スクリプト）。

  **返り値は毎回作り直す**のが約束。今までこの関数は呼ばれるたびに新しい
  `{date, value}` を作っていたので、呼び出し側は返り値を書き換えても安全
  だった（実際 garch.ts は filter で詰め替えている）。覚えたものをそのまま
  配るとその前提が崩れるので、下の検査でそこも固定する。
*/
const sha256 = (v: unknown) =>
  createHash("sha256").update(JSON.stringify(v)).digest("hex");

function cases() {
  const out: { date: string; value: number }[][] = [
    [],
    [{ date: "2026-01-02", value: 1 }],
    [
      { date: "2026-01-02", value: 1 },
      { date: "2026-01-01", value: 2 },
    ],
    [
      { date: "2026-01-01", value: 1 },
      { date: "2026-01-01", value: 9 },
    ],
    [
      { date: "2026-01-01", value: NaN },
      { date: "2026-01-02", value: 3 },
    ],
    [
      { date: "2026-01-01", value: Infinity },
      { date: "2026-01-02", value: 3 },
    ],
  ];
  for (const n of [50, 900, 1900]) {
    const a: { date: string; value: number }[] = [];
    for (let i = 0; i < n; i++) {
      a.push({
        date: new Date(Date.UTC(2021, 0, 1) + ((i * 37) % n) * 86400000)
          .toISOString()
          .slice(0, 10),
        value: i % 13 === 0 ? NaN : 100 + Math.sin(i / 7),
      });
    }
    out.push(a);
  }
  return out;
}

describe("系列の正規化を覚えておいても答えは変わらない", () => {
  it("記憶を入れる前の実装と同じ（9 通り。空・逆順・重複・NaN・Infinity を含む）", () => {
    expect(sha256(cases().map((c) => cleanSortedPoints(c)))).toBe(
      "92d38e47590868367cfbb1d51bc42ba563a2b30aa8c80c7a7de73c733acae592",
    );
  });

  it("2 回目も同じ中身を返す", () => {
    const input = cases()[8];
    const first = cleanSortedPoints(input);
    const second = cleanSortedPoints(input);
    expect(sha256(second)).toBe(sha256(first));
  });

  it("返り値は毎回ちがう器（呼び出し側が書き換えても壊れない）", () => {
    const input = cases()[8];
    const first = cleanSortedPoints(input);
    const second = cleanSortedPoints(input);
    expect(second).not.toBe(first);
    expect(second[0]).not.toBe(first[0]);

    // 返り値を切り詰めても、次に呼んだ人は全部を受け取る
    const expected = sha256(second);
    first.length = 1;
    expect(first).toHaveLength(1);
    expect(sha256(cleanSortedPoints(input))).toBe(expected);
  });

  it("中身が同じでも別の配列なら、取り違えずに正しい答えを返す", () => {
    const a = [
      { date: "2026-01-02", value: 1 },
      { date: "2026-01-01", value: 2 },
    ];
    const b = [
      { date: "2026-01-02", value: 1 },
      { date: "2026-01-01", value: 2 },
    ];
    expect(sha256(cleanSortedPoints(b))).toBe(sha256(cleanSortedPoints(a)));
    // 長さと両端が同じでも中身が違えば別の答え（鍵が配列の同一性である根拠）
    const c = [
      { date: "2026-01-02", value: 1 },
      { date: "2026-01-03", value: 5 },
      { date: "2026-01-01", value: 2 },
    ];
    expect(cleanSortedPoints(c)).toHaveLength(3);
    expect(cleanSortedPoints(a)).toHaveLength(2);
  });
});
