import type { OriginType, PostalLookup } from "./parsers";

export type LineDeliveryMode = "daily_push" | "reply_only" | "paused";
export type LineDialogState = "awaiting_star" | "awaiting_origin" | null;
export type LinePushLogStatus = "sending" | "sent" | "failed" | "skipped";

export interface LineSubscriberRecord {
  userIdHash: string;
  userIdEnc: Buffer;
  honmeiStar: number | null;
  originType: OriginType | null;
  originCode: string | null;
  originLabel: string | null;
  originPref: number | null;
  originLon: number | null;
  deliveryMode: LineDeliveryMode;
  dialogState: LineDialogState;
  lastPushedDate: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface UpsertDraftInput {
  userIdHash: string;
  userIdEnc: Buffer;
  honmeiStar?: number | null;
  dialogState: LineDialogState;
  defaultDeliveryMode: LineDeliveryMode;
  now: Date;
}

export interface CompleteRegistrationInput {
  userIdHash: string;
  userIdEnc: Buffer;
  honmeiStar: number;
  originType: OriginType;
  originCode: string;
  originLabel: string;
  originPref: number;
  originLon: number;
  maxPushUsers: number;
  now: Date;
}

export interface CompleteRegistrationResult {
  subscriber: LineSubscriberRecord;
  assignedMode: LineDeliveryMode;
  quotaExceeded: boolean;
}

export interface LineStore {
  getSubscriber(userIdHash: string): Promise<LineSubscriberRecord | null>;
  upsertDraft(input: UpsertDraftInput): Promise<LineSubscriberRecord>;
  completeRegistrationWithQuota(
    input: CompleteRegistrationInput,
  ): Promise<CompleteRegistrationResult>;
  setDeliveryMode(
    userIdHash: string,
    mode: LineDeliveryMode,
    now: Date,
  ): Promise<boolean>;
  deleteSubscriber(userIdHash: string): Promise<boolean>;
  listDueDailyPushSubscribers(
    todayJst: string,
    limit: number,
  ): Promise<LineSubscriberRecord[]>;
  claimDailyPush(
    dayJst: string,
    userIdHash: string,
    retryKey: string,
    now: Date,
  ): Promise<boolean>;
  markDailyPushResult(
    dayJst: string,
    userIdHash: string,
    status: Exclude<LinePushLogStatus, "sending">,
    updateLastPushedDate: boolean,
    now: Date,
  ): Promise<void>;
  purgeOldPushLogs(cutoffDayJst: string): Promise<number>;
  lookupPostalCode: PostalLookup;
}

export type LineDbClient = {
  $queryRaw: <T = unknown>(
    strings: TemplateStringsArray,
    ...values: unknown[]
  ) => Promise<T>;
  $executeRaw: (
    strings: TemplateStringsArray,
    ...values: unknown[]
  ) => Promise<number>;
  $transaction: <T>(fn: (tx: LineDbTx) => Promise<T>) => Promise<T>;
};

export type LineDbTx = Pick<LineDbClient, "$queryRaw" | "$executeRaw">;

type RawSubscriberRow = {
  user_id_hash: string;
  user_id_enc: Uint8Array | Buffer;
  honmei_star: number | null;
  origin_type: string | null;
  origin_code: string | null;
  origin_label: string | null;
  origin_pref: number | null;
  origin_lon: number | null;
  delivery_mode: string;
  dialog_state: string | null;
  last_pushed_date: string | null;
  created_at: Date | string;
  updated_at: Date | string;
};

const LINE_QUOTA_ADVISORY_LOCK_KEY = 842917301;

function toDate(value: Date | string): Date {
  return value instanceof Date ? value : new Date(value);
}

function mapSubscriberRow(raw: RawSubscriberRow): LineSubscriberRecord {
  return {
    userIdHash: String(raw.user_id_hash).trim(),
    userIdEnc: Buffer.from(raw.user_id_enc),
    honmeiStar: raw.honmei_star === null ? null : Number(raw.honmei_star),
    originType: (raw.origin_type as OriginType | null) ?? null,
    originCode: raw.origin_code,
    originLabel: raw.origin_label,
    originPref: raw.origin_pref === null ? null : Number(raw.origin_pref),
    originLon: raw.origin_lon === null ? null : Number(raw.origin_lon),
    deliveryMode: raw.delivery_mode as LineDeliveryMode,
    dialogState: (raw.dialog_state as LineDialogState) ?? null,
    lastPushedDate: raw.last_pushed_date
      ? String(raw.last_pushed_date).trim()
      : null,
    createdAt: toDate(raw.created_at),
    updatedAt: toDate(raw.updated_at),
  };
}

async function resolveDb(injected?: LineDbClient): Promise<LineDbClient> {
  if (injected) return injected;
  return (await import("@/lib/prisma")).default as unknown as LineDbClient;
}

/**
 * Prisma の Raw SQL による LineStore 実装。
 * 5 人上限の割り当ては pg_advisory_xact_lock により同時登録の競合を直列化する。
 */
export function createPrismaLineStore(injectedDb?: LineDbClient): LineStore {
  return {
    async getSubscriber(userIdHash) {
      const db = await resolveDb(injectedDb);
      const rows = await db.$queryRaw<RawSubscriberRow[]>`
        SELECT
          user_id_hash,
          user_id_enc,
          honmei_star,
          origin_type,
          origin_code,
          origin_label,
          origin_pref,
          origin_lon,
          delivery_mode,
          dialog_state,
          last_pushed_date,
          created_at,
          updated_at
        FROM line_subscribers
        WHERE user_id_hash = ${userIdHash}
        LIMIT 1
      `;
      return rows[0] ? mapSubscriberRow(rows[0]) : null;
    },

    async upsertDraft(input) {
      const db = await resolveDb(injectedDb);
      const star = input.honmeiStar ?? null;
      const rows = await db.$queryRaw<RawSubscriberRow[]>`
        INSERT INTO line_subscribers (
          user_id_hash,
          user_id_enc,
          honmei_star,
          delivery_mode,
          dialog_state,
          created_at,
          updated_at
        )
        VALUES (
          ${input.userIdHash},
          ${input.userIdEnc},
          ${star},
          ${input.defaultDeliveryMode},
          ${input.dialogState},
          ${input.now},
          ${input.now}
        )
        ON CONFLICT (user_id_hash) DO UPDATE
        SET user_id_enc = EXCLUDED.user_id_enc,
            honmei_star = COALESCE(EXCLUDED.honmei_star, line_subscribers.honmei_star),
            dialog_state = EXCLUDED.dialog_state,
            updated_at = EXCLUDED.updated_at
        RETURNING
          user_id_hash,
          user_id_enc,
          honmei_star,
          origin_type,
          origin_code,
          origin_label,
          origin_pref,
          origin_lon,
          delivery_mode,
          dialog_state,
          last_pushed_date,
          created_at,
          updated_at
      `;
      return mapSubscriberRow(rows[0]);
    },

    async completeRegistrationWithQuota(input) {
      const db = await resolveDb(injectedDb);
      return db.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT pg_advisory_xact_lock(${LINE_QUOTA_ADVISORY_LOCK_KEY})::text`;
        const countRows = await tx.$queryRaw<{ count: string | number }[]>`
          SELECT COUNT(*)::int AS count
          FROM line_subscribers
          WHERE delivery_mode = 'daily_push'
            AND user_id_hash <> ${input.userIdHash}
        `;
        const otherDailyCount = Number(countRows[0]?.count ?? 0);
        const canDailyPush = otherDailyCount < input.maxPushUsers;
        const assignedMode: LineDeliveryMode = canDailyPush
          ? "daily_push"
          : "reply_only";

        const rows = await tx.$queryRaw<RawSubscriberRow[]>`
          INSERT INTO line_subscribers (
            user_id_hash,
            user_id_enc,
            honmei_star,
            origin_type,
            origin_code,
            origin_label,
            origin_pref,
            origin_lon,
            delivery_mode,
            dialog_state,
            created_at,
            updated_at
          )
          VALUES (
            ${input.userIdHash},
            ${input.userIdEnc},
            ${input.honmeiStar},
            ${input.originType},
            ${input.originCode},
            ${input.originLabel},
            ${input.originPref},
            ${input.originLon},
            ${assignedMode},
            NULL,
            ${input.now},
            ${input.now}
          )
          ON CONFLICT (user_id_hash) DO UPDATE
          SET user_id_enc = EXCLUDED.user_id_enc,
              honmei_star = EXCLUDED.honmei_star,
              origin_type = EXCLUDED.origin_type,
              origin_code = EXCLUDED.origin_code,
              origin_label = EXCLUDED.origin_label,
              origin_pref = EXCLUDED.origin_pref,
              origin_lon = EXCLUDED.origin_lon,
              delivery_mode = EXCLUDED.delivery_mode,
              dialog_state = NULL,
              updated_at = EXCLUDED.updated_at
          RETURNING
            user_id_hash,
            user_id_enc,
            honmei_star,
            origin_type,
            origin_code,
            origin_label,
            origin_pref,
            origin_lon,
            delivery_mode,
            dialog_state,
            last_pushed_date,
            created_at,
            updated_at
        `;
        return {
          subscriber: mapSubscriberRow(rows[0]),
          assignedMode,
          quotaExceeded: !canDailyPush,
        };
      });
    },

    async setDeliveryMode(userIdHash, mode, now) {
      const db = await resolveDb(injectedDb);
      const count = await db.$executeRaw`
        UPDATE line_subscribers
        SET delivery_mode = ${mode},
            dialog_state = NULL,
            updated_at = ${now}
        WHERE user_id_hash = ${userIdHash}
      `;
      return count > 0;
    },

    async deleteSubscriber(userIdHash) {
      const db = await resolveDb(injectedDb);
      const count = await db.$executeRaw`
        DELETE FROM line_subscribers
        WHERE user_id_hash = ${userIdHash}
      `;
      return count > 0;
    },

    async listDueDailyPushSubscribers(todayJst, limit) {
      if (limit <= 0) return [];
      const db = await resolveDb(injectedDb);
      const rows = await db.$queryRaw<RawSubscriberRow[]>`
        SELECT
          user_id_hash,
          user_id_enc,
          honmei_star,
          origin_type,
          origin_code,
          origin_label,
          origin_pref,
          origin_lon,
          delivery_mode,
          dialog_state,
          last_pushed_date,
          created_at,
          updated_at
        FROM line_subscribers
        WHERE delivery_mode = 'daily_push'
          AND honmei_star IS NOT NULL
          AND origin_lon IS NOT NULL
          AND origin_pref IS NOT NULL
          AND origin_label IS NOT NULL
          AND (last_pushed_date IS NULL OR last_pushed_date <> ${todayJst})
        ORDER BY created_at ASC
        LIMIT ${limit}
      `;
      return rows.map(mapSubscriberRow);
    },

    async claimDailyPush(dayJst, userIdHash, retryKey, now) {
      const db = await resolveDb(injectedDb);
      const rows = await db.$queryRaw<{ user_id_hash: string }[]>`
        INSERT INTO line_push_daily_log (
          day_jst,
          user_id_hash,
          retry_key,
          status,
          created_at
        )
        VALUES (
          ${dayJst},
          ${userIdHash},
          ${retryKey}::uuid,
          'sending',
          ${now}
        )
        ON CONFLICT (day_jst, user_id_hash) DO NOTHING
        RETURNING user_id_hash
      `;
      return rows.length === 1;
    },

    async markDailyPushResult(
      dayJst,
      userIdHash,
      status,
      updateLastPushedDate,
      now,
    ) {
      const db = await resolveDb(injectedDb);
      await db.$executeRaw`
        UPDATE line_push_daily_log
        SET status = ${status}
        WHERE day_jst = ${dayJst} AND user_id_hash = ${userIdHash}
      `;
      if (updateLastPushedDate) {
        await db.$executeRaw`
          UPDATE line_subscribers
          SET last_pushed_date = ${dayJst},
              updated_at = ${now}
          WHERE user_id_hash = ${userIdHash}
        `;
      }
    },

    async purgeOldPushLogs(cutoffDayJst) {
      const db = await resolveDb(injectedDb);
      return db.$executeRaw`
        DELETE FROM line_push_daily_log
        WHERE day_jst < ${cutoffDayJst}
      `;
    },

    async lookupPostalCode(code7) {
      try {
        const db = await resolveDb(injectedDb);
        const rows = await db.$queryRaw<
          { address: string; lat: number | null; lon: number | null }[]
        >`
          SELECT address, lat, lon
          FROM postal_codes
          WHERE code = ${code7}
          LIMIT 1
        `;
        if (!rows[0]) return { status: "not_found" };
        return {
          status: "found",
          record: {
            address: rows[0].address,
            lat: rows[0].lat,
            lon: rows[0].lon,
          },
        };
      } catch {
        return { status: "unavailable" };
      }
    },
  };
}
