import type { Obs } from "./marketTypes";

export type BandSpec =
  | { kind: "pct"; steps: readonly number[] }
  | { kind: "abs"; steps: readonly number[] };

export function lastN<T>(arr: readonly T[], n: number): T[] {
  if (n <= 0) return [];
  return arr.slice(-n);
}

export function changeSummary(obs: readonly Obs[]): null | {
  latest: Obs;
  previous: Obs;
  diff: number;
  pct: number | null;
} {
  if (obs.length < 2) return null;
  const previous = obs[obs.length - 2];
  const latest = obs[obs.length - 1];
  const diff = latest.value - previous.value;
  const pct = previous.value === 0 ? null : (diff / previous.value) * 100;
  return { latest, previous, diff, pct };
}

export function signOf(n: number, eps = 1e-9): "up" | "down" | "flat" {
  if (Math.abs(n) < eps) return "flat";
  return n > 0 ? "up" : "down";
}

export function formatSigned(n: number, digits: number): string {
  const rounded = Number(n.toFixed(digits));
  if (rounded === 0) {
    return `±${(0).toFixed(digits)}`;
  }
  const sign = rounded > 0 ? "＋" : "−";
  return `${sign}${Math.abs(rounded).toFixed(digits)}`;
}

export function formatValue(n: number, digits: number): string {
  return n.toLocaleString("en-US", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

export function formatPlain(n: number, digits: number): string {
  const rounded = Number(n.toFixed(digits));
  if (rounded === 0) {
    return formatValue(0, digits);
  }
  const formatted = formatValue(Math.abs(rounded), digits);
  return rounded < 0 ? `−${formatted}` : formatted;
}

export function buildSparkline(
  obs: readonly Obs[],
  opts: {
    width: number;
    height: number;
    padX?: number;
    padY?: number;
    band?: BandSpec;
  },
): null | {
  points: string;
  path: string;
  last: { x: number; y: number };
  first: { x: number; y: number };
  bands: { value: number; label: string; y: number }[];
  baseline: { value: number; y: number };
  min: number;
  max: number;
} {
  if (obs.length < 2) return null;

  const padX = opts.padX ?? 0;
  const padY = opts.padY ?? 0;
  const innerW = opts.width - 2 * padX;
  const innerH = opts.height - 2 * padY;

  let min = obs[0].value;
  let max = obs[0].value;
  for (let i = 1; i < obs.length; i++) {
    const v = obs[i].value;
    if (v < min) min = v;
    if (v > max) max = v;
  }

  const range = max - min;
  const pad =
    range === 0 ? (Math.abs(min) > 0 ? Math.abs(min) * 0.01 : 1) : range * 0.08;
  const domainMin = min - pad;
  const domainMax = max + pad;
  const domainSpan = domainMax - domainMin;

  const toX = (i: number): number => padX + (i / (obs.length - 1)) * innerW;
  const toY = (v: number): number =>
    padY + ((domainMax - v) / domainSpan) * innerH;

  const coords = obs.map((o, i) => ({ x: toX(i), y: toY(o.value) }));
  const fmt = (n: number): string => n.toFixed(1);

  const points = coords.map((c) => `${fmt(c.x)},${fmt(c.y)}`).join(" ");
  const path = coords
    .map((c, i) => `${i === 0 ? "M" : "L"} ${fmt(c.x)} ${fmt(c.y)}`)
    .join(" ");

  const baselineValue = obs[0].value;
  const baseline = { value: baselineValue, y: toY(baselineValue) };

  const bands: { value: number; label: string; y: number }[] = [];
  if (opts.band) {
    for (const step of opts.band.steps) {
      const upper =
        opts.band.kind === "pct"
          ? baselineValue * (1 + step / 100)
          : baselineValue + step;
      const lower =
        opts.band.kind === "pct"
          ? baselineValue * (1 - step / 100)
          : baselineValue - step;
      const unit = opts.band.kind === "pct" ? "%" : "pt";

      if (upper >= domainMin && upper <= domainMax) {
        bands.push({ value: upper, label: `＋${step}${unit}`, y: toY(upper) });
      }
      if (lower >= domainMin && lower <= domainMax) {
        bands.push({ value: lower, label: `−${step}${unit}`, y: toY(lower) });
      }
    }
  }

  return {
    points,
    path,
    first: coords[0],
    last: coords[coords.length - 1],
    bands,
    baseline,
    min,
    max,
  };
}
