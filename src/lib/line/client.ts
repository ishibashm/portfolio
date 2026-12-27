import { LINE_API_BASE } from "./config";
import type { LineOutboundMessage } from "./flexBuilder";

const LINE_HTTP_TIMEOUT_MS = 8_000;

export type LineQuotaResult =
  | { ok: true; totalUsage: number }
  | { ok: false; reason: string };

export type LinePushResult =
  | { ok: true; status: number }
  | { ok: false; status: number; permanent: boolean };

export type LineReplyResult = { ok: boolean; status: number };

/**
 * 当月の Messaging API 送信実績通数を LINE 公式 API から照会する。
 * 管理画面からの手動配信や他経路の送信も含む実消費数を取得できる。
 * 通信失敗・非 200・JSON 異常時はフェイルクローズ（ok: false）とする。
 */
export async function fetchMonthlyQuotaConsumption(
  accessToken: string,
  fetcher: typeof fetch = fetch,
): Promise<LineQuotaResult> {
  try {
    const res = await fetcher(
      `${LINE_API_BASE}/v2/bot/message/quota/consumption`,
      {
        method: "GET",
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
        signal: AbortSignal.timeout(LINE_HTTP_TIMEOUT_MS),
      },
    );
    if (!res.ok) {
      return { ok: false, reason: `http_${res.status}` };
    }
    const body = (await res.json()) as unknown;
    if (
      !body ||
      typeof body !== "object" ||
      !("totalUsage" in body) ||
      typeof (body as { totalUsage: unknown }).totalUsage !== "number" ||
      !Number.isSafeInteger((body as { totalUsage: number }).totalUsage) ||
      (body as { totalUsage: number }).totalUsage < 0
    ) {
      return { ok: false, reason: "invalid_payload" };
    }
    return {
      ok: true,
      totalUsage: (body as { totalUsage: number }).totalUsage,
    };
  } catch {
    return { ok: false, reason: "network_error" };
  }
}

/**
 * Reply API（無料・通数消費 0）で応答する。
 */
export async function replyLineMessage(
  accessToken: string,
  replyToken: string,
  messages: readonly LineOutboundMessage[],
  fetcher: typeof fetch = fetch,
): Promise<LineReplyResult> {
  try {
    const res = await fetcher(`${LINE_API_BASE}/v2/bot/message/reply`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        replyToken,
        messages: messages.slice(0, 5),
      }),
      signal: AbortSignal.timeout(LINE_HTTP_TIMEOUT_MS),
    });
    return { ok: res.ok, status: res.status };
  } catch {
    return { ok: false, status: 0 };
  }
}

/**
 * Push API で 1 人へ 1 通送る。X-Line-Retry-Key で 24 時間以内の二重送信を防止。
 * ブロック済み・宛先不正などの恒久エラー（HTTP 400 / 403 / 404）は permanent: true を返す。
 * （429 や 5xx、401 認証エラーは恒久停止対象にしない）
 */
export async function pushLineMessage(
  accessToken: string,
  to: string,
  messages: readonly LineOutboundMessage[],
  retryKey: string,
  fetcher: typeof fetch = fetch,
): Promise<LinePushResult> {
  try {
    const res = await fetcher(`${LINE_API_BASE}/v2/bot/message/push`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
        "X-Line-Retry-Key": retryKey,
      },
      body: JSON.stringify({
        to,
        messages: messages.slice(0, 5),
      }),
      signal: AbortSignal.timeout(LINE_HTTP_TIMEOUT_MS),
    });
    if (res.ok || res.status === 409) {
      // 409 は同一 X-Line-Retry-Key での重複送信防止による既送信応答。
      return { ok: true, status: res.status };
    }
    const permanent =
      res.status === 400 || res.status === 403 || res.status === 404;
    return { ok: false, status: res.status, permanent };
  } catch {
    return { ok: false, status: 0, permanent: false };
  }
}
