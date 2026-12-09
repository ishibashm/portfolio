import { describe, expect, it } from "vitest";
import {
  ADR_WINDOW_DAYS,
  countAdvancesDeclines,
  primeAdvanceDecline,
  primeCodesOf,
  type DailyBarRow,
  type MasterRow,
  type TradingDayBars,
} from "@/lib/bunseki/ratio/primeAdvanceDecline";

const bar = (
  Date: string,
  Code: string,
  AdjC: number | null,
  C: number | null = AdjC,
): DailyBarRow => ({ Date, Code, C, AdjC });

const day = (
  date: string,
  rows: [string, number | null][],
): TradingDayBars => ({
  date,
  bars: rows.map(([code, v]) => bar(date, code, v)),
});

const master: MasterRow[] = [
  { Code: "1001", Mkt: "0111" }, // プライム
  { Code: "1002", Mkt: "0111" },
  { Code: "1003", Mkt: "0111" },
  { Code: "2001", Mkt: "0112" }, // スタンダード
  { Code: "3001", Mkt: "0113" }, // グロース
];

function dateOf(i: number): string {
  const t = Date.UTC(2026, 9, 1) + i * 86_400_000;
  return new Date(t).toISOString().slice(0, 10);
}

describe("primeCodesOf", () => {
  it("keeps only market code 0111 (プライム)", () => {
    expect([...primeCodesOf(master)].sort()).toEqual(["1001", "1002", "1003"]);
  });
});

describe("countAdvancesDeclines", () => {
  const codes = primeCodesOf(master);

  it("compares each stock with its previous trading day and skips unchanged from both sides", () => {
    const counts = countAdvancesDeclines(
      [
        day("2026-10-01", [
          ["1001", 100],
          ["1002", 100],
          ["1003", 100],
        ]),
        day("2026-10-02", [
          ["1001", 101],
          ["1002", 99],
          ["1003", 100],
        ]),
      ],
      codes,
    );
    expect(counts).toEqual([
      { date: "2026-10-02", advances: 1, declines: 1, unchanged: 1 },
    ]);
  });

  it("does not count a stock on a day when either close is null (取引なし)", () => {
    const counts = countAdvancesDeclines(
      [
        day("2026-10-01", [
          ["1001", 100],
          ["1002", null],
          ["1003", 100],
        ]),
        day("2026-10-02", [
          ["1001", null],
          ["1002", 120],
          ["1003", 90],
        ]),
        day("2026-10-05", [
          ["1001", 105],
          ["1002", 130],
          ["1003", 95],
        ]),
      ],
      codes,
    );
    // 10/02: 1001 は当日 null、1002 は前日 null → 1003 だけ
    expect(counts[0]).toEqual({
      date: "2026-10-02",
      advances: 0,
      declines: 1,
      unchanged: 0,
    });
    // 10/05: 1001 は前日 null で数えない
    expect(counts[1]).toEqual({
      date: "2026-10-05",
      advances: 2,
      declines: 0,
      unchanged: 0,
    });
  });

  it("ignores stocks outside プライム", () => {
    const counts = countAdvancesDeclines(
      [
        day("2026-10-01", [
          ["2001", 100],
          ["3001", 100],
          ["1001", 100],
        ]),
        day("2026-10-02", [
          ["2001", 200],
          ["3001", 200],
          ["1001", 99],
        ]),
      ],
      codes,
    );
    expect(counts[0]).toMatchObject({ advances: 0, declines: 1 });
  });

  it("uses AdjC so a stock split is not counted as a decline", () => {
    // 1:2 の分割。未調整の C は半値になるが、AdjC は前日を調整済み
    const days: TradingDayBars[] = [
      { date: "2026-10-01", bars: [bar("2026-10-01", "1001", 50, 100)] },
      { date: "2026-10-02", bars: [bar("2026-10-02", "1001", 51, 51)] },
    ];
    expect(countAdvancesDeclines(days, codes)[0]).toMatchObject({
      advances: 1,
      declines: 0,
    });
  });

  it("sorts days by date before comparing", () => {
    const counts = countAdvancesDeclines(
      [day("2026-10-02", [["1001", 110]]), day("2026-10-01", [["1001", 100]])],
      codes,
    );
    expect(counts).toEqual([
      { date: "2026-10-02", advances: 1, declines: 0, unchanged: 0 },
    ]);
  });
});

describe("primeAdvanceDecline", () => {
  /** n 営業日ぶん。day i の各銘柄の上下を pattern で決める */
  function makeDays(
    n: number,
    pattern: (i: number) => [number, number, number],
  ): TradingDayBars[] {
    const prices = [100, 100, 100];
    const out: TradingDayBars[] = [];
    for (let i = 0; i < n; i++) {
      if (i > 0) {
        const step = pattern(i);
        for (let k = 0; k < 3; k++) prices[k] += step[k];
      }
      out.push(
        day(dateOf(i), [
          ["1001", prices[0]],
          ["1002", prices[1]],
          ["1003", prices[2]],
        ]),
      );
    }
    return out;
  }

  it("is the sum of advances over the sum of declines in the last 25 trading days × 100", () => {
    // 毎日 2 上がり 1 下がる（26 営業日 → 比べた日は 25）
    const res = primeAdvanceDecline(
      makeDays(26, () => [1, 1, -1]),
      master,
    );
    expect(res?.latest.date).toBe(dateOf(25));
    expect(res?.latest.value).toBe(((2 * 25) / (1 * 25)) * 100);
    expect(res?.primeCodes).toBe(3);
  });

  it("uses only the last 25 comparisons", () => {
    // 最初の 5 日は全部下がり、その後は 1 上がり 1 下がり 1 変わらず
    const res = primeAdvanceDecline(
      makeDays(31, (i) => (i <= 5 ? [-1, -1, -1] : [1, -1, 0])),
      master,
    );
    // 直近 25 比較（i=6..30）だけ: 上がり 25・下がり 25 → 100
    expect(res?.latest.value).toBe(100);
  });

  it("is null with fewer than 25 comparisons", () => {
    const res = primeAdvanceDecline(
      makeDays(25, () => [1, -1, 0]),
      master,
    );
    expect(res?.counts).toHaveLength(ADR_WINDOW_DAYS - 1);
    expect(res?.latest.value).toBeNull();
  });

  it("is null when there were no declines in the window (割る数が 0)", () => {
    const res = primeAdvanceDecline(
      makeDays(26, () => [1, 1, 0]),
      master,
    );
    expect(res?.latest.value).toBeNull();
  });

  it("returns null when there is nothing to compare", () => {
    expect(primeAdvanceDecline([], master)).toBeNull();
    expect(
      primeAdvanceDecline(
        makeDays(1, () => [0, 0, 0]),
        master,
      ),
    ).toBeNull();
  });
});
