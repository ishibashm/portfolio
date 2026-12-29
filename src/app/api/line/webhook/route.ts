import { NextResponse } from "next/server";
import { LINE_WEBHOOK_MAX_BYTES, lineBotConfig } from "@/lib/line/config";
import { readBoundedRawBody, verifyLineSignature } from "@/lib/line/crypto";
import { createPrismaLineStore } from "@/lib/line/store";
import {
  processLineWebhookEvents,
  type LineWebhookPayload,
} from "@/lib/line/webhookHandler";

/**
 * 公式LINE Messaging API Webhook 受信口。
 *
 * - LINE_BOT_ENABLED !== "true" または鍵未設定時は DB にも触れず 503 で停止する。
 * - 生バイト列（最大 64KB）に対し X-Line-Signature（HMAC-SHA256）を定数時間比較で検証する。
 * - LINE Developers の疎通確認（events: []）には 200 OK を返す。
 * - ログには件数のみ出力し、lineUserId・トーク本文・生年月日・住所は一切出さない。
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const config = lineBotConfig();
  if (!config.enabled) {
    return NextResponse.json(
      { error: "LINE webhook disabled", reason: config.reason },
      { status: 503 },
    );
  }

  const rawResult = await readBoundedRawBody(request, LINE_WEBHOOK_MAX_BYTES);
  if (!rawResult.ok) {
    return NextResponse.json(
      {
        error: rawResult.status === 413 ? "Payload too large" : "Invalid body",
      },
      { status: rawResult.status },
    );
  }

  const signature = request.headers.get("x-line-signature");
  if (!verifyLineSignature(config.channelSecret, rawResult.raw, signature)) {
    return NextResponse.json({ error: "Invalid signature" }, { status: 401 });
  }

  let payload: LineWebhookPayload;
  try {
    payload = JSON.parse(rawResult.raw.toString("utf8")) as LineWebhookPayload;
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const events = Array.isArray(payload?.events) ? payload.events : [];
  if (events.length === 0) {
    return NextResponse.json({ ok: true, processed: 0 });
  }

  try {
    const store = createPrismaLineStore();
    const stats = await processLineWebhookEvents({
      events,
      config,
      store,
    });
    console.info(
      JSON.stringify({
        severity: "INFO",
        event: "line_webhook",
        ...stats,
      }),
    );
    if (stats.failed > 0) throw new Error("line_webhook_event_failed");
    return NextResponse.json({ ok: true, ...stats });
  } catch {
    console.error(
      JSON.stringify({
        severity: "ERROR",
        event: "line_webhook_failed",
      }),
    );
    return NextResponse.json(
      { error: "Webhook processing failed" },
      { status: 500 },
    );
  }
}
