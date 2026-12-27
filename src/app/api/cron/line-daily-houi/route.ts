import { NextResponse } from "next/server";
import { lineDailyPushConfig } from "@/lib/line/config";
import { verifyBearerSecret } from "@/lib/line/crypto";
import { runDailyLinePush } from "@/lib/line/cronHandler";
import { createPrismaLineStore } from "@/lib/line/store";

/**
 * 公式LINE「毎朝 06:37 JST 吉方位配信」の定時実行エンドポイント。
 *
 * - .github/workflows/line-daily-houi.yml が Authorization: Bearer CRON_SECRET で呼ぶ。
 * - LINE_DAILY_PUSH_ENABLED !== "true" または鍵未設定時は DB にも LINE API にも触れず
 *   200 { skipped: "disabled", sent: 0 } を返す。
 * - ログには件数・通数のみ出力し、宛先や本文は一切出さない。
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

  const config = lineDailyPushConfig();
  if (!config.enabled) {
    return NextResponse.json({
      skipped: "disabled",
      reason: config.reason,
      sent: 0,
    });
  }

  try {
    const store = createPrismaLineStore();
    const result = await runDailyLinePush({ config, store });
    console.info(
      JSON.stringify({
        severity: "INFO",
        event: "line_daily_houi_cron",
        ...result,
      }),
    );
    return NextResponse.json(result);
  } catch {
    console.error(
      JSON.stringify({
        severity: "ERROR",
        event: "line_daily_houi_cron_failed",
      }),
    );
    return NextResponse.json(
      { error: "LINE daily push failed" },
      { status: 500 },
    );
  }
}
