import type { CotCode, CotRow, Obs } from "./marketTypes";

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MOF_ERA_DATE_RE = /^([TSHR])(\d+)\.(\d{1,2})\.(\d{1,2})$/;

const MOF_ERA_BASE: Record<string, number> = {
  T: 1911,
  S: 1925,
  H: 1988,
  R: 2018,
};

const VALID_COT_CODES: ReadonlySet<string> = new Set<CotCode>([
  "1170E1",
  "13874A",
  "097741",
]);

function parseCsvLine(line: string): string[] {
  const cells: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"') {
        if (i + 1 < line.length && line[i + 1] === '"') {
          current += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        current += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      cells.push(current);
      current = "";
    } else {
      current += ch;
    }
  }
  cells.push(current);
  return cells;
}

export function parseFedDdpCsv(text: string, uniqueId: string): Obs[] {
  const lines = text.split(/\r?\n/);
  let colIdx = -1;

  for (const line of lines) {
    if (!line.trim()) continue;
    const cells = parseCsvLine(line);
    if (cells[0]?.trim().startsWith("Unique Identifier")) {
      colIdx = cells.findIndex((c) => c.trim() === uniqueId);
      break;
    }
  }

  if (colIdx < 0) {
    throw new Error(`FED DDP column not found: ${uniqueId}`);
  }

  const byDate = new Map<string, number>();
  for (const line of lines) {
    if (!line.trim()) continue;
    const cells = parseCsvLine(line);
    const date = cells[0]?.trim() ?? "";
    if (!ISO_DATE_RE.test(date)) continue;
    const raw = (cells[colIdx] ?? "").trim();
    if (raw === "" || raw === "ND" || raw === "NC") continue;
    const value = Number(raw);
    if (!Number.isFinite(value)) continue;
    byDate.set(date, value);
  }

  return Array.from(byDate.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, value]) => ({ date, value }));
}

export function mofEraDateToIso(s: string): string | null {
  const match = MOF_ERA_DATE_RE.exec(s.trim());
  if (!match) return null;

  const era = match[1];
  const eraYear = Number(match[2]);
  const month = Number(match[3]);
  const day = Number(match[4]);

  const base = MOF_ERA_BASE[era];
  if (
    base === undefined ||
    eraYear < 1 ||
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31
  ) {
    return null;
  }

  const year = base + eraYear;
  const check = new Date(Date.UTC(year, month - 1, day));
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null;
  }

  const mm = String(month).padStart(2, "0");
  const dd = String(day).padStart(2, "0");
  return `${year}-${mm}-${dd}`;
}

export function parseMofJgbCsv(text: string, tenor: string): Obs[] {
  const lines = text.split(/\r?\n/);
  let headerIdx = -1;
  let colIdx = -1;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line.trim()) continue;
    const cells = parseCsvLine(line);
    if (cells[0]?.trim() === "基準日") {
      headerIdx = i;
      colIdx = cells.findIndex((c) => c.trim() === tenor);
      break;
    }
  }

  if (headerIdx < 0 || colIdx < 0) {
    throw new Error(`MOF JGB header or tenor column not found: ${tenor}`);
  }

  const byDate = new Map<string, number>();
  for (let i = headerIdx + 1; i < lines.length; i++) {
    const line = lines[i];
    if (!line.trim()) continue;
    const cells = parseCsvLine(line);
    const date = mofEraDateToIso(cells[0] ?? "");
    if (!date) continue;
    const raw = (cells[colIdx] ?? "").trim();
    if (raw === "" || raw === "-") continue;
    const value = Number(raw);
    if (!Number.isFinite(value)) continue;
    byDate.set(date, value);
  }

  return Array.from(byDate.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, value]) => ({ date, value }));
}

export function mergeObs(a: Obs[], b: Obs[]): Obs[] {
  const byDate = new Map<string, number>();
  for (const obs of a) {
    byDate.set(obs.date, obs.value);
  }
  for (const obs of b) {
    byDate.set(obs.date, obs.value);
  }
  return Array.from(byDate.entries())
    .sort(([d1], [d2]) => d1.localeCompare(d2))
    .map(([date, value]) => ({ date, value }));
}

function parseFiniteField(v: unknown): number | null {
  if (typeof v === "number") {
    return Number.isFinite(v) ? v : null;
  }
  if (typeof v === "string") {
    const trimmed = v.trim();
    if (trimmed === "") return null;
    const n = Number(trimmed);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

export function parseCftcJson(json: unknown): Record<CotCode, CotRow[]> {
  if (!Array.isArray(json)) {
    throw new Error("CFTC JSON must be an array");
  }

  const maps: Record<CotCode, Map<string, CotRow>> = {
    "1170E1": new Map(),
    "13874A": new Map(),
    "097741": new Map(),
  };

  for (const item of json) {
    if (!item || typeof item !== "object") continue;
    const rec = item as Record<string, unknown>;
    const code = rec.cftc_contract_market_code;
    if (typeof code !== "string" || !VALID_COT_CODES.has(code)) continue;

    const rawDate = rec.report_date_as_yyyy_mm_dd;
    if (typeof rawDate !== "string" || rawDate.length < 10) continue;
    const date = rawDate.slice(0, 10);
    if (!ISO_DATE_RE.test(date)) continue;

    const oi = parseFiniteField(rec.open_interest_all);
    const long = parseFiniteField(rec.lev_money_positions_long);
    const short = parseFiniteField(rec.lev_money_positions_short);
    if (oi === null || long === null || short === null) continue;

    maps[code as CotCode].set(date, { date, oi, long, short });
  }

  const sortRows = (m: Map<string, CotRow>): CotRow[] =>
    Array.from(m.values()).sort((a, b) => a.date.localeCompare(b.date));

  return {
    "1170E1": sortRows(maps["1170E1"]),
    "13874A": sortRows(maps["13874A"]),
    "097741": sortRows(maps["097741"]),
  };
}

export function decodeShiftJis(buf: ArrayBuffer): string {
  return new TextDecoder("shift_jis").decode(buf);
}
