import fs from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { parseFedDdpCsv } from "@/lib/bunseki/marketParsers";
import type { Obs } from "@/lib/bunseki/marketTypes";
import {
  monthlySeasonality,
  turnOfMonthStats,
} from "@/lib/bunseki/seasonalStats";

const FIXTURES_DIR = path.join(__dirname, "fixtures", "bunseki");

function loadHistoryFixture(): Obs[] {
  const csv = fs.readFileSync(
    path.join(FIXTURES_DIR, "fed-h10-history-jpy.csv"),
    "utf8",
  );
  return parseFedDdpCsv(csv, "H10/H10/RXI_N.B.JA");
}

describe("seasonalStats", () => {
  it("reproduces golden monthlySeasonality values from the FRB H.10 history fixture", () => {
    const obs = loadHistoryFixture();
    expect(obs).toHaveLength(5275);

    const res = monthlySeasonality(obs, 20);
    expect(res).not.toBeNull();
    if (!res) return;

    expect(res.fromYear).toBe(2006);
    expect(res.toYear).toBe(2025);
    expect(res.latestDate).toBe("2026-11-23");
    expect(res.months).toHaveLength(12);

    const jan = res.months[0];
    expect(jan.month).toBe(1);
    expect(jan.n).toBe(20);
    expect(jan.meanPct).toBeCloseTo(-0.5927, 4);
    expect(jan.medianPct).toBeCloseTo(-0.8399, 4);
    expect(jan.positive).toBe(7);

    const mar = res.months[2];
    expect(mar.month).toBe(3);
    expect(mar.n).toBe(20);
    expect(mar.meanPct).toBeCloseTo(0.6712, 4);
    expect(mar.medianPct).toBeCloseTo(0.5405, 4);
    expect(mar.positive).toBe(11);

    const dec = res.months[11];
    expect(dec.month).toBe(12);
    expect(dec.n).toBe(20);
    expect(dec.meanPct).toBeCloseTo(0.1976, 4);
    expect(dec.medianPct).toBeCloseTo(0.3753, 4);
    expect(dec.positive).toBe(11);
  });

  it("reproduces golden turnOfMonthStats values from the FRB H.10 history fixture", () => {
    const obs = loadHistoryFixture();
    const res = turnOfMonthStats(obs, 20);
    expect(res).not.toBeNull();
    if (!res) return;

    expect(res.fromYear).toBe(2006);
    expect(res.toYear).toBe(2025);
    expect(res.turn.n).toBe(960);
    expect(res.turn.meanPct).toBeCloseTo(0.009864, 5);
    expect(res.turn.upShare).toBeCloseTo(0.503125, 5);

    expect(res.other.n).toBe(4050);
    expect(res.other.meanPct).toBeCloseTo(0.007141, 5);
    expect(res.other.upShare).toBeCloseTo(0.506667, 5);

    expect(res.definition).toBe(
      "各月の最終営業日と翌月の最初の3営業日（FRBの公表日ベース）を月末月初、それ以外を通常日として、前営業日比の平均を比べた",
    );
  });

  it("returns null for tiny inputs", () => {
    expect(monthlySeasonality([])).toBeNull();
    expect(
      monthlySeasonality([
        { date: "2024-12-31", value: 150 },
        { date: "2025-01-31", value: 155 },
        { date: "2026-01-05", value: 156 },
      ]),
    ).toBeNull();

    expect(turnOfMonthStats([])).toBeNull();
    expect(turnOfMonthStats([{ date: "2026-01-05", value: 150 }])).toBeNull();
  });
});
