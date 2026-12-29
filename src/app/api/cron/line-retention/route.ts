import { NextResponse } from "next/server";
import { verifyBearerSecret } from "@/lib/line/crypto";
import { purgeExpiredPushLogs } from "@/lib/line/cronHandler";
import { createPrismaLineStore } from "@/lib/line/store";

/**
 * 公式LINE の配信の記録のうち、35 日を過ぎたものを消す。
 *
 * 配信（line-daily-houi）とは別の入口にして、LINE_* の旗と鍵を見ない。
 * 配信の中だけで消していると、配信を止めた日から古い記録が残り続ける。
 * 呼ぶのは .github/workflows/line-retention.yml。LINE の API には触れない。
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret) {
    return NextResponse.json({ error: "Not configured" }, { status: 503 });
  }
  if (!verifyBearerSecret(cronSecret, request.headers.get("authorization"))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const purged = await purgeExpiredPushLogs(createPrismaLineStore());
    console.info(
      JSON.stringify({ severity: "INFO", event: "line_retention", purged }),
    );
    return NextResponse.json({ ok: true });
  } catch {
    console.error(
      JSON.stringify({ severity: "ERROR", event: "line_retention_failed" }),
    );
    return NextResponse.json(
      { error: "LINE retention failed" },
      { status: 500 },
    );
  }
}
