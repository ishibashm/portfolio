import { TtlCache } from "@/lib/apiGuard";
import { replyLineMessage } from "./client";
import { LINE_EVENT_DEDUPE_TTL_MS, type LineBotConfig } from "./config";
import { encryptLineUserId, hashLineUserId } from "./crypto";
import {
  buildAskOriginMessage,
  buildAskStarMessage,
  buildAskYearRisshunMessage,
  buildCurrentHourReplyFlexMessage,
  buildDeletedMessage,
  buildHelpMessage,
  buildNotRegisteredMessage,
  buildOriginCandidatesMessage,
  buildPausedMessage,
  buildRegistrationCompleteFlexMessage,
  buildTodayReplyFlexMessage,
  buildTomorrowReplyFlexMessage,
  type LineOutboundMessage,
} from "./flexBuilder";
import { parseHonmeiInput, resolveOriginInput } from "./parsers";
import type { LineStore, LineSubscriberRecord } from "./store";

export interface LineWebhookEvent {
  type: string;
  webhookEventId?: string;
  replyToken?: string;
  source?: {
    type?: string;
    userId?: string;
  };
  message?: {
    type?: string;
    text?: string;
  };
  postback?: {
    data?: string;
  };
}

export interface LineWebhookPayload {
  events?: LineWebhookEvent[];
}

export interface WebhookProcessStats {
  processed: number;
  deduped: number;
  replied: number;
  deleted: number;
  ignored: number;
}

const defaultDedupeCache = new TtlCache<true>(LINE_EVENT_DEDUPE_TTL_MS, 2000);

function isRegistered(
  sub: LineSubscriberRecord | null,
): sub is LineSubscriberRecord & {
  honmeiStar: number;
  originLabel: string;
  originPref: number;
  originLon: number;
} {
  return Boolean(
    sub &&
    sub.honmeiStar !== null &&
    sub.originLabel !== null &&
    sub.originPref !== null &&
    sub.originLon !== null,
  );
}

function normalizeCommand(raw: string): string {
  return raw.normalize("NFKC").replace(/\s+/g, "").trim();
}

async function handleTextOrPostback(params: {
  inputText: string;
  isPostback: boolean;
  lineUserId: string;
  userIdHash: string;
  config: Extract<LineBotConfig, { enabled: true }>;
  store: LineStore;
  now: Date;
}): Promise<LineOutboundMessage[]> {
  const { inputText, isPostback, lineUserId, userIdHash, config, store, now } =
    params;
  const cmd = normalizeCommand(inputText);
  const existing = await store.getSubscriber(userIdHash);

  // Explicit commands always take precedence over dialog state.
  if (!isPostback) {
    if (["設定", "登録", "はじめる", "設定変更"].includes(cmd)) {
      const enc = encryptLineUserId(lineUserId, config.keys.encKey, userIdHash);
      await store.upsertDraft({
        userIdHash,
        userIdEnc: enc,
        dialogState: "awaiting_star",
        defaultDeliveryMode: existing?.deliveryMode ?? "reply_only",
        now,
      });
      return [buildAskStarMessage(false)];
    }

    if (["配信停止", "停止"].includes(cmd)) {
      await store.setDeliveryMode(userIdHash, "paused", now);
      return [buildPausedMessage()];
    }

    if (["データ削除", "登録削除", "削除"].includes(cmd)) {
      await store.deleteSubscriber(userIdHash);
      return [buildDeletedMessage()];
    }

    if (["今日の方位", "今日"].includes(cmd)) {
      if (!isRegistered(existing)) return [buildNotRegisteredMessage()];
      return [
        buildTodayReplyFlexMessage({
          honmeiStar: existing.honmeiStar,
          origin: {
            originLabel: existing.originLabel,
            originPref: existing.originPref,
            originLon: existing.originLon,
          },
          now,
        }),
      ];
    }

    if (["今の時間", "今", "今の方位"].includes(cmd)) {
      if (!isRegistered(existing)) return [buildNotRegisteredMessage()];
      return [
        buildCurrentHourReplyFlexMessage({
          honmeiStar: existing.honmeiStar,
          origin: {
            originLabel: existing.originLabel,
            originPref: existing.originPref,
            originLon: existing.originLon,
          },
          now,
        }),
      ];
    }

    if (["明日の方位", "明日"].includes(cmd)) {
      if (!isRegistered(existing)) return [buildNotRegisteredMessage()];
      return [
        buildTomorrowReplyFlexMessage({
          honmeiStar: existing.honmeiStar,
          origin: {
            originLabel: existing.originLabel,
            originPref: existing.originPref,
            originLon: existing.originLon,
          },
          now,
        }),
      ];
    }
  }

  // Postback star:<1-9> or dialog awaiting_star
  if (
    (isPostback && inputText.startsWith("star:")) ||
    existing?.dialogState === "awaiting_star"
  ) {
    const parsed = parseHonmeiInput(inputText);
    if (parsed.kind === "star") {
      const enc = encryptLineUserId(lineUserId, config.keys.encKey, userIdHash);
      await store.upsertDraft({
        userIdHash,
        userIdEnc: enc,
        honmeiStar: parsed.star,
        dialogState: "awaiting_origin",
        defaultDeliveryMode: existing?.deliveryMode ?? "reply_only",
        now,
      });
      return [buildAskOriginMessage(parsed.star)];
    }
    if (parsed.kind === "year_ambiguous") {
      return [
        buildAskYearRisshunMessage(
          parsed.year,
          parsed.beforeRisshun,
          parsed.afterRisshun,
        ),
      ];
    }
    return [
      {
        type: "text",
        text: "生年月日（例：1985-04-12）または下のボタンから本命星を選んでください。",
        quickReply: buildAskStarMessage(false).quickReply,
      },
    ];
  }

  // Postback origin:* or dialog awaiting_origin
  if (
    ((isPostback && inputText.startsWith("origin:")) ||
      existing?.dialogState === "awaiting_origin") &&
    existing?.honmeiStar !== null &&
    existing?.honmeiStar !== undefined
  ) {
    const resolved = await resolveOriginInput(
      inputText,
      store.lookupPostalCode,
    );
    if (resolved.kind === "resolved") {
      const enc = encryptLineUserId(lineUserId, config.keys.encKey, userIdHash);
      const completed = await store.completeRegistrationWithQuota({
        userIdHash,
        userIdEnc: enc,
        honmeiStar: existing.honmeiStar,
        originType: resolved.origin.originType,
        originCode: resolved.origin.originCode,
        originLabel: resolved.origin.originLabel,
        originPref: resolved.origin.originPref,
        originLon: resolved.origin.originLon,
        maxPushUsers: config.maxPushUsers,
        now,
      });
      return [
        buildRegistrationCompleteFlexMessage({
          honmeiStar: existing.honmeiStar,
          origin: {
            originLabel: resolved.origin.originLabel,
            originPref: resolved.origin.originPref,
          },
          deliveryMode: completed.assignedMode,
          quotaExceeded: completed.quotaExceeded,
        }),
      ];
    }
    if (resolved.kind === "ambiguous") {
      return [buildOriginCandidatesMessage(resolved.candidates)];
    }
    if (resolved.kind === "too_many") {
      return [
        {
          type: "text",
          text: `候補が ${resolved.count} 件見つかりました。都道府県名もあわせて送ってください（例：東京都府中市、神奈川県横浜市）。`,
          quickReply: buildAskOriginMessage(existing.honmeiStar).quickReply,
        },
      ];
    }
    if (resolved.kind === "postal_unavailable") {
      return [
        {
          type: "text",
          text: "いま郵便番号の検索が混み合っています。都道府県名・市区町村名、または下の代表都市から選んでください。",
          quickReply: buildAskOriginMessage(existing.honmeiStar).quickReply,
        },
      ];
    }
    return [
      {
        type: "text",
        text: "その地名を見つけられませんでした。代表都市・都道府県名・市区町村名・7桁郵便番号のいずれかを送ってください。",
        quickReply: buildAskOriginMessage(existing.honmeiStar).quickReply,
      },
    ];
  }

  return [buildHelpMessage()];
}

export async function processLineWebhookEvents(params: {
  events: readonly LineWebhookEvent[];
  config: Extract<LineBotConfig, { enabled: true }>;
  store: LineStore;
  fetcher?: typeof fetch;
  dedupeCache?: TtlCache<true>;
  now?: Date;
}): Promise<WebhookProcessStats> {
  const {
    events,
    config,
    store,
    fetcher = fetch,
    dedupeCache = defaultDedupeCache,
    now = new Date(),
  } = params;

  const stats: WebhookProcessStats = {
    processed: 0,
    deduped: 0,
    replied: 0,
    deleted: 0,
    ignored: 0,
  };

  for (const event of events) {
    if (event.webhookEventId) {
      if (dedupeCache.get(event.webhookEventId, now.getTime())) {
        stats.deduped++;
        continue;
      }
      dedupeCache.set(event.webhookEventId, true, now.getTime());
    }

    const lineUserId = event.source?.userId;
    if (!lineUserId) {
      stats.ignored++;
      continue;
    }
    const userIdHash = hashLineUserId(config.keys.idKey, lineUserId);

    if (event.type === "unfollow") {
      await store.deleteSubscriber(userIdHash);
      stats.deleted++;
      stats.processed++;
      continue;
    }

    if (event.type === "follow") {
      const enc = encryptLineUserId(lineUserId, config.keys.encKey, userIdHash);
      await store.upsertDraft({
        userIdHash,
        userIdEnc: enc,
        dialogState: "awaiting_star",
        defaultDeliveryMode: "reply_only",
        now,
      });
      if (event.replyToken) {
        const res = await replyLineMessage(
          config.accessToken,
          event.replyToken,
          [buildAskStarMessage(true)],
          fetcher,
        );
        if (res.ok) stats.replied++;
      }
      stats.processed++;
      continue;
    }

    if (event.type === "postback" && event.postback?.data) {
      const messages = await handleTextOrPostback({
        inputText: event.postback.data,
        isPostback: true,
        lineUserId,
        userIdHash,
        config,
        store,
        now,
      });
      if (event.replyToken && messages.length > 0) {
        const res = await replyLineMessage(
          config.accessToken,
          event.replyToken,
          messages,
          fetcher,
        );
        if (res.ok) stats.replied++;
      }
      stats.processed++;
      continue;
    }

    if (event.type === "message") {
      if (
        event.message?.type !== "text" ||
        typeof event.message.text !== "string"
      ) {
        if (event.replyToken) {
          const res = await replyLineMessage(
            config.accessToken,
            event.replyToken,
            [buildHelpMessage()],
            fetcher,
          );
          if (res.ok) stats.replied++;
        }
        stats.processed++;
        continue;
      }

      const messages = await handleTextOrPostback({
        inputText: event.message.text,
        isPostback: false,
        lineUserId,
        userIdHash,
        config,
        store,
        now,
      });
      if (event.replyToken && messages.length > 0) {
        const res = await replyLineMessage(
          config.accessToken,
          event.replyToken,
          messages,
          fetcher,
        );
        if (res.ok) stats.replied++;
      }
      stats.processed++;
      continue;
    }

    stats.ignored++;
  }

  return stats;
}
