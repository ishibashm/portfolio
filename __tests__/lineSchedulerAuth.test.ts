// @vitest-environment node
import { createSign, generateKeyPairSync } from "node:crypto";
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  LINE_DAILY_CRON_URL,
  LINE_SCHEDULER_SERVICE_ACCOUNT,
  lineDailyPushConfig,
} from "@/lib/line/config";
import { runDailyLinePush } from "@/lib/line/cronHandler";
import { encryptLineUserId, hashLineUserId } from "@/lib/line/crypto";
import { verifySchedulerToken } from "@/lib/line/schedulerAuth";
import type { LineStore, LineSubscriberRecord } from "@/lib/line/store";

/**
 * 毎朝の配信の起動。
 *
 * 守るもの:
 *   1. Cloud Scheduler の OIDC トークンは、署名・期限・発行元・宛先・呼び出し元の
 *      すべてが合ったときだけ通す
 *   2. GitHub の定時実行が残って、起動が二重にならない
 *   3. 重ねて起動しても、同じ日に同じ人へ 2 通送らない
 */
const mock = vi.hoisted(() => ({
  store: null as unknown,
  certs: vi.fn(),
}));
vi.mock("@/lib/line/store", () => ({
  createPrismaLineStore: () => mock.store,
}));
vi.mock("google-auth-library", async (importOriginal) => {
  const actual = await importOriginal<typeof import("google-auth-library")>();
  return {
    ...actual,
    OAuth2Client: class extends actual.OAuth2Client {
      getFederatedSignonCertsAsync = mock.certs;
    },
  };
});
import { POST } from "@/app/api/cron/line-daily-houi/route";

const keyPair = () =>
  generateKeyPairSync("rsa", {
    modulusLength: 2048,
    publicKeyEncoding: { type: "spki", format: "pem" },
    privateKeyEncoding: { type: "pkcs8", format: "pem" },
  });
const google = keyPair();
const stranger = keyPair();

function bearer(
  claims: Record<string, unknown> = {},
  key = google.privateKey,
  header: Record<string, unknown> = {},
): string {
  const now = Math.floor(Date.now() / 1000);
  const encode = (value: unknown) =>
    Buffer.from(JSON.stringify(value)).toString("base64url");
  const signed = `${encode({ alg: "RS256", kid: "k1", ...header })}.${encode({
    iss: "https://accounts.google.com",
    aud: LINE_DAILY_CRON_URL,
    email: LINE_SCHEDULER_SERVICE_ACCOUNT,
    email_verified: true,
    iat: now,
    exp: now + 3600,
    ...claims,
  })}`;
  const signature = createSign("RSA-SHA256").update(signed).sign(key);
  return `Bearer ${signed}.${signature.toString("base64url")}`;
}
const call = (authorization?: string) =>
  POST(
    new Request(LINE_DAILY_CRON_URL, {
      method: "POST",
      headers: authorization ? { authorization } : {},
    }),
  );

beforeEach(() => {
  mock.certs.mockReset();
  mock.certs.mockResolvedValue({ certs: { k1: google.publicKey } });
  mock.store = null;
  vi.stubEnv("CRON_SECRET", "test-cron");
  vi.stubEnv("LINE_DAILY_PUSH_ENABLED", "false");
  vi.spyOn(console, "info").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("Cloud Scheduler の認証", () => {
  it("専用サービスアカウントのトークンを通し、旗が OFF なら何も送らない", async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    const res = await call(bearer());
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ skipped: "disabled", sent: 0 });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  const past = Math.floor(Date.now() / 1000) - 7200;
  it.each([
    ["ヘッダーなし", undefined],
    ["別の鍵の署名", bearer({}, stranger.privateKey)],
    ["知らない鍵の番号", bearer({}, google.privateKey, { kid: "k2" })],
    ["署名なし（alg: none）", bearer({}, stranger.privateKey, { alg: "none" })],
    ["別の宛先", bearer({ aud: "https://cloud-palette.com" })],
    ["別の発行元", bearer({ iss: "https://example.com" })],
    ["別のサービスアカウント", bearer({ email: "other@example.com" })],
    ["確認されていないメール", bearer({ email_verified: false })],
    ["期限切れ", bearer({ iat: past, exp: past + 3600 })],
    ["署名を外されたもの", bearer().replace(/[^.]+$/, "SIGNATURE_REMOVED")],
  ])("%s は 401", async (_, header) => {
    expect((await call(header)).status).toBe(401);
  });

  it("Google の鍵を取れないときは通さない", async () => {
    mock.certs.mockRejectedValue(new Error("network"));
    expect(await verifySchedulerToken(bearer())).toBe(false);
  });

  it("手動の起動（CRON_SECRET）は残り、未設定なら空の合言葉を通さない", async () => {
    expect((await call("Bearer test-cron")).status).toBe(200);
    vi.stubEnv("CRON_SECRET", "");
    expect((await call("Bearer ")).status).toBe(401);
    expect((await call("Bearer undefined")).status).toBe(401);
    expect((await call(bearer())).status).toBe(200);
  });
});

describe("起動のしくみ", () => {
  it("GitHub の定時実行は無く、手動だけ。件数を公開ログに出さない", () => {
    const yml = readFileSync(".github/workflows/line-daily-houi.yml", "utf8");
    expect(yml).not.toMatch(/^\s*(schedule|- cron):/m);
    expect(yml).toMatch(/^ {2}workflow_dispatch:/m);
    expect(yml).not.toContain("response.json");
  });

  it("手順書のジョブが、コードの宛先とサービスアカウントに合っている", () => {
    const doc = readFileSync(
      "docs/official-line/daily-houi-runbook.md",
      "utf8",
    );
    expect(doc).toContain('--schedule="37 6 * * *" --time-zone="Asia/Tokyo"');
    expect(doc).toContain(`--uri="${LINE_DAILY_CRON_URL}"`);
    expect(doc).toContain(`--oidc-token-audience="${LINE_DAILY_CRON_URL}"`);
    expect(doc).toContain(
      `--oidc-service-account-email="${LINE_SCHEDULER_SERVICE_ACCOUNT}"`,
    );
  });
});

describe("再試行と二重起動", () => {
  const env = {
    LINE_DAILY_PUSH_ENABLED: "true",
    LINE_CHANNEL_ACCESS_TOKEN: "test-token",
    LINE_SUBSCRIBER_ENC_KEY: Buffer.alloc(32, 7).toString("base64"),
  };
  const config = lineDailyPushConfig(env);
  if (!config.enabled) throw new Error("expected enabled");
  const now = new Date("2026-12-28T06:37:00+09:00");

  function storeWith(users: string[]) {
    const claims = new Set<string>();
    const due = users.map((uid) => {
      const hash = hashLineUserId(
        config.enabled ? config.keys.idKey : Buffer.alloc(32),
        uid,
      );
      return {
        userIdHash: hash,
        userIdEnc: encryptLineUserId(
          uid,
          config.enabled ? config.keys.encKey : Buffer.alloc(32),
          hash,
        ),
        honmeiStar: 3,
        originLabel: "名古屋",
        originPref: 23,
        originLon: 136.91,
      } as LineSubscriberRecord;
    });
    return {
      // 重なった起動は、どれも「まだ送っていない」一覧を読む
      listDueDailyPushSubscribers: async (_: string, limit: number) =>
        due.slice(0, limit),
      claimDailyPush: async (day: string, hash: string) => {
        if (claims.has(`${day}:${hash}`)) return false;
        claims.add(`${day}:${hash}`);
        return true;
      },
      markDailyPushResult: async () => {},
      setDeliveryMode: async () => true,
      purgeOldPushLogs: async () => 0,
    } as unknown as LineStore;
  }

  it("3 つ重なっても、失敗後に再試行しても、1 人 1 日 1 回しか送らない", async () => {
    const store = storeWith(["U1", "U2"]);
    const pushed: string[] = [];
    const fetcher = vi.fn(async (url: string, init?: RequestInit) => {
      if (url.includes("quota")) return Response.json({ totalUsage: 0 });
      pushed.push(JSON.parse(String(init?.body)).to);
      return new Response("{}", { status: pushed.length === 1 ? 500 : 200 });
    }) as unknown as typeof fetch;
    const run = () => runDailyLinePush({ config, store, fetcher, now });
    await Promise.all([run(), run(), run()]);
    await run();
    expect(pushed.sort()).toEqual(["U1", "U2"]);
  });

  it("当月の通数を確かめられなければ、送らずに 503 で再試行させる", async () => {
    for (const [key, value] of Object.entries(env)) vi.stubEnv(key, value);
    mock.store = storeWith(["U1"]);
    const fetchSpy = vi.fn(async () => new Response("", { status: 500 }));
    vi.stubGlobal("fetch", fetchSpy);
    expect((await call(bearer())).status).toBe(503);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });
});
