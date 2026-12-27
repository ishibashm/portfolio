import {
  createCipheriv,
  createDecipheriv,
  createHmac,
  hkdfSync,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";

export interface LineDerivedKeys {
  idKey: Buffer;
  encKey: Buffer;
}

const NONCE_BYTES = 12;
const TAG_BYTES = 16;
const MAX_ENC_BYTES = 512;

function parseMasterKey(raw: string | undefined): Buffer | null {
  const trimmed = raw?.trim();
  if (!trimmed) return null;
  const isBase64 =
    /^[A-Za-z0-9+/]+={0,2}$/.test(trimmed) && trimmed.length % 4 === 0;
  const isBase64Url = /^[A-Za-z0-9_-]+={0,2}$/.test(trimmed);
  if (!isBase64 && !isBase64Url) return null;
  try {
    const buf = Buffer.from(
      trimmed,
      trimmed.includes("-") || trimmed.includes("_") ? "base64url" : "base64",
    );
    return buf.length === 32 ? buf : null;
  } catch {
    return null;
  }
}

/**
 * 32 バイトの base64 マスター鍵（LINE_SUBSCRIBER_ENC_KEY）から
 * HKDF-SHA256 で HMAC 用鍵（idKey）と AES-256-GCM 用鍵（encKey）を分離導出する。
 */
export function deriveLineKeys(
  raw: string | undefined,
): LineDerivedKeys | null {
  const masterKey = parseMasterKey(raw);
  if (!masterKey) return null;
  const idKey = Buffer.from(
    hkdfSync(
      "sha256",
      masterKey,
      Buffer.alloc(0),
      Buffer.from("line-subscriber-id-v1", "utf8"),
      32,
    ),
  );
  const encKey = Buffer.from(
    hkdfSync(
      "sha256",
      masterKey,
      Buffer.alloc(0),
      Buffer.from("line-subscriber-enc-v1", "utf8"),
      32,
    ),
  );
  return { idKey, encKey };
}

/** lineUserId から DB 主キー兼ログ非公開識別子用の HMAC-SHA256（64 文字 hex）を算出する。 */
export function hashLineUserId(idKey: Uint8Array, lineUserId: string): string {
  return createHmac("sha256", Buffer.from(idKey))
    .update(lineUserId, "utf8")
    .digest("hex");
}

function buildSubscriberAad(userIdHash: string): Buffer {
  return Buffer.from(
    JSON.stringify(["line-subscriber-v1", userIdHash]),
    "utf8",
  );
}

/**
 * lineUserId を AES-256-GCM（12B nonce + 16B auth tag + ciphertext）で暗号化する。
 * userIdHash を AAD に束縛し、別行への付け替え・改ざんを検出する。
 */
export function encryptLineUserId(
  lineUserId: string,
  encKey: Uint8Array,
  userIdHash: string,
): Buffer {
  const keyBuf = Buffer.from(encKey);
  if (keyBuf.length !== 32) {
    throw new Error("line_enc_key_invalid");
  }
  const plaintext = Buffer.from(lineUserId, "utf8");
  if (plaintext.byteLength === 0 || plaintext.byteLength > 256) {
    throw new Error("line_user_id_invalid");
  }
  const nonce = randomBytes(NONCE_BYTES);
  const cipher = createCipheriv("aes-256-gcm", keyBuf, nonce);
  cipher.setAAD(buildSubscriberAad(userIdHash));
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  const combined = Buffer.concat([nonce, tag, ciphertext]);
  if (combined.byteLength > MAX_ENC_BYTES) {
    throw new Error("line_user_id_enc_too_large");
  }
  return combined;
}

/**
 * 暗号化済み lineUserId を復号する。
 * 鍵不一致・タグ改ざん・AAD 不一致・破損時は null を返す。
 */
export function decryptLineUserId(
  encrypted: Uint8Array,
  encKey: Uint8Array,
  userIdHash: string,
): string | null {
  try {
    const keyBuf = Buffer.from(encKey);
    if (keyBuf.length !== 32) return null;
    if (
      !encrypted ||
      encrypted.byteLength < NONCE_BYTES + TAG_BYTES + 1 ||
      encrypted.byteLength > MAX_ENC_BYTES
    ) {
      return null;
    }
    const buf = Buffer.from(encrypted);
    const nonce = buf.subarray(0, NONCE_BYTES);
    const tag = buf.subarray(NONCE_BYTES, NONCE_BYTES + TAG_BYTES);
    const ciphertext = buf.subarray(NONCE_BYTES + TAG_BYTES);
    const decipher = createDecipheriv("aes-256-gcm", keyBuf, nonce);
    decipher.setAAD(buildSubscriberAad(userIdHash));
    decipher.setAuthTag(tag);
    const plaintext = Buffer.concat([
      decipher.update(ciphertext),
      decipher.final(),
    ]).toString("utf8");
    return plaintext.length > 0 ? plaintext : null;
  } catch {
    return null;
  }
}

export function safeEqualUtf8(a: string, b: string): boolean {
  const left = Buffer.from(a, "utf8");
  const right = Buffer.from(b, "utf8");
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}

/** LINE Webhook の X-Line-Signature（HMAC-SHA256 → base64）を生バイト列に対して検証する。 */
export function verifyLineSignature(
  channelSecret: string,
  rawBody: Uint8Array,
  signatureHeader: string | null,
): boolean {
  if (!channelSecret || !signatureHeader) return false;
  const expected = createHmac("sha256", channelSecret)
    .update(rawBody)
    .digest("base64");
  return safeEqualUtf8(expected, signatureHeader.trim());
}

/** Authorization: Bearer <secret> を定数時間比較で検証する。 */
export function verifyBearerSecret(
  expectedSecret: string | undefined,
  authHeader: string | null,
): boolean {
  if (!expectedSecret || !authHeader) return false;
  return safeEqualUtf8(`Bearer ${expectedSecret}`, authHeader);
}

/** ストリームを実バイト上限つきで読み切る（Content-Length の偽装にも耐える）。 */
export async function readBoundedRawBody(
  request: Request,
  maxBytes: number,
): Promise<{ ok: true; raw: Buffer } | { ok: false; status: 400 | 413 }> {
  const declared = Number(request.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > maxBytes) {
    return { ok: false, status: 413 };
  }
  const reader = request.body?.getReader();
  if (!reader) return { ok: false, status: 400 };
  let total = 0;
  const chunks: Uint8Array[] = [];
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        void reader.cancel().catch(() => {});
        return { ok: false, status: 413 };
      }
      chunks.push(value);
    }
    return { ok: true, raw: Buffer.concat(chunks, total) };
  } catch {
    return { ok: false, status: 400 };
  } finally {
    reader.releaseLock();
  }
}
