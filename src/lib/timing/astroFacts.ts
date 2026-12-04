import rawData from "@/data/astroFacts.json";
import { solarTermsForYear } from "@/lib/kanshi";

export type AstroFactKind = "retrograde" | "eclipse" | "ingress";

export type AstroFactRow = {
  id: string;
  kind: AstroFactKind;
  tier: "major" | "outer" | "sun" | "eclipse";
  dateJst: string;
  title: string;
  detail: string;
  atJst?: string;
  startJst?: string;
  endJst?: string;
  visibleFromTokyo?: boolean;
  body?: string;
  interpretationKey?:
    | "mercury-retrograde"
    | "retrograde"
    | "eclipse"
    | "ingress";
};

type PlanetTier = "major" | "outer";

type RetrogradeRecord = {
  id: string;
  body: string;
  bodyKey: string;
  tier: PlanetTier;
  startJst: string;
  endJst: string;
  startLongitude: number;
  endLongitude: number;
};

type IngressRecord = {
  id: string;
  body: string;
  bodyKey: string;
  tier: PlanetTier;
  atJst: string;
  boundary: number;
  direction: "prograde" | "retrograde";
};

type LunarEclipseRecord = {
  id: string;
  kind: "lunar";
  type: "total" | "partial" | "penumbral";
  peakJst: string;
  obscuration: number;
  sdPenumMinutes: number;
  sdPartialMinutes: number;
  sdTotalMinutes: number;
  visibleFromTokyo: boolean;
};

type SolarEclipseRecord = {
  id: string;
  kind: "solar";
  type: "total" | "annular" | "partial" | "hybrid";
  peakJst: string;
  visibleFromTokyo: boolean;
  tokyoType: "partial" | "annular" | "total" | null;
  tokyoPeakJst: string | null;
};

type EclipseRecord = LunarEclipseRecord | SolarEclipseRecord;

type AstroFactsData = {
  engine: string;
  range: { from: string; to: string };
  retrogrades: RetrogradeRecord[];
  ingresses: IngressRecord[];
  eclipses: EclipseRecord[];
};

const astroData = rawData as AstroFactsData;

export const ASTRO_FACT_RANGE = {
  fromYear: 2025,
  toYear: 2030,
} as const;

export function isAstroFactYearCovered(year: number): boolean {
  return (
    Number.isInteger(year) &&
    year >= ASTRO_FACT_RANGE.fromYear &&
    year <= ASTRO_FACT_RANGE.toYear
  );
}

function formatDisplayDateTime(jstIso: string): string {
  return `${jstIso.slice(0, 10)} ${jstIso.slice(11, 16)}`;
}

function formatEclipseTitle(e: EclipseRecord): string {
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

function formatTokyoSolarType(type: "partial" | "annular" | "total"): string {
  switch (type) {
    case "total":
      return "皆既日食";
    case "annular":
      return "金環日食";
    case "partial":
      return "部分日食";
  }
}

function formatEclipseDetail(e: EclipseRecord): string {
  const peakStr = formatDisplayDateTime(e.peakJst);
  if (e.kind === "lunar") {
    const vis = e.visibleFromTokyo
      ? "東京で観測可（最大食の時刻に月が地平線より上）"
      : "東京では観測不可";
    return `最大食 ${peakStr}（JST）・${vis}`;
  }
  if (e.visibleFromTokyo && e.tokyoType && e.tokyoPeakJst) {
    return `最大食 ${peakStr}（JST）・東京で観測可（${formatTokyoSolarType(e.tokyoType)}・東京最大食 ${formatDisplayDateTime(e.tokyoPeakJst)}）`;
  }
  return `最大食 ${peakStr}（JST）・東京では観測不可`;
}

function sunIngressRowsForYear(year: number): AstroFactRow[] {
  return solarTermsForYear(year)
    .filter((term) => term.longitude % 30 === 0)
    .map((term) => {
      const atJst = `${term.atJst.slice(0, 16)}+09:00`;
      const dateJst = atJst.slice(0, 10);
      return {
        id: `ingress-sun-${term.longitude}-${dateJst}`,
        kind: "ingress" as const,
        tier: "sun" as const,
        dateJst,
        title: `太陽の黄経が${term.longitude}°を越える（${term.name}）`,
        detail: `${formatDisplayDateTime(atJst)}（JST）・${term.name}（黄経${term.longitude}°）`,
        atJst,
        body: "太陽",
        interpretationKey: "ingress" as const,
      };
    });
}

function buildRowsForPrefix(
  year: number,
  prefix: string,
  periodStartJst: string,
  periodStartDate: string,
): AstroFactRow[] {
  const ongoingRows: AstroFactRow[] = [];
  const timedRows: AstroFactRow[] = [];

  for (const r of astroData.retrogrades) {
    const interpKey =
      r.bodyKey === "mercury" ? "mercury-retrograde" : "retrograde";
    const periodText = `逆行期間 ${r.startJst.slice(0, 10)} 〜 ${r.endJst.slice(0, 10)}`;

    if (r.startJst < periodStartJst && r.endJst >= periodStartJst) {
      ongoingRows.push({
        id: `${r.id}-ongoing-${prefix}`,
        kind: "retrograde",
        tier: r.tier,
        dateJst: periodStartDate,
        title: `${r.body}は逆行中（${r.startJst.slice(0, 10)} 〜 ${r.endJst.slice(0, 10)}）`,
        detail: periodText,
        startJst: r.startJst,
        endJst: r.endJst,
        body: r.body,
        interpretationKey: interpKey,
      });
    }

    if (r.startJst.startsWith(prefix)) {
      timedRows.push({
        id: `${r.id}-start`,
        kind: "retrograde",
        tier: r.tier,
        dateJst: r.startJst.slice(0, 10),
        title: `${r.body}が逆行を始める（留）`,
        detail: `${formatDisplayDateTime(r.startJst)}（JST）・${periodText}`,
        atJst: r.startJst,
        startJst: r.startJst,
        endJst: r.endJst,
        body: r.body,
        interpretationKey: interpKey,
      });
    }

    if (r.endJst.startsWith(prefix)) {
      timedRows.push({
        id: `${r.id}-end`,
        kind: "retrograde",
        tier: r.tier,
        dateJst: r.endJst.slice(0, 10),
        title: `${r.body}が順行に戻る（留）`,
        detail: `${formatDisplayDateTime(r.endJst)}（JST）・${periodText}`,
        atJst: r.endJst,
        startJst: r.startJst,
        endJst: r.endJst,
        body: r.body,
        interpretationKey: interpKey,
      });
    }
  }

  for (const e of astroData.eclipses) {
    if (e.peakJst.startsWith(prefix)) {
      timedRows.push({
        id: e.id,
        kind: "eclipse",
        tier: "eclipse",
        dateJst: e.peakJst.slice(0, 10),
        title: formatEclipseTitle(e),
        detail: formatEclipseDetail(e),
        atJst: e.peakJst,
        visibleFromTokyo: e.visibleFromTokyo,
        interpretationKey: "eclipse",
      });
    }
  }

  for (const ing of astroData.ingresses) {
    if (ing.atJst.startsWith(prefix)) {
      const verb =
        ing.direction === "prograde" ? "を越える" : "を下回る（逆行）";
      timedRows.push({
        id: ing.id,
        kind: "ingress",
        tier: ing.tier,
        dateJst: ing.atJst.slice(0, 10),
        title: `${ing.body}の黄経が${ing.boundary}°${verb}`,
        detail: `${formatDisplayDateTime(ing.atJst)}（JST）・${ing.direction === "prograde" ? "順行" : "逆行"}`,
        atJst: ing.atJst,
        body: ing.body,
        interpretationKey: "ingress",
      });
    }
  }

  for (const sunRow of sunIngressRowsForYear(year)) {
    if (sunRow.atJst && sunRow.atJst.startsWith(prefix)) {
      timedRows.push(sunRow);
    }
  }

  ongoingRows.sort(
    (a, b) =>
      (a.startJst ?? "").localeCompare(b.startJst ?? "") ||
      a.id.localeCompare(b.id),
  );
  timedRows.sort(
    (a, b) =>
      (a.atJst ?? "").localeCompare(b.atJst ?? "") || a.id.localeCompare(b.id),
  );

  return [...ongoingRows, ...timedRows];
}

export function astroFactsForMonth(
  year: number,
  month: number,
): AstroFactRow[] {
  if (
    !isAstroFactYearCovered(year) ||
    !Number.isInteger(month) ||
    month < 1 ||
    month > 12
  ) {
    return [];
  }
  const ym = `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}`;
  return buildRowsForPrefix(year, ym, `${ym}-01T00:00+09:00`, `${ym}-01`);
}

export function astroFactsForYear(year: number): AstroFactRow[] {
  if (!isAstroFactYearCovered(year)) {
    return [];
  }
  const y = String(year).padStart(4, "0");
  return buildRowsForPrefix(
    year,
    `${y}-`,
    `${y}-01-01T00:00+09:00`,
    `${y}-01-01`,
  );
}
