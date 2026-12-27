// @vitest-environment node
import { createHmac, randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  LINE_DAILY_PUSH_HARD_MAX_USERS,
  LINE_MONTHLY_PUSH_HARD_CAP,
  lineBotConfig,
  lineDailyPushConfig,
  linePushLimits,
} from "@/lib/line/config";
import {
  decryptLineUserId,
  deriveLineKeys,
  encryptLineUserId,
  hashLineUserId,
  readBoundedRawBody,
  verifyBearerSecret,
  verifyLineSignature,
} from "@/lib/line/crypto";
import {
  LINE_BRAND_COLORS,
  buildAskOriginMessage,
  buildAskStarMessage,
  buildAskYearRisshunMessage,
  buildCurrentHourReplyFlexMessage,
  buildDailyMorningFlexMessage,
  buildRegistrationCompleteFlexMessage,
  buildTodayReplyFlexMessage,
  buildTomorrowReplyFlexMessage,
  type LineOutboundMessage,
} from "@/lib/line/flexBuilder";
import { parseHonmeiInput, resolveOriginInput } from "@/lib/line/parsers";
import { getHonmeiStar } from "@/utils/ephemerisEngine";

const MASTER_KEY_B64 = randomBytes(32).toString("base64");

function collectStrings(value: unknown, out: string[] = []): string[] {
  if (typeof value === "string") {
    out.push(value);
  } else if (Array.isArray(value)) {
    for (const item of value) collectStrings(item, out);
  } else if (value && typeof value === "object") {
    for (const v of Object.values(value)) collectStrings(v, out);
  }
  return out;
}

describe("LINE config & limits", () => {
  it("defaults to disabled and clamps maxPushUsers <= 6, monthlyPushCap <= 200", () => {
    expect(lineBotConfig({}).enabled).toBe(false);
    expect(lineDailyPushConfig({}).enabled).toBe(false);
    expect(
      linePushLimits({
        LINE_DAILY_PUSH_MAX_USERS: "99",
        LINE_MONTHLY_PUSH_CAP: "500",
      }),
    ).toEqual({
      maxPushUsers: LINE_DAILY_PUSH_HARD_MAX_USERS,
      monthlyPushCap: LINE_MONTHLY_PUSH_HARD_CAP,
    });
    expect(linePushLimits({})).toEqual({
      maxPushUsers: 5,
      monthlyPushCap: 180,
    });
  });

  it("enables only when flag and valid 32-byte key are provided", () => {
    const enabled = lineBotConfig({
      LINE_BOT_ENABLED: "true",
      LINE_CHANNEL_SECRET: "sec",
      LINE_CHANNEL_ACCESS_TOKEN: "tok",
      LINE_SUBSCRIBER_ENC_KEY: MASTER_KEY_B64,
    });
    expect(enabled.enabled).toBe(true);
    const badKey = lineBotConfig({
      LINE_BOT_ENABLED: "true",
      LINE_CHANNEL_SECRET: "sec",
      LINE_CHANNEL_ACCESS_TOKEN: "tok",
      LINE_SUBSCRIBER_ENC_KEY: "too-short",
    });
    expect(badKey).toEqual({ enabled: false, reason: "enc_key_invalid" });
  });
});

describe("LINE crypto & signature verification", () => {
  it("verifies X-Line-Signature on raw bytes and rejects tampering", () => {
    const secret = "test-channel-secret";
    const body = Buffer.from('{"events":[]}', "utf8");
    const sig = createHmac("sha256", secret).update(body).digest("base64");

    expect(verifyLineSignature(secret, body, sig)).toBe(true);
    expect(verifyLineSignature(secret, body, "invalid")).toBe(false);
    expect(verifyLineSignature("other-secret", body, sig)).toBe(false);
    expect(
      verifyLineSignature(secret, Buffer.from('{"events":[1]}', "utf8"), sig),
    ).toBe(false);
    expect(verifyLineSignature(secret, body, null)).toBe(false);
  });

  it("verifies Bearer secret in constant time", () => {
    expect(verifyBearerSecret("my-cron", "Bearer my-cron")).toBe(true);
    expect(verifyBearerSecret("my-cron", "Bearer wrong")).toBe(false);
    expect(verifyBearerSecret("my-cron", null)).toBe(false);
  });

  it("enforces streamed raw body limit even without Content-Length", async () => {
    const big = "x".repeat(70_000);
    const req = new Request("https://example.com/api/line/webhook", {
      method: "POST",
      body: big,
    });
    const res = await readBoundedRawBody(req, 64 * 1024);
    expect(res).toEqual({ ok: false, status: 413 });
  });

  it("derives distinct HKDF keys and binds AAD to userIdHash", () => {
    const keys = deriveLineKeys(MASTER_KEY_B64);
    expect(keys).not.toBeNull();
    expect(keys!.idKey.equals(keys!.encKey)).toBe(false);

    const lineUserId = "U0123456789abcdef0123456789abcdef";
    const userIdHash = hashLineUserId(keys!.idKey, lineUserId);
    expect(userIdHash).toMatch(/^[a-f0-9]{64}$/);

    const encrypted = encryptLineUserId(lineUserId, keys!.encKey, userIdHash);
    expect(encrypted.toString("utf8")).not.toContain(lineUserId);
    expect(decryptLineUserId(encrypted, keys!.encKey, userIdHash)).toBe(
      lineUserId,
    );

    // AAD tampering (different userIdHash) must fail
    const otherHash = hashLineUserId(
      keys!.idKey,
      "Uffffffffffffffffffffffffffffffff",
    );
    expect(decryptLineUserId(encrypted, keys!.encKey, otherHash)).toBeNull();

    // Ciphertext / tag bit flip must fail
    const tampered = Buffer.from(encrypted);
    tampered[tampered.length - 1] ^= 0xff;
    expect(decryptLineUserId(tampered, keys!.encKey, userIdHash)).toBeNull();

    // Wrong key must fail
    const otherKeys = deriveLineKeys(randomBytes(32).toString("base64"))!;
    expect(
      decryptLineUserId(encrypted, otherKeys.encKey, userIdHash),
    ).toBeNull();
  });
});

describe("Honmei star parser (Risshun boundary & no birthdate retention)", () => {
  it("parses multiple birthdate formats including full-width digits and matches ephemerisEngine", () => {
    const expected1985After = getHonmeiStar(
      new Date("1985-04-12T12:00:00+09:00"),
    ).classical;
    for (const input of [
      "1985-04-12",
      "1985/4/12",
      "19850412",
      "1985年4月12日",
      "１９８５年０４月１２日",
    ]) {
      const parsed = parseHonmeiInput(input);
      expect(parsed).toEqual({
        kind: "star",
        star: expected1985After,
        source: "birthdate",
      });
      // Result must never carry raw birthdate string
      expect(JSON.stringify(parsed)).not.toContain("1985");
    }
  });

  it("distinguishes before vs after Risshun accurately", () => {
    const before = parseHonmeiInput("1985-02-03");
    const after = parseHonmeiInput("1985-02-05");
    expect(before).toEqual({
      kind: "star",
      star: getHonmeiStar(new Date("1985-02-03T12:00:00+09:00")).classical,
      source: "birthdate",
    });
    expect(after).toEqual({
      kind: "star",
      star: getHonmeiStar(new Date("1985-02-05T12:00:00+09:00")).classical,
      source: "birthdate",
    });
    if (before.kind === "star" && after.kind === "star") {
      expect(before.star).not.toBe(after.star);
    }
  });

  it("asks Risshun confirmation for year-only input", () => {
    const res = parseHonmeiInput("１９８５年");
    expect(res.kind).toBe("year_ambiguous");
    if (res.kind === "year_ambiguous") {
      expect(res.year).toBe(1985);
      expect(res.beforeRisshun).not.toBe(res.afterRisshun);
    }
  });

  it("accepts direct star names, postback, and rejects impossible dates", () => {
    expect(parseHonmeiInput("三碧木星")).toEqual({
      kind: "star",
      star: 3,
      source: "name",
    });
    expect(parseHonmeiInput("star:9")).toEqual({
      kind: "star",
      star: 9,
      source: "postback",
    });
    expect(parseHonmeiInput("1985-02-30")).toEqual({ kind: "invalid" });
    expect(parseHonmeiInput("こんにちは")).toEqual({ kind: "invalid" });
  });
});

describe("Origin resolver (cities, prefectures, municipalities, postal codes)", () => {
  it("resolves 10 major cities and 47 prefectures", async () => {
    const nagoya = await resolveOriginInput("名古屋");
    expect(nagoya.kind).toBe("resolved");
    if (nagoya.kind === "resolved") {
      expect(nagoya.origin.originType).toBe("city");
      expect(nagoya.origin.originCode).toBe("nagoya");
      expect(nagoya.origin.originPref).toBe(23);
    }

    const aichi = await resolveOriginInput("愛知");
    expect(aichi.kind).toBe("resolved");
    if (aichi.kind === "resolved") {
      expect(aichi.origin.originType).toBe("pref");
      expect(aichi.origin.originCode).toBe("23");
      expect(aichi.origin.originPref).toBe(23);
    }
  });

  it("resolves unique municipalities, collapses designated cities, and disambiguates Fuchu", async () => {
    const shibuya = await resolveOriginInput("渋谷区");
    expect(shibuya.kind).toBe("resolved");
    if (shibuya.kind === "resolved") {
      expect(shibuya.origin.originType).toBe("area");
      expect(shibuya.origin.originPref).toBe(13);
    }

    const yokohama = await resolveOriginInput("横浜市");
    expect(yokohama.kind).toBe("resolved");
    if (yokohama.kind === "resolved") {
      expect(yokohama.origin.originPref).toBe(14);
      expect(yokohama.origin.originLabel).toBe("神奈川県横浜市");
    }

    const fuchu = await resolveOriginInput("府中市");
    expect(fuchu.kind).toBe("ambiguous");
    if (fuchu.kind === "ambiguous") {
      const labels = fuchu.candidates.map((c) => c.originLabel);
      expect(labels).toContain("東京都府中市");
      expect(labels).toContain("広島県府中市");
    }

    const postback = await resolveOriginInput("origin:area:13206");
    expect(postback.kind).toBe("resolved");
    if (postback.kind === "resolved") {
      expect(postback.origin.originLabel).toBe("東京都府中市");
    }
  });

  it("resolves 7-digit postal code to coarse municipality without retaining postal code or street", async () => {
    const res = await resolveOriginInput(
      "〒４６０ー０００１",
      async (code7) => {
        expect(code7).toBe("4600001");
        return {
          status: "found",
          record: {
            address: "愛知県名古屋市中区三の丸1丁目",
            lat: 35.1815,
            lon: 136.9066,
          },
        };
      },
    );
    expect(res.kind).toBe("resolved");
    if (res.kind === "resolved") {
      expect(res.origin.originType).toBe("area");
      expect(res.origin.originPref).toBe(23);
      expect(res.origin.originLabel).toBe("愛知県名古屋市中区");
      expect(JSON.stringify(res)).not.toContain("4600001");
      expect(JSON.stringify(res)).not.toContain("三の丸");
    }

    const unavailable = await resolveOriginInput("460-0001", async () => ({
      status: "unavailable",
    }));
    expect(unavailable).toEqual({ kind: "postal_unavailable" });
  });
});

describe("Flex Message builder (brand palette, URLs, copy rules)", () => {
  const origin = {
    originLabel: "名古屋",
    originPref: 23,
    originLon: 136.91,
  };
  const now = new Date("2026-12-28T06:37:00+09:00");

  it("builds valid Navy & Gold Flex cards obeying all brand & privacy rules", () => {
    const messages: LineOutboundMessage[] = [
      buildDailyMorningFlexMessage({ honmeiStar: 3, origin, now }),
      buildTodayReplyFlexMessage({ honmeiStar: 3, origin, now }),
      buildCurrentHourReplyFlexMessage({ honmeiStar: 3, origin, now }),
      buildTomorrowReplyFlexMessage({ honmeiStar: 3, origin, now }),
      buildAskStarMessage(true),
      buildAskYearRisshunMessage(1985, 7, 6),
      buildAskOriginMessage(3),
      buildRegistrationCompleteFlexMessage({
        honmeiStar: 3,
        origin,
        deliveryMode: "daily_push",
        quotaExceeded: false,
      }),
      buildRegistrationCompleteFlexMessage({
        honmeiStar: 3,
        origin,
        deliveryMode: "reply_only",
        quotaExceeded: true,
      }),
    ];

    for (const msg of messages) {
      const serialized = JSON.stringify(msg);
      // Prohibited phrasing must never appear
      expect(serialized).not.toMatch(/Cloud Palette\s*では/);
      // Birthdate / birthYear must never appear in any URL
      const urls = serialized.match(/https?:\/\/[^"\\]+/g) ?? [];
      for (const url of urls) {
        const parsed = new URL(url);
        expect(parsed.protocol).toBe("https:");
        expect(parsed.hostname).toBe("cloud-palette.com");
        expect(parsed.searchParams.has("birthYear")).toBe(false);
        expect(parsed.searchParams.has("birthDate")).toBe(false);
      }
      if (msg.type === "flex") {
        expect(msg.altText.length).toBeGreaterThan(10);
        expect(msg.altText.length).toBeLessThanOrEqual(400);
        expect(msg.contents.type).toBe("bubble");
        expect(msg.contents.header?.backgroundColor).toBe(
          LINE_BRAND_COLORS.navy,
        );
      }
    }

    const daily = buildDailyMorningFlexMessage({ honmeiStar: 3, origin, now });
    const dailyStrings = collectStrings(daily).join("\n");
    expect(dailyStrings).toContain(
      "https://cloud-palette.com/houi/today?star=3&pref=23",
    );
    expect(dailyStrings).toContain("占い上の目安");
    expect(dailyStrings).toContain("しるべ");
  });
});
