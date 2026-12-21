import * as Astronomy from "astronomy-engine";
import rawData from "@/data/astroFacts.json";
import { Lru } from "@/utils/lru";
import { addDays } from "./anomalyRules";

const JST_OFFSET_MS = 9 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

type RetrogradeRecord = {
  bodyKey: string;
  startJst: string;
  endJst: string;
};

type LunarEclipseRecord = {
  kind: "lunar";
  type: "total" | "partial" | "penumbral";
  peakJst: string;
};

type SolarEclipseRecord = {
  kind: "solar";
  type: "total" | "annular" | "partial" | "hybrid";
  peakJst: string;
};

type EclipseRecord = LunarEclipseRecord | SolarEclipseRecord;

type AstroFactsJson = {
  range: { from: string; to: string };
  retrogrades: RetrogradeRecord[];
  eclipses: EclipseRecord[];
};

const astroData = rawData as AstroFactsJson;

export const ASTRO_COVERAGE_NOTE =
  "満月・新月および水星逆行（2025〜2030年は事前計算データ、それ以前は実行時計算）は astronomy-engine（MIT License）による天文の事実です。日食・月食は 2025〜2030 年のみ掲載し、グラフの背景表示専用（統計比較の対象外）としています。";

export interface EclipseDay {
  readonly date: string;
  readonly kind: "lunar" | "solar";
  readonly type: string;
  readonly label: string;
}

function toJstDateString(date: Date): string {
  const jst = new Date(date.getTime() + JST_OFFSET_MS);
  const y = jst.getUTCFullYear();
  const m = String(jst.getUTCMonth() + 1).padStart(2, "0");
  const d = String(jst.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function jstDateStartUtc(dateStr: string): Date {
  return new Date(`${dateStr}T00:00:00+09:00`);
}

function daysBetween(from: string, to: string): number {
  const a = jstDateStartUtc(from).getTime();
  const b = jstDateStartUtc(to).getTime();
  return Math.round((b - a) / DAY_MS);
}

/*
  朔望の探索は 1 回の表示で 35ms 前後（手元）かかり、/bunseki の計算の 1/4 を
  占めていた。答えは引数だけで決まるので覚えておく。期間は日付が変わるまで
  同じなので、鍵の種類は表示期間 × 足の数しか増えない。
*/
const phaseCache = new Lru<string, readonly string[]>(200);

/** 返す Set は毎回作る（呼び出し側が書き換えても控えは変わらない）。 */
function searchPhases(
  targetLon: number,
  from: string,
  to: string,
): Set<string> {
  const key = `${targetLon}|${from}|${to}`;
  const hit = phaseCache.get(key);
  if (hit) return new Set(hit);
  const found = searchPhasesUncached(targetLon, from, to);
  phaseCache.set(key, [...found]);
  return found;
}

function searchPhasesUncached(
  targetLon: number,
  from: string,
  to: string,
): Set<string> {
  const result = new Set<string>();
  const searchFrom = addDays(from, -3);
  const searchTo = addDays(to, 3);
  const endMs = jstDateStartUtc(searchTo).getTime() + DAY_MS;

  let cursor = jstDateStartUtc(searchFrom);
  while (cursor.getTime() <= endMs) {
    const remainingDays = Math.ceil((endMs - cursor.getTime()) / DAY_MS) + 2;
    const found = Astronomy.SearchMoonPhase(
      targetLon,
      cursor,
      Math.min(remainingDays, 40),
    );
    if (!found) break;
    const hitDate = found.date;
    if (hitDate.getTime() > endMs) break;
    const jstDay = toJstDateString(hitDate);
    if (jstDay >= from && jstDay <= to) {
      result.add(jstDay);
    }
    // Advance by 25 days to find the next synodic cycle (~29.53 days)
    cursor = new Date(hitDate.getTime() + 25 * DAY_MS);
  }
  return result;
}

export function moonPhaseDays(
  from: string,
  to: string,
): { newMoon: Set<string>; fullMoon: Set<string> } {
  if (from > to) {
    return { newMoon: new Set(), fullMoon: new Set() };
  }
  return {
    newMoon: searchPhases(0, from, to),
    fullMoon: searchPhases(180, from, to),
  };
}

function mercuryGeocentricLon(date: Date): number {
  const vec = Astronomy.GeoVector(Astronomy.Body.Mercury, date, true);
  return Astronomy.Ecliptic(vec).elon;
}

function signedLonDiff(lonAfter: number, lonBefore: number): number {
  let d = lonAfter - lonBefore;
  if (d > 180) d -= 360;
  if (d < -180) d += 360;
  return d;
}

function mercuryLonSpeedDegPerHour(tMs: number): number {
  const dtMs = 60 * 60 * 1000; // 1 hour
  const lon1 = mercuryGeocentricLon(new Date(tMs - dtMs / 2));
  const lon2 = mercuryGeocentricLon(new Date(tMs + dtMs / 2));
  return signedLonDiff(lon2, lon1);
}

function bisectStation(loMs: number, hiMs: number): Date {
  let a = loMs;
  let b = hiMs;
  const va = mercuryLonSpeedDegPerHour(a);
  while (b - a > 60 * 1000) {
    const mid = Math.floor((a + b) / 2);
    const vm = mercuryLonSpeedDegPerHour(mid);
    if ((va < 0 && vm < 0) || (va > 0 && vm > 0)) {
      a = mid;
    } else {
      b = mid;
    }
  }
  return new Date(Math.round((a + b) / 2));
}

/**
 * 地心視黄経の日々の変化がマイナスになる区間を探索し、留を二分法で分単位まで求める。
 */
export function computeMercuryRetrogradePeriods(
  from: string,
  to: string,
): { start: string; end: string }[] {
  if (from > to) return [];

  // Buffer 40 days on each side so ongoing periods at boundaries are captured cleanly
  const scanFrom = addDays(from, -40);
  const scanTo = addDays(to, 40);
  const totalDays = daysBetween(scanFrom, scanTo);
  const startMs = jstDateStartUtc(scanFrom).getTime();

  const periods: { start: string; end: string }[] = [];
  let prevMs = startMs;
  let prevSpeed = mercuryLonSpeedDegPerHour(prevMs);
  let currentStart: string | null = null;

  for (let i = 1; i <= totalDays; i++) {
    const curMs = startMs + i * DAY_MS;
    const curSpeed = mercuryLonSpeedDegPerHour(curMs);

    if (prevSpeed >= 0 && curSpeed < 0) {
      const station = bisectStation(prevMs, curMs);
      currentStart = toJstDateString(station);
    } else if (prevSpeed < 0 && curSpeed >= 0) {
      const station = bisectStation(prevMs, curMs);
      const endStr = toJstDateString(station);
      if (currentStart !== null) {
        if (endStr >= from && currentStart <= to) {
          periods.push({ start: currentStart, end: endStr });
        }
        currentStart = null;
      }
    }

    prevMs = curMs;
    prevSpeed = curSpeed;
  }

  return periods;
}

export function mercuryRetrogradePeriods(
  from: string,
  to: string,
): { start: string; end: string }[] {
  if (from > to) return [];

  const jsonFrom = astroData.range.from;

  const jsonPeriods: { start: string; end: string }[] = astroData.retrogrades
    .filter((r) => r.bodyKey === "mercury")
    .map((r) => ({
      start: r.startJst.slice(0, 10),
      end: r.endJst.slice(0, 10),
    }))
    .filter((p) => p.end >= from && p.start <= to);

  if (from >= jsonFrom) {
    return jsonPeriods;
  }

  const preTo = to < jsonFrom ? to : addDays(jsonFrom, -1);
  const runtimePre = computeMercuryRetrogradePeriods(from, preTo).filter(
    (p) => p.end < jsonFrom,
  );

  // Merge and deduplicate by start date
  const merged = [...runtimePre, ...jsonPeriods];
  merged.sort((a, b) => a.start.localeCompare(b.start));
  return merged;
}

function formatEclipseLabel(e: EclipseRecord): string {
  if (e.kind === "lunar") {
    switch (e.type) {
      case "total":
        return "皆既月食";
      case "partial":
        return "部分月食";
      case "penumbral":
        return "半影月食";
    }
  }
  switch (e.type) {
    case "total":
      return "皆既日食";
    case "annular":
      return "金環日食";
    case "hybrid":
      return "金環皆既日食";
    case "partial":
      return "部分日食";
  }
}

export function eclipseDays(from: string, to: string): EclipseDay[] {
  if (from > to) return [];
  const out: EclipseDay[] = [];
  for (const e of astroData.eclipses) {
    const date = e.peakJst.slice(0, 10);
    if (date >= from && date <= to) {
      out.push({
        date,
        kind: e.kind,
        type: e.type,
        label: formatEclipseLabel(e),
      });
    }
  }
  out.sort((a, b) => a.date.localeCompare(b.date));
  return out;
}
