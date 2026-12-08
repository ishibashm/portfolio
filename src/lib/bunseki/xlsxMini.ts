import { readZipEntries } from "./zipRead";

export type XlsxCellValue = string | number | null;

export interface XlsxRow {
  readonly rowNumber: number;
  readonly cells: readonly XlsxCellValue[];
}

export interface XlsxSheet {
  readonly name: string;
  readonly rows: readonly XlsxRow[];
}

export interface XlsxWorkbook {
  readonly date1904: boolean;
  readonly sheetNames: readonly string[];
  readonly sheets: ReadonlyMap<string, XlsxSheet>;
}

const MS_PER_DAY = 86_400_000;
const EPOCH_1900_MS = Date.UTC(1899, 11, 30);
const EPOCH_1900_PRE_LEAP_MS = Date.UTC(1899, 11, 31);
const EPOCH_1904_MS = Date.UTC(1904, 0, 1);

function decodeXmlEntities(s: string): string {
  if (!s.includes("&")) return s;
  return s.replace(
    /&(#x[0-9a-fA-F]+|#\d+|amp|lt|gt|quot|apos);/g,
    (match, body: string) => {
      switch (body) {
        case "amp":
          return "&";
        case "lt":
          return "<";
        case "gt":
          return ">";
        case "quot":
          return '"';
        case "apos":
          return "'";
        default: {
          const code = body.startsWith("#x")
            ? Number.parseInt(body.slice(2), 16)
            : Number.parseInt(body.slice(1), 10);
          if (!Number.isFinite(code) || code < 0 || code > 0x10ffff) {
            return match;
          }
          return String.fromCodePoint(code);
        }
      }
    },
  );
}

function parseAttributes(attrText: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const re = /([A-Za-z_][\w:.-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(attrText)) !== null) {
    attrs[m[1]] = decodeXmlEntities(m[2] ?? m[3] ?? "");
  }
  return attrs;
}

export function colLettersToIndex(letters: string): number {
  let idx = 0;
  for (let i = 0; i < letters.length; i++) {
    const code = letters.charCodeAt(i);
    const upper = code >= 97 && code <= 122 ? code - 32 : code;
    if (upper < 65 || upper > 90) {
      throw new Error(`Invalid Excel column reference: ${letters}`);
    }
    idx = idx * 26 + (upper - 64);
  }
  return idx - 1;
}

export function excelSerialToIsoDate(
  serial: number,
  date1904 = false,
): string | null {
  if (!Number.isFinite(serial)) return null;
  const days = Math.floor(serial);
  if (date1904) {
    if (days < 0 || days > 2_957_003) return null;
    const dt = new Date(EPOCH_1904_MS + days * MS_PER_DAY);
    const y = dt.getUTCFullYear();
    const m = String(dt.getUTCMonth() + 1).padStart(2, "0");
    const d = String(dt.getUTCDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }
  // 1900 date system: serial 60 is Excel's non-existent 1900-02-29
  if (days < 1 || days === 60 || days > 2_958_465) return null;
  const base = days < 60 ? EPOCH_1900_PRE_LEAP_MS : EPOCH_1900_MS;
  const dt = new Date(base + days * MS_PER_DAY);
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const d = String(dt.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function excelSerialToIsoMonth(
  serial: number,
  date1904 = false,
): string | null {
  const iso = excelSerialToIsoDate(serial, date1904);
  if (!iso) return null;
  return `${iso.slice(0, 7)}-01`;
}

function extractTextNodes(xmlFragment: string): string {
  const withoutPhonetic = xmlFragment.replace(/<rPh\b[\s\S]*?<\/rPh>/g, "");
  let out = "";
  const tRe = /<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g;
  let m: RegExpExecArray | null;
  while ((m = tRe.exec(withoutPhonetic)) !== null) {
    out += decodeXmlEntities(m[1]);
  }
  return out;
}

function parseSharedStrings(xml: string): string[] {
  const strings: string[] = [];
  const siRe = /<si(?:\s[^>]*)?(?:\/>|>([\s\S]*?)<\/si>)/g;
  let m: RegExpExecArray | null;
  while ((m = siRe.exec(xml)) !== null) {
    const body = m[1];
    strings.push(body === undefined ? "" : extractTextNodes(body));
  }
  return strings;
}

function parseWorkbook(xml: string): {
  date1904: boolean;
  sheets: { name: string; relId: string }[];
} {
  let date1904 = false;
  const prMatch = /<workbookPr\b([^>]*?)\/?>/.exec(xml);
  if (prMatch) {
    const attrs = parseAttributes(prMatch[1]);
    date1904 = attrs.date1904 === "1" || attrs.date1904 === "true";
  }

  const sheets: { name: string; relId: string }[] = [];
  const sheetRe = /<sheet\b([^>]*?)\/?>/g;
  let m: RegExpExecArray | null;
  while ((m = sheetRe.exec(xml)) !== null) {
    const attrs = parseAttributes(m[1]);
    const name = attrs.name;
    const relId = attrs["r:id"] ?? attrs.id;
    if (name && relId) {
      sheets.push({ name, relId });
    }
  }
  return { date1904, sheets };
}

function normalizeXlPath(target: string): string {
  const trimmed = target.replace(/^\/+/, "");
  if (trimmed.startsWith("xl/")) return trimmed;
  if (trimmed.startsWith("../")) {
    return trimmed.replace(/^\.\.\//, "");
  }
  return `xl/${trimmed}`;
}

function parseWorkbookRels(xml: string): Map<string, string> {
  const map = new Map<string, string>();
  const relRe = /<Relationship\b([^>]*?)\/?>/g;
  let m: RegExpExecArray | null;
  while ((m = relRe.exec(xml)) !== null) {
    const attrs = parseAttributes(m[1]);
    if (attrs.Id && attrs.Target) {
      map.set(attrs.Id, normalizeXlPath(attrs.Target));
    }
  }
  return map;
}

function parseCellValue(
  typeAttr: string | undefined,
  body: string | undefined,
  sharedStrings: readonly string[],
): XlsxCellValue {
  if (body === undefined || body === "") return null;

  if (typeAttr === "inlineStr") {
    return extractTextNodes(body);
  }

  const vMatch = /<v(?:\s[^>]*)?>([\s\S]*?)<\/v>/.exec(body);
  if (!vMatch) return null;
  const raw = decodeXmlEntities(vMatch[1]);

  if (typeAttr === "s") {
    const idx = Number.parseInt(raw.trim(), 10);
    if (!Number.isFinite(idx) || idx < 0 || idx >= sharedStrings.length) {
      return null;
    }
    return sharedStrings[idx];
  }
  if (typeAttr === "str") {
    return raw;
  }
  if (typeAttr === "b") {
    const t = raw.trim();
    if (t === "1" || t.toLowerCase() === "true") return 1;
    if (t === "0" || t.toLowerCase() === "false") return 0;
    return null;
  }
  if (typeAttr === "e") {
    return null;
  }

  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const num = Number(trimmed);
  return Number.isFinite(num) ? num : null;
}

function parseWorksheet(
  name: string,
  xml: string,
  sharedStrings: readonly string[],
): XlsxSheet {
  const sheetDataMatch = /<sheetData\b[^>]*>([\s\S]*?)<\/sheetData>/.exec(xml);
  const dataXml = sheetDataMatch ? sheetDataMatch[1] : xml;

  const rows: XlsxRow[] = [];
  const rowRe = /<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g;
  const cellRe = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g;
  let lastRowNum = 0;

  let rm: RegExpExecArray | null;
  while ((rm = rowRe.exec(dataXml)) !== null) {
    const rowAttrs = parseAttributes(rm[1]);
    const parsedNum = rowAttrs.r ? Number.parseInt(rowAttrs.r, 10) : NaN;
    const rowNumber = Number.isFinite(parsedNum) ? parsedNum : lastRowNum + 1;
    lastRowNum = rowNumber;

    const rowBody = rm[2];
    if (!rowBody) continue;

    const cells: XlsxCellValue[] = [];
    let lastCol = -1;
    cellRe.lastIndex = 0;

    let cm: RegExpExecArray | null;
    while ((cm = cellRe.exec(rowBody)) !== null) {
      const cAttrs = parseAttributes(cm[1]);
      let colIdx = lastCol + 1;
      if (cAttrs.r) {
        const colMatch = /^([A-Za-z]+)/.exec(cAttrs.r);
        if (colMatch) {
          colIdx = colLettersToIndex(colMatch[1]);
        }
      }
      lastCol = colIdx;

      while (cells.length < colIdx) {
        cells.push(null);
      }
      cells[colIdx] = parseCellValue(cAttrs.t, cm[2], sharedStrings);
    }

    if (cells.length > 0) {
      rows.push({ rowNumber, cells });
    }
  }

  return { name, rows };
}

export function readXlsxWorkbook(data: ArrayBuffer | Uint8Array): XlsxWorkbook {
  const entries = readZipEntries(data);

  const wbBuf = entries.get("xl/workbook.xml");
  const relsBuf = entries.get("xl/_rels/workbook.xml.rels");
  if (!wbBuf || !relsBuf) {
    throw new Error("Invalid XLSX: missing workbook.xml or relationships");
  }

  const wb = parseWorkbook(wbBuf.toString("utf8"));
  const rels = parseWorkbookRels(relsBuf.toString("utf8"));

  const ssBuf = entries.get("xl/sharedStrings.xml");
  const sharedStrings = ssBuf ? parseSharedStrings(ssBuf.toString("utf8")) : [];

  const sheets = new Map<string, XlsxSheet>();
  const sheetNames: string[] = [];

  for (const sheetMeta of wb.sheets) {
    const targetPath = rels.get(sheetMeta.relId);
    if (!targetPath) continue;
    const sheetBuf = entries.get(targetPath);
    if (!sheetBuf) continue;

    const parsed = parseWorksheet(
      sheetMeta.name,
      sheetBuf.toString("utf8"),
      sharedStrings,
    );
    sheets.set(sheetMeta.name, parsed);
    sheetNames.push(sheetMeta.name);
  }

  if (sheetNames.length === 0) {
    throw new Error("Invalid XLSX: no readable worksheets found");
  }

  return {
    date1904: wb.date1904,
    sheetNames,
    sheets,
  };
}
