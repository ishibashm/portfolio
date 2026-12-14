// @vitest-environment node
import { createHash } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import {
  __resetAdvancedMemoForTests,
  selectDailyFan,
} from "@/lib/bunseki/advanced";

/*
  2026-12-14、`selectDailyFan` の結果そのものを覚えておくようにした。

  この関数の中では GARCH の扇形だけが覚えられていて、経験分位の扇形
  （buildFanBand）は**毎回計算し直していた**。実測で 1 回 11.7ms、
  系列の数だけ掛かる（/bunseki は日足を複数本描く）。鍵は GARCH 側が
  使っていたものと同じで、中は正規化した系列と鍵の材料だけで決まる。

  記憶を入れる前の実装が出した 18 通り（3 系列 × pct/diff × 期間 3 つ）を
  sha256 で固定した。前後で同じ値になることを確かめてある（手元の一時
  スクリプト）。**系列の作り方を変えるとこの値も変わる**ので、下の mk を
  触らないこと。

  扇形の規則を**意図して**変えたときは、この値が変わるのが正しい。
*/
const sha256 = (v: unknown) =>
  createHash("sha256").update(JSON.stringify(v)).digest("hex");

/** 検査用の合成系列。実装の都合ではなく、この検査の固定値のためのもの。 */
function mk(seed: number, n: number) {
  const out: { date: string; value: number }[] = [];
  let v = 100 + seed;
  for (let i = 0; i < n; i++) {
    v += Math.sin((i + seed) / 7) * 0.5 + Math.cos(i / 23) * 0.2;
    out.push({
      date: new Date(Date.UTC(2021, 0, 1) + i * 86400000)
        .toISOString()
        .slice(0, 10),
      value: v,
    });
  }
  return out;
}

const SERIES = [
  ["usdjpy", 1, 1900],
  ["us10y", 7, 1200],
  ["wti", 3, 900],
] as const;

const TODAY = "2026-12-14";

beforeEach(() => {
  __resetAdvancedMemoForTests();
});

describe("扇形の選択を覚えておいても答えは変わらない", () => {
  it("記憶を入れる前の実装と同じ（18 通り）", () => {
    const out: unknown[] = [];
    for (const [id, seed, n] of SERIES) {
      for (const kind of ["pct", "diff"] as const) {
        for (const horizonDays of [10, 30, 90]) {
          out.push(
            selectDailyFan({
              id,
              points: mk(seed, n),
              kind,
              horizonDays,
              todayJst: TODAY,
            }),
          );
        }
      }
    }
    expect(sha256(out)).toBe(
      "0a7b7f905515475e33915d39db039ad7c41f244ea8b5ec80522e3bafd303cc1d",
    );
  });

  it("2 回目は同じ結果を使い回す（扇形を組み直さない）", () => {
    const points = mk(1, 1900);
    const args = {
      id: "usdjpy",
      points,
      kind: "pct" as const,
      horizonDays: 30,
      todayJst: TODAY,
    };
    const first = selectDailyFan(args);
    expect(selectDailyFan(args)).toBe(first);
    // 同じ中身を別の配列で渡しても、鍵が同じなので使い回す
    expect(selectDailyFan({ ...args, points: [...points] })).toBe(first);
  });

  it("期間・種別・系列が違えば別に計算する", () => {
    const points = mk(1, 1900);
    const base = {
      id: "usdjpy",
      points,
      kind: "pct" as const,
      horizonDays: 30,
      todayJst: TODAY,
    };
    const a = selectDailyFan(base);
    expect(selectDailyFan({ ...base, horizonDays: 90 })).not.toBe(a);
    expect(selectDailyFan({ ...base, kind: "diff" })).not.toBe(a);
    expect(selectDailyFan({ ...base, id: "us10y" })).not.toBe(a);
  });

  it("記憶を消すと組み直す（テスト用の初期化が新しい記憶も消す）", () => {
    const args = {
      id: "usdjpy",
      points: mk(1, 1900),
      kind: "pct" as const,
      horizonDays: 30,
      todayJst: TODAY,
    };
    const first = selectDailyFan(args);
    __resetAdvancedMemoForTests();
    const after = selectDailyFan(args);
    expect(after).not.toBe(first);
    expect(sha256(after)).toBe(sha256(first));
  });
});
