// @vitest-environment node
import { createHmac, randomBytes } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";
import { TtlCache } from "@/lib/apiGuard";
import { lineBotConfig, lineDailyPushConfig } from "@/lib/line/config";
import { runDailyLinePush } from "@/lib/line/cronHandler";
import { encryptLineUserId, hashLineUserId } from "@/lib/line/crypto";
import type {
  CompleteRegistrationInput,
  LineDeliveryMode,
  LineStore,
  LineSubscriberRecord,
} from "@/lib/line/store";
import { processLineWebhookEvents } from "@/lib/line/webhookHandler";

const mock = vi.hoisted(() => ({
  updateSession: vi.fn(),
  store: null as LineStore | null,
  fetch: vi.fn(),
}));

vi.mock("@/utils/supabase/middleware", () => ({
  updateSession: mock.updateSession,
}));
vi.mock("@/lib/line/store", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/line/store")>();
  return {
    ...actual,
    createPrismaLineStore: () => {
      if (!mock.store) throw new Error("mock store not initialized");
      return mock.store;
    },
  };
});

import { middleware } from "@/middleware";
import * as webhookRoute from "@/app/api/line/webhook/route";
import * as cronRoute from "@/app/api/cron/line-daily-houi/route";

const CHANNEL_SECRET = "test-line-secret-0123456789";
const ACCESS_TOKEN = "test-line-access-token";
const ENC_KEY = randomBytes(32).toString("base64");
const CRON_SECRET = "test-cron-secret-9876543210";

function signBody(body: string, secret = CHANNEL_SECRET): string {
  return createHmac("sha256", secret)
    .update(Buffer.from(body, "utf8"))
    .digest("base64");
}

function createMemoryStore(): {
  store: LineStore;
  subscribers: Map<string, LineSubscriberRecord>;
  pushLogs: Map<string, { status: string; retryKey: string }>;
  purgedCutoffs: string[];
} {
  const subscribers = new Map<string, LineSubscriberRecord>();
  const pushLogs = new Map<string, { status: string; retryKey: string }>();
  const purgedCutoffs: string[] = [];

  const store: LineStore = {
    async getSubscriber(userIdHash) {
      return subscribers.get(userIdHash) ?? null;
    },
    async upsertDraft(input) {
      const existing = subscribers.get(input.userIdHash);
      const next: LineSubscriberRecord = {
        userIdHash: input.userIdHash,
        userIdEnc: input.userIdEnc,
        honmeiStar: input.honmeiStar ?? existing?.honmeiStar ?? null,
        originType: existing?.originType ?? null,
        originCode: existing?.originCode ?? null,
        originLabel: existing?.originLabel ?? null,
        originPref: existing?.originPref ?? null,
        originLon: existing?.originLon ?? null,
        deliveryMode: existing?.deliveryMode ?? input.defaultDeliveryMode,
        dialogState: input.dialogState,
        lastPushedDate: existing?.lastPushedDate ?? null,
        createdAt: existing?.createdAt ?? input.now,
        updatedAt: input.now,
      };
      subscribers.set(input.userIdHash, next);
      return next;
    },
    async completeRegistrationWithQuota(input: CompleteRegistrationInput) {
      let otherDaily = 0;
      for (const [k, v] of subscribers.entries()) {
        if (k !== input.userIdHash && v.deliveryMode === "daily_push") {
          otherDaily++;
        }
      }
      const canDaily = otherDaily < input.maxPushUsers;
      const assignedMode: LineDeliveryMode = canDaily
        ? "daily_push"
        : "reply_only";
      const existing = subscribers.get(input.userIdHash);
      const next: LineSubscriberRecord = {
        userIdHash: input.userIdHash,
        userIdEnc: input.userIdEnc,
        honmeiStar: input.honmeiStar,
        originType: input.originType,
        originCode: input.originCode,
        originLabel: input.originLabel,
        originPref: input.originPref,
        originLon: input.originLon,
        deliveryMode: assignedMode,
        dialogState: null,
        lastPushedDate: existing?.lastPushedDate ?? null,
        createdAt: existing?.createdAt ?? input.now,
        updatedAt: input.now,
      };
      subscribers.set(input.userIdHash, next);
      return { subscriber: next, assignedMode, quotaExceeded: !canDaily };
    },
    async setDeliveryMode(userIdHash, mode, now) {
      const sub = subscribers.get(userIdHash);
      if (!sub) return false;
      subscribers.set(userIdHash, {
        ...sub,
        deliveryMode: mode,
        dialogState: null,
        updatedAt: now,
      });
      return true;
    },
    async deleteSubscriber(userIdHash) {
      return subscribers.delete(userIdHash);
    },
    async listDueDailyPushSubscribers(todayJst, limit) {
      return [...subscribers.values()]
        .filter(
          (s) =>
            s.deliveryMode === "daily_push" &&
            s.honmeiStar !== null &&
            s.originLon !== null &&
            s.lastPushedDate !== todayJst,
        )
        .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
        .slice(0, limit);
    },
    async claimDailyPush(dayJst, userIdHash, retryKey) {
      const key = `${dayJst}:${userIdHash}`;
      if (pushLogs.has(key)) return false;
      pushLogs.set(key, { status: "sending", retryKey });
      return true;
    },
    async markDailyPushResult(
      dayJst,
      userIdHash,
      status,
      updateLastPushedDate,
      now,
    ) {
      const key = `${dayJst}:${userIdHash}`;
      const existing = pushLogs.get(key);
      if (existing) pushLogs.set(key, { ...existing, status });
      if (updateLastPushedDate) {
        const sub = subscribers.get(userIdHash);
        if (sub) {
          subscribers.set(userIdHash, {
            ...sub,
            lastPushedDate: dayJst,
            updatedAt: now,
          });
        }
      }
    },
    async purgeOldPushLogs(cutoffDayJst) {
      purgedCutoffs.push(cutoffDayJst);
      let purged = 0;
      for (const key of [...pushLogs.keys()]) {
        if (key.slice(0, 10) < cutoffDayJst) {
          pushLogs.delete(key);
          purged++;
        }
      }
      return purged;
    },
    async lookupPostalCode(code7) {
      if (code7 === "4600001") {
        return {
          status: "found",
          record: {
            address: "愛知県名古屋市中区三の丸1丁目",
            lat: 35.1815,
            lon: 136.9066,
          },
        };
      }
      return { status: "not_found" };
    },
  };

  return { store, subscribers, pushLogs, purgedCutoffs };
}

beforeEach(() => {
  vi.resetAllMocks();
  mock.updateSession.mockResolvedValue(
    NextResponse.redirect("https://cloud-palette.com/login"),
  );
  vi.stubEnv("LINE_BOT_ENABLED", "false");
  vi.stubEnv("LINE_DAILY_PUSH_ENABLED", "false");
  vi.stubEnv("LINE_CHANNEL_SECRET", CHANNEL_SECRET);
  vi.stubEnv("LINE_CHANNEL_ACCESS_TOKEN", ACCESS_TOKEN);
  vi.stubEnv("LINE_SUBSCRIBER_ENC_KEY", ENC_KEY);
  vi.stubEnv("CRON_SECRET", CRON_SECRET);
  vi.stubGlobal("fetch", mock.fetch);
  mock.fetch.mockResolvedValue(new Response("{}", { status: 200 }));
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("middleware early passthrough for LINE routes", () => {
  it("bypasses updateSession and apiLimit for /api/line/webhook and /api/cron/line-daily-houi", async () => {
    mock.updateSession.mockRejectedValue(new Error("supabase down"));
    for (const path of ["/api/line/webhook", "/api/cron/line-daily-houi"]) {
      const res = await middleware(
        new NextRequest(`https://cloud-palette.com${path}`, {
          method: "POST",
          headers: {
            cookie: "sb-test-auth-token=dummy",
            "x-line-signature": "dummy",
          },
        }),
      );
      expect(res.status).toBe(200);
      expect(res.headers.get("x-middleware-next")).toBe("1");
      expect(res.headers.has("location")).toBe(false);
    }
    expect(mock.updateSession).not.toHaveBeenCalled();
  });
});

describe("POST /api/line/webhook route guards & flows", () => {
  it("returns 503 when disabled, 401 on bad signature, 413 on >64KB, 200 on empty events", async () => {
    const body = JSON.stringify({ events: [] });
    const disabledRes = await webhookRoute.POST(
      new Request("https://cloud-palette.com/api/line/webhook", {
        method: "POST",
        headers: { "x-line-signature": signBody(body) },
        body,
      }),
    );
    expect(disabledRes.status).toBe(503);

    vi.stubEnv("LINE_BOT_ENABLED", "true");
    const badSig = await webhookRoute.POST(
      new Request("https://cloud-palette.com/api/line/webhook", {
        method: "POST",
        headers: { "x-line-signature": "wrong" },
        body,
      }),
    );
    expect(badSig.status).toBe(401);

    const bigBody = JSON.stringify({ events: [], pad: "a".repeat(70_000) });
    const tooLarge = await webhookRoute.POST(
      new Request("https://cloud-palette.com/api/line/webhook", {
        method: "POST",
        headers: { "x-line-signature": signBody(bigBody) },
        body: bigBody,
      }),
    );
    expect(tooLarge.status).toBe(413);

    const verifyOk = await webhookRoute.POST(
      new Request("https://cloud-palette.com/api/line/webhook", {
        method: "POST",
        headers: { "x-line-signature": signBody(body) },
        body,
      }),
    );
    expect(verifyOk.status).toBe(200);
    expect(await verifyOk.json()).toEqual({ ok: true, processed: 0 });
  });

  it("completes dialog registration without storing birthdate, enforces 5-user cap, and deletes on unfollow", async () => {
    const { store, subscribers } = createMemoryStore();
    const cfg = lineBotConfig({
      LINE_BOT_ENABLED: "true",
      LINE_CHANNEL_SECRET: CHANNEL_SECRET,
      LINE_CHANNEL_ACCESS_TOKEN: ACCESS_TOKEN,
      LINE_SUBSCRIBER_ENC_KEY: ENC_KEY,
      LINE_DAILY_PUSH_MAX_USERS: "5",
    });
    if (!cfg.enabled) throw new Error("expected enabled");

    const dedupe = new TtlCache<true>(300_000);
    const now = new Date("2026-12-28T09:00:00+09:00");

    // Register 5 users (all get daily_push)
    for (let i = 1; i <= 5; i++) {
      const uid = `U0000000000000000000000000000000${i}`;
      await processLineWebhookEvents({
        events: [
          {
            type: "follow",
            webhookEventId: `ev-follow-${i}`,
            replyToken: `rt-f-${i}`,
            source: { type: "user", userId: uid },
          },
          {
            type: "message",
            webhookEventId: `ev-birth-${i}`,
            replyToken: `rt-b-${i}`,
            source: { type: "user", userId: uid },
            message: { type: "text", text: "1985-04-12" },
          },
          {
            type: "message",
            webhookEventId: `ev-origin-${i}`,
            replyToken: `rt-o-${i}`,
            source: { type: "user", userId: uid },
            message: { type: "text", text: "名古屋" },
          },
        ],
        config: cfg,
        store,
        fetcher: mock.fetch,
        dedupeCache: dedupe,
        now,
      });
    }

    // Stored records contain NO birthdate string and NO raw lineUserId
    for (const sub of subscribers.values()) {
      expect(sub.deliveryMode).toBe("daily_push");
      expect(sub.honmeiStar).toBe(6);
      expect(sub.originLabel).toBe("名古屋");
      expect(JSON.stringify(sub)).not.toContain("1985-04-12");
    }

    // 6th user exceeds 5-user limit -> automatically assigned reply_only!
    const uid6 = "U00000000000000000000000000000006";
    await processLineWebhookEvents({
      events: [
        {
          type: "follow",
          webhookEventId: "ev-f-6",
          replyToken: "rt-f-6",
          source: { type: "user", userId: uid6 },
        },
        {
          type: "postback",
          webhookEventId: "ev-s-6",
          replyToken: "rt-s-6",
          source: { type: "user", userId: uid6 },
          postback: { data: "star:3" },
        },
        {
          type: "message",
          webhookEventId: "ev-o-6",
          replyToken: "rt-o-6",
          source: { type: "user", userId: uid6 },
          message: { type: "text", text: "460-0001" },
        },
      ],
      config: cfg,
      store,
      fetcher: mock.fetch,
      dedupeCache: dedupe,
      now,
    });

    const hash6 = hashLineUserId(cfg.keys.idKey, uid6);
    const sub6 = subscribers.get(hash6);
    expect(sub6?.deliveryMode).toBe("reply_only");
    expect(sub6?.originLabel).toBe("愛知県名古屋市中区");

    // Duplicate webhookEventId is ignored
    const dupStats = await processLineWebhookEvents({
      events: [
        {
          type: "message",
          webhookEventId: "ev-o-6",
          replyToken: "rt-dup",
          source: { type: "user", userId: uid6 },
          message: { type: "text", text: "今日の方位" },
        },
      ],
      config: cfg,
      store,
      fetcher: mock.fetch,
      dedupeCache: dedupe,
      now,
    });
    expect(dupStats.deduped).toBe(1);
    expect(dupStats.processed).toBe(0);

    // Reply API commands work for reply_only users
    mock.fetch.mockClear();
    await processLineWebhookEvents({
      events: [
        {
          type: "message",
          webhookEventId: "ev-today-6",
          replyToken: "rt-today-6",
          source: { type: "user", userId: uid6 },
          message: { type: "text", text: "今日の方位" },
        },
        {
          type: "message",
          webhookEventId: "ev-now-6",
          replyToken: "rt-now-6",
          source: { type: "user", userId: uid6 },
          message: { type: "text", text: "今の時間" },
        },
        {
          type: "message",
          webhookEventId: "ev-tomorrow-6",
          replyToken: "rt-tomorrow-6",
          source: { type: "user", userId: uid6 },
          message: { type: "text", text: "明日の方位" },
        },
      ],
      config: cfg,
      store,
      fetcher: mock.fetch,
      dedupeCache: dedupe,
      now,
    });
    expect(mock.fetch).toHaveBeenCalledTimes(3);

    // Unfollow physically deletes subscriber immediately
    const unfollowStats = await processLineWebhookEvents({
      events: [
        {
          type: "unfollow",
          webhookEventId: "ev-unfollow-6",
          source: { type: "user", userId: uid6 },
        },
      ],
      config: cfg,
      store,
      fetcher: mock.fetch,
      dedupeCache: dedupe,
      now,
    });
    expect(unfollowStats.deleted).toBe(1);
    expect(subscribers.has(hash6)).toBe(false);
  });
});

describe("POST /api/cron/line-daily-houi guards, quota, idempotency & auto-pause", () => {
  it("rejects bad CRON_SECRET and skips safely when disabled", async () => {
    const unauth = await cronRoute.POST(
      new Request("https://cloud-palette.com/api/cron/line-daily-houi", {
        method: "POST",
        headers: { authorization: "Bearer nope" },
      }),
    );
    expect(unauth.status).toBe(401);

    const disabled = await cronRoute.POST(
      new Request("https://cloud-palette.com/api/cron/line-daily-houi", {
        method: "POST",
        headers: { authorization: `Bearer ${CRON_SECRET}` },
      }),
    );
    expect(disabled.status).toBe(200);
    expect(await disabled.json()).toMatchObject({
      skipped: "disabled",
      sent: 0,
    });
    expect(mock.fetch).not.toHaveBeenCalled();
  });

  it("fails closed when LINE quota API fails, stops at 180 cap, enforces idempotency, pauses on 403, and purges >35d logs", async () => {
    const { store, subscribers, pushLogs, purgedCutoffs } = createMemoryStore();
    const cfg = lineDailyPushConfig({
      LINE_DAILY_PUSH_ENABLED: "true",
      LINE_CHANNEL_ACCESS_TOKEN: ACCESS_TOKEN,
      LINE_SUBSCRIBER_ENC_KEY: ENC_KEY,
      LINE_DAILY_PUSH_MAX_USERS: "5",
      LINE_MONTHLY_PUSH_CAP: "180",
    });
    if (!cfg.enabled) throw new Error("expected enabled");

    const now = new Date("2026-12-28T06:37:00+09:00");
    // Seed 2 daily_push subscribers + 1 old push log (>35 days)
    const uid1 = "U11111111111111111111111111111111";
    const uid2 = "U22222222222222222222222222222222";
    for (const [idx, uid] of [uid1, uid2].entries()) {
      const hash = hashLineUserId(cfg.keys.idKey, uid);
      subscribers.set(hash, {
        userIdHash: hash,
        userIdEnc: encryptLineUserId(uid, cfg.keys.encKey, hash),
        honmeiStar: 3,
        originType: "city",
        originCode: "nagoya",
        originLabel: "名古屋",
        originPref: 23,
        originLon: 136.91,
        deliveryMode: "daily_push",
        dialogState: null,
        lastPushedDate: null,
        createdAt: new Date(now.getTime() - (10 - idx) * 1000),
        updatedAt: now,
      });
    }
    pushLogs.set("2026-11-01:oldhash", {
      status: "sent",
      retryKey: "00000000-0000-4000-8000-000000000000",
    });

    // 1) Quota API failure -> fail-closed (no push)
    mock.fetch.mockResolvedValueOnce(new Response("err", { status: 500 }));
    const failClosed = await runDailyLinePush({
      config: cfg,
      store,
      fetcher: mock.fetch,
      now,
    });
    expect(failClosed.skipped).toBe("quota_check_failed");
    expect(failClosed.sent).toBe(0);
    expect(mock.fetch).toHaveBeenCalledTimes(1);

    // 2) Monthly usage already at 180 -> stop cleanly
    mock.fetch.mockReset();
    mock.fetch.mockResolvedValueOnce(
      new Response(JSON.stringify({ totalUsage: 180 }), { status: 200 }),
    );
    const capped = await runDailyLinePush({
      config: cfg,
      store,
      fetcher: mock.fetch,
      now,
    });
    expect(capped.skipped).toBe("monthly_cap_reached");
    expect(capped.sent).toBe(0);
    expect(mock.fetch).toHaveBeenCalledTimes(1);

    // 3) Normal run: user 1 succeeds (200), user 2 returns 403 (permanent -> auto paused)
    mock.fetch.mockReset();
    mock.fetch
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ totalUsage: 10 }), { status: 200 }),
      )
      .mockResolvedValueOnce(new Response("{}", { status: 200 }))
      .mockResolvedValueOnce(new Response("forbidden", { status: 403 }));

    const run1 = await runDailyLinePush({
      config: cfg,
      store,
      fetcher: mock.fetch,
      now,
    });
    expect(run1.sent).toBe(1);
    expect(run1.failed).toBe(1);
    expect(run1.paused).toBe(1);
    expect(run1.monthlyUsage).toBe(11);
    expect(purgedCutoffs).toContain("2026-11-23");
    expect(pushLogs.has("2026-11-01:oldhash")).toBe(false);

    // X-Line-Retry-Key header must be present on Push API calls
    const pushHeaders = mock.fetch.mock.calls[1][1].headers as Record<
      string,
      string
    >;
    expect(pushHeaders["X-Line-Retry-Key"]).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
    );

    // User 2 auto-paused
    const hash2 = hashLineUserId(cfg.keys.idKey, uid2);
    expect(subscribers.get(hash2)?.deliveryMode).toBe("paused");

    // 4) Second run same day -> zero sends (idempotent)
    mock.fetch.mockReset();
    mock.fetch.mockResolvedValueOnce(
      new Response(JSON.stringify({ totalUsage: 11 }), { status: 200 }),
    );
    const run2 = await runDailyLinePush({
      config: cfg,
      store,
      fetcher: mock.fetch,
      now,
    });
    expect(run2.sent).toBe(0);
    expect(mock.fetch).toHaveBeenCalledTimes(1);
  });

  it("caps batch size to remaining monthly quota (e.g. 179/180 sends only 1 of 2)", async () => {
    const { store, subscribers } = createMemoryStore();
    const cfg = lineDailyPushConfig({
      LINE_DAILY_PUSH_ENABLED: "true",
      LINE_CHANNEL_ACCESS_TOKEN: ACCESS_TOKEN,
      LINE_SUBSCRIBER_ENC_KEY: ENC_KEY,
      LINE_DAILY_PUSH_MAX_USERS: "5",
      LINE_MONTHLY_PUSH_CAP: "180",
    });
    if (!cfg.enabled) throw new Error("expected enabled");

    const now = new Date("2026-12-28T06:37:00+09:00");
    for (const uid of [
      "Uaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
      "Ubbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
    ]) {
      const hash = hashLineUserId(cfg.keys.idKey, uid);
      subscribers.set(hash, {
        userIdHash: hash,
        userIdEnc: encryptLineUserId(uid, cfg.keys.encKey, hash),
        honmeiStar: 1,
        originType: "city",
        originCode: "tokyo",
        originLabel: "東京",
        originPref: 13,
        originLon: 139.69,
        deliveryMode: "daily_push",
        dialogState: null,
        lastPushedDate: null,
        createdAt: now,
        updatedAt: now,
      });
    }

    mock.fetch
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ totalUsage: 179 }), { status: 200 }),
      )
      .mockResolvedValueOnce(new Response("{}", { status: 200 }));

    const result = await runDailyLinePush({
      config: cfg,
      store,
      fetcher: mock.fetch,
      now,
    });
    expect(result.sent).toBe(1);
    expect(result.monthlyUsage).toBe(180);
    expect(mock.fetch).toHaveBeenCalledTimes(2);
  });
});
