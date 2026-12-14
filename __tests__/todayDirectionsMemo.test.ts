// @vitest-environment node
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { buildTodayDirections, TOKYO_LONGITUDE } from "@/lib/todayDirections";

/*
  2026-12-14、その日の 9 星 × 24 刻の判定を 1 日に 1 回だけ組むようにした
  （訪問ごとに 30ms 払っていた）。覚えておいてよい根拠は、この関数が
  `now` を `jstNoonOf` でその日の正午に丸めたあと、丸めた日付と経度しか
  読まないこと。**答えが変わっていないこと**をここで固定する。

  記憶を入れる前の実装が出した 107 通り（2026-01-01 から 7 日おきに 104 回、
  那覇・稚内・明石の経度を 3 通り）の結果を sha256 で固定した。前後で同じ
  値になることを確かめてある（手元の一時スクリプト）。

  2026-12-14、羅針盤用に各時間帯へ end（終了時刻）を足したため値を更新した。
  end を取り除いて数え直すと従来の値 a1bfc81d…（記憶を入れる前と同じ）に一致する。

  判定の規則を**意図して**変えたときは、この値が変わるのが正しい。変えた
  理由をコミットに書いて値を更新する。
*/
const sha256 = (v: unknown) =>
  createHash("sha256").update(JSON.stringify(v)).digest("hex");

function allCases() {
  const cases: [string, number][] = [];
  for (let i = 0; i < 104; i++) {
    const d = new Date(Date.UTC(2026, 0, 1) + i * 7 * 86400000);
    cases.push([d.toISOString(), TOKYO_LONGITUDE]);
  }
  for (const lon of [127.6809, 141.3469, 135.0]) {
    cases.push(["2026-12-14T03:00:00.000Z", lon]);
  }
  return cases;
}

describe("その日の方位を覚えておいても答えは変わらない", () => {
  it("記憶を入れる前の実装と同じ（107 通り）", () => {
    const out = allCases().map(([iso, lon]) =>
      buildTodayDirections(new Date(iso), lon),
    );
    expect(sha256(out)).toBe(
      "71694cef98aa1d2a5d980632d0aba8db48fe4a66ce445e2ab91a630511ad81f8",
    );
  });

  it("同じ日なら何時に呼んでも同じ（記憶させてよい根拠）", () => {
    const midnight = new Date("2026-12-14T00:00:00+09:00");
    const first = buildTodayDirections(midnight);
    for (const hour of [0, 3, 7, 12, 18, 23]) {
      const at = new Date(midnight.getTime() + hour * 3_600_000);
      expect(sha256(buildTodayDirections(at)), `${hour}時`).toBe(sha256(first));
    }
  });

  it("2 回目は同じ結果を使い回す（組み直さない）", () => {
    const at = new Date("2026-12-20T05:00:00+09:00");
    expect(buildTodayDirections(at)).toBe(buildTodayDirections(at));
    expect(buildTodayDirections(at)).toBe(
      buildTodayDirections(new Date("2026-12-20T21:00:00+09:00")),
    );
  });

  it("日が違えば別の結果を返す", () => {
    const a = buildTodayDirections(new Date("2026-12-20T12:00:00+09:00"));
    const b = buildTodayDirections(new Date("2026-12-21T12:00:00+09:00"));
    expect(a).not.toBe(b);
    expect(a.date).toBe("2026-12-20");
    expect(b.date).toBe("2026-12-21");
    expect(a.tomorrow).toBe(b.date);
  });

  it("経度が違えば別の結果を返す（刻の境目が動く）", () => {
    const at = new Date("2026-12-22T12:00:00+09:00");
    const naha = buildTodayDirections(at, 127.6809);
    const tokyo = buildTodayDirections(at, TOKYO_LONGITUDE);
    expect(naha).not.toBe(tokyo);
    expect(naha.stars[0].hours[0].time).not.toBe(tokyo.stars[0].hours[0].time);
    // 日盤（その日の 9 星）は経度で変わらない
    expect(naha.center).toBe(tokyo.center);
  });
});
