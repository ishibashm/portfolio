import { deriveLineKeys, type LineDerivedKeys } from "./crypto";

export const LINE_API_BASE = "https://api.line.me";
export const LINE_DAILY_PUSH_DEFAULT_MAX_USERS = 5;
export const LINE_DAILY_PUSH_HARD_MAX_USERS = 6;
export const LINE_MONTHLY_PUSH_DEFAULT_CAP = 180;
export const LINE_MONTHLY_PUSH_HARD_CAP = 200;
export const LINE_WEBHOOK_MAX_BYTES = 64 * 1024;
export const LINE_LOG_RETENTION_DAYS = 35;
/** 毎朝の配信の入口。Cloud Scheduler の OIDC トークンの宛先（audience）も同じ値にする。 */
export const LINE_DAILY_CRON_URL =
  "https://cloud-palette.com/api/cron/line-daily-houi";
/** 毎朝の配信を起動してよいサービスアカウント（この用途だけ。権限は付けない）。 */
export const LINE_SCHEDULER_SERVICE_ACCOUNT =
  "line-daily-scheduler@blog-471319.iam.gserviceaccount.com";
export const LINE_EVENT_DEDUPE_TTL_MS = 5 * 60 * 1000;

type Env = Record<string, string | undefined>;

function readBoundedInt(
  raw: string | undefined,
  fallback: number,
  min: number,
  max: number,
): number {
  const trimmed = raw?.trim();
  if (!trimmed || !/^\d+$/.test(trimmed)) return fallback;
  const parsed = Number(trimmed);
  if (!Number.isSafeInteger(parsed)) return fallback;
  return Math.min(Math.max(parsed, min), max);
}

export function linePushLimits(env: Env = process.env): {
  maxPushUsers: number;
  monthlyPushCap: number;
} {
  return {
    maxPushUsers: readBoundedInt(
      env.LINE_DAILY_PUSH_MAX_USERS,
      LINE_DAILY_PUSH_DEFAULT_MAX_USERS,
      0,
      LINE_DAILY_PUSH_HARD_MAX_USERS,
    ),
    monthlyPushCap: readBoundedInt(
      env.LINE_MONTHLY_PUSH_CAP,
      LINE_MONTHLY_PUSH_DEFAULT_CAP,
      0,
      LINE_MONTHLY_PUSH_HARD_CAP,
    ),
  };
}

export type LineBotConfig =
  | {
      enabled: true;
      channelSecret: string;
      accessToken: string;
      keys: LineDerivedKeys;
      maxPushUsers: number;
      monthlyPushCap: number;
    }
  | {
      enabled: false;
      reason:
        | "disabled"
        | "secret_missing"
        | "token_missing"
        | "enc_key_invalid";
    };

/**
 * 「毎日吉方位」の登録を受け付けているか。サイトの説明文の切り替えに使う。
 * 頁はビルド時に作られるので、旗を変えて出し直した時点で文も変わる
 * （鍵はビルドに渡らないため、ここでは見ない）。
 */
export function lineRegistrationOpen(env: Env = process.env): boolean {
  return env.LINE_BOT_ENABLED === "true";
}

/**
 * Webhook 応答（Reply API + 登録対話）の有効状態と鍵を読む。
 * LINE_BOT_ENABLED === "true" かつ必須 3 鍵がそろったときだけ有効。
 */
export function lineBotConfig(env: Env = process.env): LineBotConfig {
  if (env.LINE_BOT_ENABLED !== "true") {
    return { enabled: false, reason: "disabled" };
  }
  const channelSecret = env.LINE_CHANNEL_SECRET?.trim();
  if (!channelSecret) {
    return { enabled: false, reason: "secret_missing" };
  }
  const accessToken = env.LINE_CHANNEL_ACCESS_TOKEN?.trim();
  if (!accessToken) {
    return { enabled: false, reason: "token_missing" };
  }
  const keys = deriveLineKeys(env.LINE_SUBSCRIBER_ENC_KEY);
  if (!keys) {
    return { enabled: false, reason: "enc_key_invalid" };
  }
  return {
    enabled: true,
    channelSecret,
    accessToken,
    keys,
    ...linePushLimits(env),
  };
}

export type LineDailyPushConfig =
  | {
      enabled: true;
      accessToken: string;
      keys: LineDerivedKeys;
      maxPushUsers: number;
      monthlyPushCap: number;
    }
  | {
      enabled: false;
      reason: "disabled" | "token_missing" | "enc_key_invalid";
    };

/**
 * 毎朝 06:37 JST 自動配信（Push API）の有効状態と鍵を読む。
 * 無料枠運用（0 円）のため PAID_APIS_DISABLED とは独立させ、
 * LINE_DAILY_PUSH_ENABLED === "true" で明示的に制御する。
 */
export function lineDailyPushConfig(
  env: Env = process.env,
): LineDailyPushConfig {
  if (env.LINE_DAILY_PUSH_ENABLED !== "true") {
    return { enabled: false, reason: "disabled" };
  }
  const accessToken = env.LINE_CHANNEL_ACCESS_TOKEN?.trim();
  if (!accessToken) {
    return { enabled: false, reason: "token_missing" };
  }
  const keys = deriveLineKeys(env.LINE_SUBSCRIBER_ENC_KEY);
  if (!keys) {
    return { enabled: false, reason: "enc_key_invalid" };
  }
  return {
    enabled: true,
    accessToken,
    keys,
    ...linePushLimits(env),
  };
}
