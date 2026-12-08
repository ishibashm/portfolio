/**
 * 天体の事実カレンダー（別パネルA・/koyomi-jijitsu）の事前計算データを作る。
 *
 *   npx tsx scripts/generate_astro_facts.ts   → src/data/astroFacts.json
 *
 * 設計書（2026-12-04 タイミング設計 3.2）は NASA/JPL Horizons の API を年1回の
 * バッチで叩く案だった。依存に既にある astronomy-engine（MIT、VSOP87 ほか）で
 * 同じ地心視黄経を通信なしで計算できるため、API は使わず検算だけに使った。
 *
 * 検算（2026-12-05、Horizons API・ObsEcLon・UT。JST は +9 時間）:
 *   水星の留 2026-02-26  Horizons 07:00UT 付近で極大 / 本スクリプト 15:47JST（06:47UT）
 *   金星の留 2026-10-03  Horizons 07:00〜07:30UT / 本スクリプト 16:10JST（07:10UT）
 *   水星 240° 通過 2026-12-06  Horizons 08:33UT / 本スクリプト 17:34JST
 *   火星 300° 通過 2026-01-23  Horizons 09:16UT / 本スクリプト 18:16JST
 * 留は見かけの速度が 0 になる時刻なので本質的に数十分の幅がある。画面には分単位で出す。
 * 範囲を延ばすときは RANGE_* を変えて再生成し、上の検算をやり直すこと。
 */
import * as fs from "node:fs";
import * as path from "node:path";
import * as Astronomy from "astronomy-engine";

type PlanetTier = "major" | "outer";
type Direction = "prograde" | "retrograde";

interface PlanetDef {
  body: string;
  bodyKey: string;
  astroBody: Astronomy.Body;
  tier: PlanetTier;
}

interface RetrogradeFact {
  id: string;
  body: string;
  bodyKey: string;
  tier: PlanetTier;
  startJst: string;
  endJst: string;
  startLongitude: number;
  endLongitude: number;
}

interface IngressFact {
  id: string;
  body: string;
  bodyKey: string;
  tier: PlanetTier;
  atJst: string;
  boundary: number;
  direction: Direction;
}

interface LunarEclipseFact {
  id: string;
  kind: "lunar";
  type: "total" | "partial" | "penumbral";
  peakJst: string;
  obscuration: number;
  sdPenumMinutes: number;
  sdPartialMinutes: number;
  sdTotalMinutes: number;
  visibleFromTokyo: boolean;
}

interface SolarEclipseFact {
  id: string;
  kind: "solar";
  type: "total" | "annular" | "partial" | "hybrid";
  peakJst: string;
  visibleFromTokyo: boolean;
  tokyoType: "partial" | "annular" | "total" | null;
  tokyoPeakJst: string | null;
}

type EclipseFact = LunarEclipseFact | SolarEclipseFact;

interface AstroFactsFile {
  engine: string;
  range: { from: string; to: string };
  retrogrades: RetrogradeFact[];
  ingresses: IngressFact[];
  eclipses: EclipseFact[];
}

const MINUTE_MS = 60_000;
const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;
const STEP_MS = 12 * HOUR_MS;
const JST_OFFSET_MS = 9 * HOUR_MS;

const RANGE_START_MS = Date.parse("2025-01-01T00:00:00+09:00");
const RANGE_END_MS = Date.parse("2031-01-01T00:00:00+09:00");
const RETRO_PAD_MS = 400 * DAY_MS;

const TOKYO_OBSERVER = new Astronomy.Observer(35.6812, 139.7671, 40);

const PLANETS: readonly PlanetDef[] = [
  {
    body: "水星",
    bodyKey: "mercury",
    astroBody: Astronomy.Body.Mercury,
    tier: "major",
  },
  {
    body: "金星",
    bodyKey: "venus",
    astroBody: Astronomy.Body.Venus,
    tier: "major",
  },
  {
    body: "火星",
    bodyKey: "mars",
    astroBody: Astronomy.Body.Mars,
    tier: "major",
  },
  {
    body: "木星",
    bodyKey: "jupiter",
    astroBody: Astronomy.Body.Jupiter,
    tier: "major",
  },
  {
    body: "土星",
    bodyKey: "saturn",
    astroBody: Astronomy.Body.Saturn,
    tier: "major",
  },
  {
    body: "天王星",
    bodyKey: "uranus",
    astroBody: Astronomy.Body.Uranus,
    tier: "outer",
  },
  {
    body: "海王星",
    bodyKey: "neptune",
    astroBody: Astronomy.Body.Neptune,
    tier: "outer",
  },
  {
    body: "冥王星",
    bodyKey: "pluto",
    astroBody: Astronomy.Body.Pluto,
    tier: "outer",
  },
];

function mod360(deg: number): number {
  return ((deg % 360) + 360) % 360;
}

/** 角度差 (a - b) を (-180, 180] に正規化 */
function angleDiff(a: number, b: number): number {
  let d = mod360(a - b);
  if (d > 180) d -= 360;
  return d;
}

/**
 * 地心の視黄経（光行差補正あり、真黄道・当日分点）。
 * astronomy-engine 2.1.19 の astronomy.d.ts に基づき:
 * - GeoVector(body, date, true) は地心の J2000 平均赤道座標 (EQJ) を光行時間・光行差補正ありで返す。
 * - Ecliptic(eqj) は EQJ ベクトルを当日真黄道座標 (true ecliptic of date, ETC) に変換し、elon を返す。
 */
function geocentricEclipticLongitude(body: Astronomy.Body, ms: number): number {
  const vec = Astronomy.GeoVector(body, new Date(ms), true);
  return mod360(Astronomy.Ecliptic(vec).elon);
}

/** 中心差分（刻み1時間：±30分）による見かけの黄経速度 [deg/hour] */
function eclipticVelocity(body: Astronomy.Body, ms: number): number {
  const half = 30 * MINUTE_MS;
  const lonPrev = geocentricEclipticLongitude(body, ms - half);
  const lonNext = geocentricEclipticLongitude(body, ms + half);
  return angleDiff(lonNext, lonPrev);
}

/** 分に四捨五入した JST 時刻文字列 "YYYY-MM-DDTHH:mm+09:00"（環境TZ非依存） */
function formatJstMinute(ms: number): string {
  const roundedMs = Math.round(ms / MINUTE_MS) * MINUTE_MS;
  return (
    new Date(roundedMs + JST_OFFSET_MS).toISOString().slice(0, 16) + "+09:00"
  );
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function bisectStation(body: Astronomy.Body, lo: number, hi: number): number {
  let a = lo;
  let b = hi;
  let va = eclipticVelocity(body, a);
  while (b - a > MINUTE_MS / 2) {
    const mid = (a + b) / 2;
    const vm = eclipticVelocity(body, mid);
    if (va === 0) return a;
    if (vm === 0) return mid;
    if ((va > 0 && vm > 0) || (va < 0 && vm < 0)) {
      a = mid;
      va = vm;
    } else {
      b = mid;
    }
  }
  return (a + b) / 2;
}

function computeRetrogrades(): RetrogradeFact[] {
  const results: RetrogradeFact[] = [];
  const scanStart = RANGE_START_MS - RETRO_PAD_MS;
  const scanEnd = RANGE_END_MS + RETRO_PAD_MS;

  for (const planet of PLANETS) {
    const stations: Array<{ ms: number; kind: "start" | "end" }> = [];
    let prevT = scanStart;
    let prevLon = geocentricEclipticLongitude(planet.astroBody, prevT);
    let prevDelta: number | null = null;

    for (let t = scanStart + STEP_MS; t <= scanEnd; t += STEP_MS) {
      const lon = geocentricEclipticLongitude(planet.astroBody, t);
      const delta = angleDiff(lon, prevLon);
      if (prevDelta !== null) {
        if (prevDelta >= 0 && delta < 0) {
          const stationMs = bisectStation(planet.astroBody, prevT - STEP_MS, t);
          stations.push({ ms: stationMs, kind: "start" });
        } else if (prevDelta < 0 && delta >= 0) {
          const stationMs = bisectStation(planet.astroBody, prevT - STEP_MS, t);
          stations.push({ ms: stationMs, kind: "end" });
        }
      }
      prevDelta = delta;
      prevT = t;
      prevLon = lon;
    }

    let openStart: number | null = null;
    for (const st of stations) {
      if (st.kind === "start") {
        openStart = st.ms;
      } else if (st.kind === "end" && openStart !== null) {
        const startMs = openStart;
        const endMs = st.ms;
        openStart = null;
        if (startMs < RANGE_END_MS && endMs >= RANGE_START_MS) {
          const startJst = formatJstMinute(startMs);
          const endJst = formatJstMinute(endMs);
          results.push({
            id: `retro-${planet.bodyKey}-${startJst.slice(0, 7)}`,
            body: planet.body,
            bodyKey: planet.bodyKey,
            tier: planet.tier,
            startJst,
            endJst,
            startLongitude: round2(
              geocentricEclipticLongitude(planet.astroBody, startMs),
            ),
            endLongitude: round2(
              geocentricEclipticLongitude(planet.astroBody, endMs),
            ),
          });
        }
      }
    }
  }

  results.sort(
    (a, b) =>
      a.startJst.localeCompare(b.startJst) ||
      a.bodyKey.localeCompare(b.bodyKey),
  );
  return results;
}

function bisectBoundary(
  body: Astronomy.Body,
  boundary: number,
  lo: number,
  hi: number,
): number {
  let a = lo;
  let b = hi;
  let da = angleDiff(geocentricEclipticLongitude(body, a), boundary);
  while (b - a > MINUTE_MS / 2) {
    const mid = (a + b) / 2;
    const dm = angleDiff(geocentricEclipticLongitude(body, mid), boundary);
    if (da === 0) return a;
    if (dm === 0) return mid;
    if ((da < 0 && dm < 0) || (da > 0 && dm > 0)) {
      a = mid;
      da = dm;
    } else {
      b = mid;
    }
  }
  return (a + b) / 2;
}

function computeIngresses(): IngressFact[] {
  const results: IngressFact[] = [];

  for (const planet of PLANETS) {
    let prevT = RANGE_START_MS;
    let prevLon = geocentricEclipticLongitude(planet.astroBody, prevT);

    for (let t = RANGE_START_MS + STEP_MS; t <= RANGE_END_MS; t += STEP_MS) {
      const lon = geocentricEclipticLongitude(planet.astroBody, t);
      const delta = angleDiff(lon, prevLon);
      const prevSign = Math.floor(prevLon / 30);
      const currSign = Math.floor(lon / 30);

      if (prevSign !== currSign) {
        const direction: Direction = delta >= 0 ? "prograde" : "retrograde";
        const boundary =
          direction === "prograde"
            ? (currSign * 30) % 360
            : (prevSign * 30) % 360;
        const crossMs = bisectBoundary(planet.astroBody, boundary, prevT, t);
        if (crossMs >= RANGE_START_MS && crossMs < RANGE_END_MS) {
          const atJst = formatJstMinute(crossMs);
          results.push({
            id: `ingress-${planet.bodyKey}-${boundary}-${atJst.slice(0, 10)}`,
            body: planet.body,
            bodyKey: planet.bodyKey,
            tier: planet.tier,
            atJst,
            boundary,
            direction,
          });
        }
      }

      prevT = t;
      prevLon = lon;
    }
  }

  results.sort(
    (a, b) =>
      a.atJst.localeCompare(b.atJst) ||
      a.bodyKey.localeCompare(b.bodyKey) ||
      a.boundary - b.boundary,
  );
  return results;
}

function mapLunarType(
  kind: Astronomy.EclipseKind,
): "total" | "partial" | "penumbral" {
  switch (kind) {
    case Astronomy.EclipseKind.Total:
      return "total";
    case Astronomy.EclipseKind.Partial:
      return "partial";
    default:
      return "penumbral";
  }
}

function mapSolarType(
  kind: Astronomy.EclipseKind,
): "total" | "annular" | "partial" {
  switch (kind) {
    case Astronomy.EclipseKind.Total:
      return "total";
    case Astronomy.EclipseKind.Annular:
      return "annular";
    default:
      return "partial";
  }
}

function computeEclipses(): EclipseFact[] {
  const results: EclipseFact[] = [];

  // Lunar eclipses
  let lunar = Astronomy.SearchLunarEclipse(new Date(RANGE_START_MS));
  while (lunar.peak.date.getTime() < RANGE_END_MS) {
    const peakDate = lunar.peak.date;
    if (peakDate.getTime() >= RANGE_START_MS) {
      const eq = Astronomy.Equator(
        Astronomy.Body.Moon,
        peakDate,
        TOKYO_OBSERVER,
        true,
        true,
      );
      const hor = Astronomy.Horizon(
        peakDate,
        TOKYO_OBSERVER,
        eq.ra,
        eq.dec,
        "normal",
      );
      const peakJst = formatJstMinute(peakDate.getTime());
      results.push({
        id: `eclipse-lunar-${peakJst.slice(0, 10)}`,
        kind: "lunar",
        type: mapLunarType(lunar.kind),
        peakJst,
        obscuration: round2(lunar.obscuration),
        sdPenumMinutes: round2(lunar.sd_penum),
        sdPartialMinutes: round2(lunar.sd_partial),
        sdTotalMinutes: round2(lunar.sd_total),
        visibleFromTokyo: hor.altitude > 0,
      });
    }
    lunar = Astronomy.NextLunarEclipse(lunar.peak);
  }

  // Solar eclipses
  let solar = Astronomy.SearchGlobalSolarEclipse(new Date(RANGE_START_MS));
  while (solar.peak.date.getTime() < RANGE_END_MS) {
    const peakMs = solar.peak.date.getTime();
    if (peakMs >= RANGE_START_MS) {
      const peakJst = formatJstMinute(peakMs);
      const local = Astronomy.SearchLocalSolarEclipse(
        new Date(peakMs - 2 * DAY_MS),
        TOKYO_OBSERVER,
      );
      const localPeakMs = local.peak.time.date.getTime();
      const sameEclipse = Math.abs(localPeakMs - peakMs) <= 2 * DAY_MS;
      const visibleFromTokyo = sameEclipse && local.peak.altitude > 0;
      results.push({
        id: `eclipse-solar-${peakJst.slice(0, 10)}`,
        kind: "solar",
        type: mapSolarType(solar.kind),
        peakJst,
        visibleFromTokyo,
        tokyoType: visibleFromTokyo ? mapSolarType(local.kind) : null,
        tokyoPeakJst: visibleFromTokyo ? formatJstMinute(localPeakMs) : null,
      });
    }
    solar = Astronomy.NextGlobalSolarEclipse(solar.peak);
  }

  results.sort(
    (a, b) => a.peakJst.localeCompare(b.peakJst) || a.id.localeCompare(b.id),
  );
  return results;
}

function main(): void {
  const data: AstroFactsFile = {
    engine: "astronomy-engine 2.1.19",
    range: { from: "2025-01-01", to: "2030-12-31" },
    retrogrades: computeRetrogrades(),
    ingresses: computeIngresses(),
    eclipses: computeEclipses(),
  };

  const outPath = path.resolve(process.cwd(), "src/data/astroFacts.json");
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(data, null, 2) + "\n", "utf8");
  console.log(
    `Wrote ${outPath} (${data.retrogrades.length} retrogrades, ${data.ingresses.length} ingresses, ${data.eclipses.length} eclipses)`,
  );
}

main();
