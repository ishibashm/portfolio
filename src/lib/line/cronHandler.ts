import { randomUUID } from "node:crypto";
import { addDays, jstToday } from "@/lib/reminders";
import { fetchMonthlyQuotaConsumption, pushLineMessage } from "./client";
import { LINE_LOG_RETENTION_DAYS, type LineDailyPushConfig } from "./config";
import { decryptLineUserId } from "./crypto";
import { buildDailyMorningFlexMessage } from "./flexBuilder";
import type { LineStore } from "./store";

export interface DailyPushRunResult {
  today: string;
  skipped?: "monthly_cap_reached" | "quota_check_failed";
  quotaError?: string;
  monthlyUsage: number | null;
  monthlyCap: number;
  maxPushUsers: number;
  sent: number;
  failed: number;
  paused: number;
  alreadyClaimed: number;
  purged: number;
}

/** 35 日を過ぎた配信の記録を消す。配信の設定や鍵が無くても動く。 */
export async function purgeExpiredPushLogs(
  store: Pick<LineStore, "purgeOldPushLogs">,
  now: Date = new Date(),
): Promise<number> {
  return store.purgeOldPushLogs(
    addDays(jstToday(now), -LINE_LOG_RETENTION_DAYS),
  );
}

/**
 * 毎朝 06:37 JST の自動配信バッチ本体。
 *
 * 1. LINE 公式 API（quota/consumption）で当月実績通数を確認（取得失敗時はフェイルクローズ）。
 * 2. 月間セーフティ上限（既定 180 通）と人数上限（既定 5 人・最大 6 人）を超えない件数だけ抽出。
 * 3. line_push_daily_log への INSERT ... ON CONFLICT DO NOTHING で 1 日 1 回冪等ロックを取得。
 * 4. X-Line-Retry-Key を付けて紺と金の Flex Message を 1 通送信。
 * 5. 恒久エラー（ブロック済み等）は自動で delivery_mode = 'paused' に切り替える。
 * 6. 35 日超の古い配信ログを削除する（配信が止まっている間は
 *    /api/cron/line-retention が消す。ここでの失敗は配信の結果に影響させない）。
 */
export async function runDailyLinePush(params: {
  config: Extract<LineDailyPushConfig, { enabled: true }>;
  store: LineStore;
  fetcher?: typeof fetch;
  now?: Date;
  uuidGenerator?: () => string;
}): Promise<DailyPushRunResult> {
  const {
    config,
    store,
    fetcher = fetch,
    now = new Date(),
    uuidGenerator = randomUUID,
  } = params;

  const today = jstToday(now);

  const quota = await fetchMonthlyQuotaConsumption(config.accessToken, fetcher);
  if (!quota.ok) {
    const purged = await purgeExpiredPushLogs(store, now).catch(() => 0);
    return {
      today,
      skipped: "quota_check_failed",
      quotaError: quota.reason,
      monthlyUsage: null,
      monthlyCap: config.monthlyPushCap,
      maxPushUsers: config.maxPushUsers,
      sent: 0,
      failed: 0,
      paused: 0,
      alreadyClaimed: 0,
      purged,
    };
  }

  const remainingQuota = config.monthlyPushCap - quota.totalUsage;
  if (remainingQuota <= 0 || config.maxPushUsers <= 0) {
    const purged = await purgeExpiredPushLogs(store, now).catch(() => 0);
    return {
      today,
      skipped: "monthly_cap_reached",
      monthlyUsage: quota.totalUsage,
      monthlyCap: config.monthlyPushCap,
      maxPushUsers: config.maxPushUsers,
      sent: 0,
      failed: 0,
      paused: 0,
      alreadyClaimed: 0,
      purged,
    };
  }

  const batchLimit = Math.min(config.maxPushUsers, remainingQuota);
  const due = await store.listDueDailyPushSubscribers(today, batchLimit);

  let sent = 0;
  let failed = 0;
  let paused = 0;
  let alreadyClaimed = 0;

  for (const sub of due) {
    if (
      sub.honmeiStar === null ||
      sub.originLabel === null ||
      sub.originPref === null ||
      sub.originLon === null
    ) {
      continue;
    }

    const retryKey = uuidGenerator();
    const claimed = await store.claimDailyPush(
      today,
      sub.userIdHash,
      retryKey,
      now,
    );
    if (!claimed) {
      alreadyClaimed++;
      continue;
    }

    const lineUserId = decryptLineUserId(
      sub.userIdEnc,
      config.keys.encKey,
      sub.userIdHash,
    );
    if (!lineUserId) {
      await store.markDailyPushResult(
        today,
        sub.userIdHash,
        "failed",
        false,
        now,
      );
      failed++;
      continue;
    }

    const message = buildDailyMorningFlexMessage({
      honmeiStar: sub.honmeiStar,
      origin: {
        originLabel: sub.originLabel,
        originPref: sub.originPref,
        originLon: sub.originLon,
      },
      now,
    });

    const pushed = await pushLineMessage(
      config.accessToken,
      lineUserId,
      [message],
      retryKey,
      fetcher,
    );

    if (pushed.ok) {
      await store.markDailyPushResult(today, sub.userIdHash, "sent", true, now);
      sent++;
    } else {
      await store.markDailyPushResult(
        today,
        sub.userIdHash,
        "failed",
        false,
        now,
      );
      failed++;
      if (pushed.permanent) {
        await store.setDeliveryMode(sub.userIdHash, "paused", now);
        paused++;
      }
    }
  }

  const purged = await purgeExpiredPushLogs(store, now).catch(() => 0);

  return {
    today,
    monthlyUsage: quota.totalUsage + sent,
    monthlyCap: config.monthlyPushCap,
    maxPushUsers: config.maxPushUsers,
    sent,
    failed,
    paused,
    alreadyClaimed,
    purged,
  };
}
