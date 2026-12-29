import { NextResponse } from "next/server";
import { runContactRetention } from "@/lib/retention/contactRetention";

/**
 * 受付から 180 日を過ぎたお問い合わせの処理（telemetry.yml が毎朝呼ぶ）。
 * 既定は数えるだけで、消さない（lib/retention/contactRetention）。
 *
 * 呼び出し元のログは公開されるので、応答は成功か失敗かだけにする。件数は
 * 管理画面（/admin/metrics）で見る。上限を超えて止まったことも応答では
 * 区別せず、サーバーのログにだけ残す。
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const reply = (ok: boolean, status: number) =>
  NextResponse.json(
    { ok },
    { status, headers: { "Cache-Control": "private, no-store" } },
  );

export async function POST(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return reply(false, 503);
  if (request.headers.get("authorization") !== `Bearer ${secret}`)
    return reply(false, 401);

  try {
    if ((await runContactRetention()) !== "over-limit") return reply(true, 200);
    console.error("Contact retention stopped: over the per-run limit");
  } catch {
    console.error("Contact retention failed");
  }
  return reply(false, 500);
}
