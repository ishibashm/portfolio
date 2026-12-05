import fs from "node:fs";
import path from "node:path";
import { deflateRawSync } from "node:zlib";

import { describe, expect, it } from "vitest";

import {
  colLettersToIndex,
  excelSerialToIsoDate,
  excelSerialToIsoMonth,
  readXlsxWorkbook,
} from "@/lib/bunseki/xlsxMini";
import {
  listZipEntries,
  readZipEntries,
  readZipEntry,
} from "@/lib/bunseki/zipRead";

const FIXTURES_DIR = path.join(__dirname, "fixtures", "bunseki");

/**
 * テスト用の最小 ZIP バッファを組み立てる（method 0: store, method 8: deflate）。
 */
function buildTestZip(
  files: { name: string; content: string | Buffer; deflate?: boolean }[],
): Buffer {
  const localParts: Buffer[] = [];
  const cdParts: Buffer[] = [];
  let offset = 0;

  for (const file of files) {
    const nameBuf = Buffer.from(file.name, "utf8");
    const raw = Buffer.isBuffer(file.content)
      ? file.content
      : Buffer.from(file.content, "utf8");
    const method = file.deflate ? 8 : 0;
    const payload = file.deflate ? deflateRawSync(raw) : raw;

    const lfh = Buffer.alloc(30);
    lfh.writeUInt32LE(0x04034b50, 0);
    lfh.writeUInt16LE(20, 4);
    lfh.writeUInt16LE(0x0800, 6);
    lfh.writeUInt16LE(method, 8);
    lfh.writeUInt32LE(payload.length, 18);
    lfh.writeUInt32LE(raw.length, 22);
    lfh.writeUInt16LE(nameBuf.length, 26);
    lfh.writeUInt16LE(0, 28);

    localParts.push(lfh, nameBuf, payload);

    const cdh = Buffer.alloc(46);
    cdh.writeUInt32LE(0x02014b50, 0);
    cdh.writeUInt16LE(20, 4);
    cdh.writeUInt16LE(20, 6);
    cdh.writeUInt16LE(0x0800, 8);
    cdh.writeUInt16LE(method, 10);
    cdh.writeUInt32LE(payload.length, 20);
    cdh.writeUInt32LE(raw.length, 24);
    cdh.writeUInt16LE(nameBuf.length, 28);
    cdh.writeUInt32LE(offset, 42);

    cdParts.push(cdh, nameBuf);
    offset += lfh.length + nameBuf.length + payload.length;
  }

  const cdBuf = Buffer.concat(cdParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(files.length, 8);
  eocd.writeUInt16LE(files.length, 10);
  eocd.writeUInt32LE(cdBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);

  return Buffer.concat([...localParts, cdBuf, eocd]);
}

describe("zipRead", () => {
  it("reads stored and deflated entries and handles missing entry lookups", () => {
    const zip = buildTestZip([
      { name: "hello.txt", content: "こんにちは", deflate: false },
      { name: "dir/data.json", content: '{"ok":true}', deflate: true },
    ]);

    const entries = listZipEntries(zip);
    expect(entries.map((e) => e.name)).toEqual(["hello.txt", "dir/data.json"]);

    expect(readZipEntry(zip, "hello.txt")?.toString("utf8")).toBe("こんにちは");
    expect(readZipEntry(zip, "dir/data.json")?.toString("utf8")).toBe(
      '{"ok":true}',
    );
    expect(readZipEntry(zip, "missing.txt")).toBeNull();

    const map = readZipEntries(zip);
    expect(map.size).toBe(2);
  });

  it("reads real fixture ZIP archive", () => {
    const buf = fs.readFileSync(
      path.join(FIXTURES_DIR, "land-price-aichi-2026.zip"),
    );
    const gj = readZipEntry(buf, "L02-26_23.geojson");
    expect(gj).not.toBeNull();
    const parsed = JSON.parse(gj!.toString("utf8")) as {
      type: string;
      features: unknown[];
    };
    expect(parsed.type).toBe("FeatureCollection");
    expect(parsed.features.length).toBeGreaterThan(20);
  });

  it("throws on invalid or truncated ZIP buffers", () => {
    expect(() => readZipEntries(Buffer.from("not a zip"))).toThrow();
    expect(() => readZipEntries(Buffer.alloc(10))).toThrow();
  });
});

describe("xlsxMini", () => {
  it("converts Excel column letters to 0-based indices", () => {
    expect(colLettersToIndex("A")).toBe(0);
    expect(colLettersToIndex("B")).toBe(1);
    expect(colLettersToIndex("Z")).toBe(25);
    expect(colLettersToIndex("AA")).toBe(26);
    expect(colLettersToIndex("AZ")).toBe(51);
  });

  it("converts Excel date serials to YYYY-MM-DD and YYYY-MM-01", () => {
    // 1900 date system
    expect(excelSerialToIsoDate(1)).toBe("1900-01-01");
    expect(excelSerialToIsoDate(59)).toBe("1900-02-28");
    expect(excelSerialToIsoDate(60)).toBeNull(); // Excel's fake 1900-02-29
    expect(excelSerialToIsoDate(61)).toBe("1900-03-01");
    expect(excelSerialToIsoDate(36800)).toBe("2000-10-01");
    expect(excelSerialToIsoDate(46113)).toBe("2026-04-01");

    // Mid-month serial normalizes to first of month
    expect(excelSerialToIsoMonth(39197)).toBe("2007-04-01");
    expect(excelSerialToIsoMonth(46113)).toBe("2026-04-01");

    // 1904 date system
    expect(excelSerialToIsoDate(0, true)).toBe("1904-01-01");
    expect(excelSerialToIsoMonth(366, true)).toBe("1905-01-01");

    // Invalid inputs
    expect(excelSerialToIsoDate(0)).toBeNull();
    expect(excelSerialToIsoDate(-5)).toBeNull();
    expect(excelSerialToIsoDate(Number.NaN)).toBeNull();
  });

  it("parses sharedStrings (including rich text and phonetic strip), inlineStr, numbers, and missing cells", () => {
    const workbookXml = `<?xml version="1.0" encoding="UTF-8"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
    <sheet name="Sample" sheetId="1" r:id="rId1"/>
  </sheets>
</workbook>`;
    const relsXml = `<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
</Relationships>`;
    const sharedStringsXml = `<?xml version="1.0" encoding="UTF-8"?>
<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="3" uniqueCount="3">
  <si><t>全国 &amp; 東海</t><rPh sb="0" eb="2"><t>ゼンコク</t></rPh></si>
  <si><r><t>住宅</t></r><r><t>総合</t></r></si>
  <si/>
</sst>`;
    const sheetXml = `<?xml version="1.0" encoding="UTF-8"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetData>
    <row r="1">
      <c r="A1" t="s"><v>0</v></c>
      <c r="B1"/>
      <c r="D1" t="s"><v>1</v></c>
      <c r="E1" t="inlineStr"><is><t>直接文字列</t></is></c>
    </row>
    <row r="3">
      <c r="A3"><v>46113</v></c>
      <c r="C3"><v>149.13</v></c>
      <c r="D3" t="s"><v>2</v></c>
    </row>
  </sheetData>
</worksheet>`;

    const xlsx = buildTestZip([
      { name: "xl/workbook.xml", content: workbookXml, deflate: true },
      {
        name: "xl/_rels/workbook.xml.rels",
        content: relsXml,
        deflate: true,
      },
      {
        name: "xl/sharedStrings.xml",
        content: sharedStringsXml,
        deflate: true,
      },
      {
        name: "xl/worksheets/sheet1.xml",
        content: sheetXml,
        deflate: true,
      },
    ]);

    const wb = readXlsxWorkbook(xlsx);
    expect(wb.date1904).toBe(false);
    expect(wb.sheetNames).toEqual(["Sample"]);
    const sheet = wb.sheets.get("Sample");
    expect(sheet).toBeDefined();
    expect(sheet!.rows).toHaveLength(2);
    expect(sheet!.rows[0]).toEqual({
      rowNumber: 1,
      cells: ["全国 & 東海", null, null, "住宅総合", "直接文字列"],
    });
    expect(sheet!.rows[1]).toEqual({
      rowNumber: 3,
      cells: [46113, null, 149.13, ""],
    });
    expect(excelSerialToIsoMonth(sheet!.rows[1].cells[0] as number)).toBe(
      "2026-04-01",
    );
  });

  it("throws when workbook.xml is missing", () => {
    const badZip = buildTestZip([{ name: "foo.txt", content: "bar" }]);
    expect(() => readXlsxWorkbook(badZip)).toThrow();
  });
});
