import { TtlCache } from "@/lib/apiGuard";
import { jstToday } from "@/lib/reminders";
import { replyLineMessage } from "./client";
import { LINE_EVENT_DEDUPE_TTL_MS, type LineBotConfig } from "./config";
import { encryptLineUserId, hashLineUserId } from "./crypto";
import {
  buildAskOriginMessage,
  buildAskStarMessage,
  buildAskYearRisshunMessage,
  buildCurrentHourReplyFlexMessage,
  buildDeleteFailedMessage,
  buildDeletedMessage,
  buildHelpMessage,
  buildNotRegisteredMessage,
  buildOriginCandidatesMessage,
  buildPausedMessage,
  buildRegistrationCompleteFlexMessage,
  buildTodayReplyFlexMessage,
  buildTomorrowReplyFlexMessage,
  buildTypeOriginMessage,
  type LineOutboundMessage,
} from "./flexBuilder";
import {
  parseHonmeiInput,
  resolveOriginInput,
  splitStarAndOrigin,
  starDisplayName,
  type OriginResolveResult,
  type ResolvedOrigin,
} from "./parsers";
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
  /** 処理に失敗したイベント。1 件でもあれば route が 500 を返す。 */
  failed: number;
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

  // 登録を読めないときでも試せるよう、読む前に扱う。
  if (!isPostback && ["データ削除", "登録削除", "削除"].includes(cmd)) {
    try {
      await store.deleteSubscriberData(userIdHash);
      return [buildDeletedMessage()];
    } catch {
      console.error(
        JSON.stringify({ severity: "ERROR", event: "line_data_delete_failed" }),
      );
      return [buildDeleteFailedMessage()];
    }
  }

  const existing = await store.getSubscriber(userIdHash);

  // 決まった言葉を、本命星や地名の読み取りより先に見る。
  if (!isPostback) {
    if (["設定", "登録", "はじめる", "設定変更"].includes(cmd)) {
      return [buildAskStarMessage(false)];
    }

    if (["配信停止", "停止"].includes(cmd)) {
      await store.setDeliveryMode(userIdHash, "paused", now);
      return [buildPausedMessage()];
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

  const complete = async (star: number, origin: ResolvedOrigin) => {
    const completed = await store.completeRegistrationWithQuota({
      userIdHash,
      userIdEnc: encryptLineUserId(lineUserId, config.keys.encKey, userIdHash),
      honmeiStar: star,
      ...origin,
      maxPushUsers: config.maxPushUsers,
      todayJst: jstToday(now),
      now,
    });
    return [
      buildRegistrationCompleteFlexMessage({
        honmeiStar: star,
        origin,
        deliveryMode: completed.assignedMode,
        quotaExceeded: completed.quotaExceeded,
      }),
    ];
  };

  if (isPostback) {
    const register = /^reg:([1-9]):((?:city|pref|area):[a-z0-9]+)$/.exec(
      inputText,
    );
    if (register) {
      const star = Number(register[1]);
      const resolved = await resolveOriginInput(`origin:${register[2]}`);
      return resolved.kind === "resolved"
        ? complete(star, resolved.origin)
        : [buildAskOriginMessage(star)];
    }
    const typing = /^typing:([1-9])$/.exec(inputText);
    if (typing) return [buildTypeOriginMessage(Number(typing[1]))];
  }

  // 本命星と出発地が 1 通にそろっている
  const both = splitStarAndOrigin(inputText);
  if (both) {
    const resolved = await resolveOriginInput(
      both.originText,
      store.lookupPostalCode,
    );
    return resolved.kind === "resolved"
      ? complete(both.star, resolved.origin)
      : [originRetryMessage(resolved, both.star)];
  }

  // 本命星だけ。何も保存せず、次のボタンに本命星を持たせる
  const parsed = parseHonmeiInput(inputText);
  if (parsed.kind === "star") return [buildAskOriginMessage(parsed.star)];
  if (parsed.kind === "year_ambiguous") {
    return [
      buildAskYearRisshunMessage(
        parsed.year,
        parsed.beforeRisshun,
        parsed.afterRisshun,
      ),
    ];
  }

  // 出発地だけ。同じく、次のボタンに出発地を持たせて本命星を尋ねる
  const resolved = await resolveOriginInput(inputText, store.lookupPostalCode);
  if (resolved.kind === "resolved") {
    return [buildAskStarMessage(false, resolved.origin)];
  }
  if (resolved.kind !== "not_found") return [originRetryMessage(resolved)];
  if (isRegistered(existing)) return [buildHelpMessage()];
  return [
    {
      type: "text",
      text: "生年月日（例：1985-04-12）を送るか、下のボタンから本命星を選んでください。",
      quickReply: buildAskStarMessage(false).quickReply,
    },
  ];
}

/** 出発地を 1 つに決められなかったときの返事。本命星が分かっていれば引き継ぐ。 */
function originRetryMessage(
  result: Exclude<OriginResolveResult, { kind: "resolved" }>,
  star?: number,
): LineOutboundMessage {
  if (result.kind === "ambiguous") {
    return buildOriginCandidatesMessage(result.candidates, star);
  }
  const prefix = star ? `${starDisplayName(star)}／` : "";
  const text =
    result.kind === "too_many"
      ? `候補が ${result.count} 件見つかりました。都道府県名もあわせて送ってください（例：${prefix}東京都府中市）。`
      : result.kind === "postal_unavailable"
        ? `いま郵便番号の検索が混み合っています。都道府県名か市区町村名で送ってください（例：${prefix}渋谷区）。`
        : `その地名を見つけられませんでした。都道府県名・市区町村名・7桁郵便番号のいずれかで送ってください（例：${prefix}渋谷区）。`;
  return {
    type: "text",
    text,
    ...(star ? { quickReply: buildAskOriginMessage(star).quickReply } : {}),
  };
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
    failed: 0,
  };

  const processEvent = async (event: LineWebhookEvent): Promise<void> => {
    const lineUserId = event.source?.userId;
    if (!lineUserId) {
      stats.ignored++;
      return;
    }
    const userIdHash = hashLineUserId(config.keys.idKey, lineUserId);

    if (event.type === "unfollow") {
      await store.deleteSubscriberData(userIdHash);
      stats.deleted++;
      stats.processed++;
      return;
    }

    if (event.type === "follow") {
      // ここでは何も保存しない（登録が終わるまで識別子を持たない）。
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
      return;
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
      return;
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
        return;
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
      return;
    }

    stats.ignored++;
  };

  for (const event of events) {
    const id = event.webhookEventId;
    if (id && dedupeCache.get(id, now.getTime())) {
      stats.deduped++;
      continue;
    }
    try {
      await processEvent(event);
      // 処理できたものだけ覚える。先に覚えると、友だち解除の削除に失敗した
      // イベントが再送されても「処理済み」として捨て、登録が残る。
      if (id) dedupeCache.set(id, true, now.getTime());
    } catch {
      stats.failed++;
    }
  }

  return stats;
}
