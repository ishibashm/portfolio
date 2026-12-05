import { inflateRawSync } from "node:zlib";

const EOCD_SIGNATURE = 0x06054b50;
const CD_SIGNATURE = 0x02014b50;
const LFH_SIGNATURE = 0x04034b50;
const MAX_EOCD_SEARCH = 65557;

export interface ZipEntryInfo {
  readonly name: string;
  readonly compressionMethod: number;
  readonly compressedSize: number;
  readonly uncompressedSize: number;
  readonly localHeaderOffset: number;
}

function toBuffer(data: ArrayBuffer | Uint8Array): Buffer {
  if (Buffer.isBuffer(data)) return data;
  if (data instanceof Uint8Array) {
    return Buffer.from(data.buffer, data.byteOffset, data.byteLength);
  }
  return Buffer.from(data);
}

function findEocdOffset(buf: Buffer): number {
  if (buf.length < 22) {
    throw new Error("Invalid ZIP: buffer too short");
  }
  const minPos = Math.max(0, buf.length - MAX_EOCD_SEARCH);
  for (let pos = buf.length - 22; pos >= minPos; pos--) {
    if (buf.readUInt32LE(pos) === EOCD_SIGNATURE) {
      const commentLen = buf.readUInt16LE(pos + 20);
      if (pos + 22 + commentLen === buf.length) {
        return pos;
      }
    }
  }
  throw new Error("Invalid ZIP: end of central directory not found");
}

function parseCentralDirectory(buf: Buffer): ZipEntryInfo[] {
  const eocd = findEocdOffset(buf);
  const entryCount = buf.readUInt16LE(eocd + 10);
  const cdSize = buf.readUInt32LE(eocd + 12);
  const cdOffset = buf.readUInt32LE(eocd + 16);

  if (
    entryCount === 0xffff ||
    cdSize === 0xffffffff ||
    cdOffset === 0xffffffff
  ) {
    throw new Error("Unsupported ZIP: ZIP64 format is not supported");
  }
  if (cdOffset + cdSize > buf.length) {
    throw new Error("Invalid ZIP: central directory out of bounds");
  }

  const entries: ZipEntryInfo[] = [];
  let pos = cdOffset;
  const cdEnd = cdOffset + cdSize;

  for (let i = 0; i < entryCount; i++) {
    if (pos + 46 > cdEnd) {
      throw new Error("Invalid ZIP: truncated central directory entry");
    }
    if (buf.readUInt32LE(pos) !== CD_SIGNATURE) {
      throw new Error("Invalid ZIP: bad central directory signature");
    }

    const compressionMethod = buf.readUInt16LE(pos + 10);
    const compressedSize = buf.readUInt32LE(pos + 20);
    const uncompressedSize = buf.readUInt32LE(pos + 24);
    const nameLen = buf.readUInt16LE(pos + 28);
    const extraLen = buf.readUInt16LE(pos + 30);
    const commentLen = buf.readUInt16LE(pos + 32);
    const localHeaderOffset = buf.readUInt32LE(pos + 42);

    const headerEnd = pos + 46 + nameLen + extraLen + commentLen;
    if (headerEnd > cdEnd) {
      throw new Error("Invalid ZIP: central directory entry out of bounds");
    }

    const name = buf.subarray(pos + 46, pos + 46 + nameLen).toString("utf8");
    entries.push({
      name,
      compressionMethod,
      compressedSize,
      uncompressedSize,
      localHeaderOffset,
    });
    pos = headerEnd;
  }

  return entries;
}

function extractEntry(buf: Buffer, entry: ZipEntryInfo): Buffer {
  const off = entry.localHeaderOffset;
  if (off + 30 > buf.length) {
    throw new Error(`Invalid ZIP: local header out of bounds (${entry.name})`);
  }
  if (buf.readUInt32LE(off) !== LFH_SIGNATURE) {
    throw new Error(`Invalid ZIP: bad local header signature (${entry.name})`);
  }

  const nameLen = buf.readUInt16LE(off + 26);
  const extraLen = buf.readUInt16LE(off + 28);
  const dataStart = off + 30 + nameLen + extraLen;
  const dataEnd = dataStart + entry.compressedSize;
  if (dataEnd > buf.length) {
    throw new Error(
      `Invalid ZIP: compressed data out of bounds (${entry.name})`,
    );
  }

  const slice = buf.subarray(dataStart, dataEnd);
  if (entry.compressionMethod === 0) {
    return Buffer.from(slice);
  }
  if (entry.compressionMethod === 8) {
    return inflateRawSync(slice);
  }
  throw new Error(
    `Unsupported ZIP compression method ${entry.compressionMethod} (${entry.name})`,
  );
}

export function listZipEntries(data: ArrayBuffer | Uint8Array): ZipEntryInfo[] {
  const buf = toBuffer(data);
  return parseCentralDirectory(buf);
}

export function readZipEntry(
  data: ArrayBuffer | Uint8Array,
  name: string,
): Buffer | null {
  const buf = toBuffer(data);
  const entries = parseCentralDirectory(buf);
  const target = entries.find((e) => e.name === name);
  if (!target) return null;
  return extractEntry(buf, target);
}

export function readZipEntries(
  data: ArrayBuffer | Uint8Array,
): Map<string, Buffer> {
  const buf = toBuffer(data);
  const entries = parseCentralDirectory(buf);
  const out = new Map<string, Buffer>();
  for (const entry of entries) {
    if (entry.name.endsWith("/")) continue;
    out.set(entry.name, extractEntry(buf, entry));
  }
  return out;
}
