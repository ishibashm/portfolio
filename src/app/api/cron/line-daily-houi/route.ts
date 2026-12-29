import { NextResponse } from "next/server";
import { lineDailyPushConfig } from "@/lib/line/config";
import { verifyBearerSecret } from "@/lib/line/crypto";
import { runDailyLinePush } from "@/lib/line/cronHandler";
import { verifySchedulerToken } from "@/lib/line/schedulerAuth";
import { createPrismaLineStore } from "@/lib/line/store";

/**
 * 公式LINE「毎朝 06:37 JST 吉方位配信」の定時実行エンドポイント。
 *
 * - 毎朝の起動は Cloud Scheduler（OIDC トークン。docs/official-line/daily-houi-runbook.md）。
 *   手動の起動は .github/workflows/line-daily-houi.yml（Authorization: Bearer CRON_SECRET）。
 * - 重ねて呼ばれても、line_push_daily_log の主キー（日付・人）で同じ日の 2 通目は送らない。
 * - 当月の通数を確かめられなかったときは 1 通も送らず 503 を返し、Scheduler に再試行させる。
 * - LINE_DAILY_PUSH_ENABLED !== "true" または鍵未設定時は DB にも LINE API にも触れず
 *   200 { skipped: "disabled", sent: 0 } を返す。
 * - ログには件数・通数のみ出力し、宛先や本文は一切出さない。
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const auth = request.headers.get("authorization");
  if (
    !verifyBearerSecret(process.env.CRON_SECRET, auth) &&
    !(await verifySchedulerToken(auth))
  ) {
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
    return NextResponse.json(result, {
      status: result.skipped === "quota_check_failed" ? 503 : 200,
    });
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
