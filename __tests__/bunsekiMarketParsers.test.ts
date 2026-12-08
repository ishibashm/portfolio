import fs from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import {
  decodeShiftJis,
  mergeObs,
  mofEraDateToIso,
  parseCftcJson,
  parseFedDdpCsv,
  parseMofJgbCsv,
} from "@/lib/bunseki/marketParsers";
import {
  buildSparkline,
  changeSummary,
  formatPlain,
  formatSigned,
  formatValue,
  lastN,
  signOf,
} from "@/lib/bunseki/marketStats";

const FIXTURES_DIR = path.join(__dirname, "fixtures", "bunseki");

function readFixtureText(name: string): string {
  return fs.readFileSync(path.join(FIXTURES_DIR, name), "utf8");
}

function readFixtureArrayBuffer(name: string): ArrayBuffer {
  const buf = fs.readFileSync(path.join(FIXTURES_DIR, name));
  return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
}

describe("marketParsers", () => {
  it("parses Fed H.10 CSV ascending, skips ND, and matches last observation", () => {
    const text = readFixtureText("fed-h10.csv");
    const obs = parseFedDdpCsv(text, "H10/H10/RXI_N.B.JA");
    expect(obs.length).toBeGreaterThan(50);
    for (let i = 1; i < obs.length; i++) {
      expect(obs[i].date > obs[i - 1].date).toBe(true);
    }
    expect(obs.find((o) => o.date === "2026-09-07")).toBeUndefined();
    expect(obs[obs.length - 1]).toEqual({ date: "2026-11-23", value: 159.28 });
  });

  it("parses Fed H.15 CSV 10y ascending and matches last observation", () => {
    const text = readFixtureText("fed-h15.csv");
    const obs = parseFedDdpCsv(text, "H15/H15/RIFLGFCY10_N.B");
    expect(obs.length).toBeGreaterThan(50);
    expect(obs[obs.length - 1]).toEqual({ date: "2026-12-03", value: 5.08 });
  });

  it("throws if Fed uniqueId column is missing", () => {
    const text = readFixtureText("fed-h10.csv");
    expect(() => parseFedDdpCsv(text, "H10/H10/NONEXISTENT")).toThrow();
  });

  it("converts MOF era dates to ISO YYYY-MM-DD", () => {
    expect(mofEraDateToIso("R8.12.1")).toBe("2026-12-01");
    expect(mofEraDateToIso("H31.4.30")).toBe("2019-04-30");
    expect(mofEraDateToIso("S49.9.24")).toBe("1974-09-24");
    expect(mofEraDateToIso("T15.12.25")).toBe("1926-12-25");
    expect(mofEraDateToIso("令和8年12月1日")).toBeNull();
    expect(mofEraDateToIso("R8.2.30")).toBeNull();
    expect(mofEraDateToIso("X1.1.1")).toBeNull();
  });

  it("decodes Shift_JIS MOF fixtures and merges history with current month", () => {
    const histText = decodeShiftJis(readFixtureArrayBuffer("mof-jgbcm.csv"));
    const curText = decodeShiftJis(
      readFixtureArrayBuffer("mof-jgbcm-current.csv"),
    );

    const hist = parseMofJgbCsv(histText, "10年");
    const cur = parseMofJgbCsv(curText, "10年");
    expect(hist[hist.length - 1]).toEqual({ date: "2026-11-30", value: 2.71 });
    expect(cur[0]).toEqual({ date: "2026-12-01", value: 2.724 });

    const merged = mergeObs(hist, cur);
    expect(merged.find((o) => o.date === "2026-12-01")?.value).toBe(2.724);
    expect(merged[merged.length - 1]).toEqual({
      date: "2026-12-03",
      value: 2.81,
    });
  });

  it("throws if MOF header or tenor column is missing", () => {
    const histText = decodeShiftJis(readFixtureArrayBuffer("mof-jgbcm.csv"));
    expect(() => parseMofJgbCsv(histText, "99年")).toThrow();
    expect(() =>
      parseMofJgbCsv("no header here\nR8.1.1,1.0", "10年"),
    ).toThrow();
  });

  it("merges observations with b winning on conflict and ascending order", () => {
    const a = [
      { date: "2026-01-02", value: 1 },
      { date: "2026-01-01", value: 2 },
    ];
    const b = [
      { date: "2026-01-02", value: 9 },
      { date: "2026-01-03", value: 3 },
    ];
    expect(mergeObs(a, b)).toEqual([
      { date: "2026-01-01", value: 2 },
      { date: "2026-01-02", value: 9 },
      { date: "2026-01-03", value: 3 },
    ]);
  });

  it("parses CFTC JSON into 3 ascending contract series and throws on non-array", () => {
    const raw: unknown = JSON.parse(readFixtureText("cftc.json"));
    const parsed = parseCftcJson(raw);
    for (const code of ["1170E1", "13874A", "097741"] as const) {
      expect(parsed[code].length).toBeGreaterThan(156);
      for (let i = 1; i < parsed[code].length; i++) {
        expect(parsed[code][i].date > parsed[code][i - 1].date).toBe(true);
      }
    }
    expect(() => parseCftcJson({ not: "an array" })).toThrow();
  });
});

describe("marketStats", () => {
  it("computes changeSummary and handles zero previous value", () => {
    expect(changeSummary([])).toBeNull();
    expect(changeSummary([{ date: "2026-01-01", value: 100 }])).toBeNull();

    const s = changeSummary([
      { date: "2026-01-01", value: 100 },
      { date: "2026-01-02", value: 105 },
    ]);
    expect(s).toEqual({
      previous: { date: "2026-01-01", value: 100 },
      latest: { date: "2026-01-02", value: 105 },
      diff: 5,
      pct: 5,
    });

    const zeroPrev = changeSummary([
      { date: "2026-01-01", value: 0 },
      { date: "2026-01-02", value: 2 },
    ]);
    expect(zeroPrev?.pct).toBeNull();
  });

  it("formats signed numbers, values, signOf, and lastN", () => {
    expect(formatSigned(1.234, 2)).toBe("＋1.23");
    expect(formatSigned(-0.4, 2)).toBe("−0.40");
    expect(formatSigned(0.0001, 2)).toBe("±0.00");
    expect(formatValue(1234.5, 2)).toBe("1,234.50");
    expect(formatPlain(1234.5, 2)).toBe("1,234.50");
    expect(formatPlain(-11.2, 1)).toBe("−11.2");
    expect(formatPlain(-1234.5, 2)).toBe("−1,234.50");
    expect(formatPlain(-0.0001, 2)).toBe("0.00");
    expect(signOf(0.5)).toBe("up");
    expect(signOf(-0.5)).toBe("down");
    expect(signOf(1e-12)).toBe("flat");
    expect(lastN([1, 2, 3, 4], 2)).toEqual([3, 4]);
  });

  it("builds sparkline with inverted y, baseline = first obs, and in-domain bands only", () => {
    expect(
      buildSparkline([{ date: "2026-01-01", value: 100 }], {
        width: 100,
        height: 40,
      }),
    ).toBeNull();

    const spark = buildSparkline(
      [
        { date: "2026-01-01", value: 100 },
        { date: "2026-01-02", value: 101.5 },
        { date: "2026-01-03", value: 99.5 },
      ],
      {
        width: 100,
        height: 40,
        band: { kind: "pct", steps: [1, 5] },
      },
    );
    expect(spark).not.toBeNull();
    if (!spark) return;

    expect(spark.baseline.value).toBe(100);
    expect(spark.first.y).toBeCloseTo(spark.baseline.y, 6);
    // Higher value (101.5) must have smaller SVG y than lower value (99.5)
    expect(spark.last.y).toBeGreaterThan(spark.first.y);
    // +1% (101) is inside domain; +5% (105) and -5% (95) are outside domain
    expect(spark.bands.map((b) => b.label)).toContain("＋1%");
    expect(spark.bands.map((b) => b.label)).not.toContain("＋5%");
    expect(spark.bands.map((b) => b.label)).not.toContain("−5%");
    expect(spark.path.startsWith("M ")).toBe(true);
  });
});
