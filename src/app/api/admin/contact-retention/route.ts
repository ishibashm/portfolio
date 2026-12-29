import { NextResponse } from "next/server";
import { denyUnlessAdmin } from "@/lib/adminApi";
import {
  CONTACT_DELETE_LIMIT,
  CONTACT_RETENTION_DAYS,
  contactAutoDeleteEnabled,
  countExpiredContacts,
} from "@/lib/retention/contactRetention";

/** 期限を過ぎたお問い合わせの件数（管理者専用）。中身は返さない。 */
export const dynamic = "force-dynamic";

const headers = { "Cache-Control": "private, no-store" };

export async function GET() {
  const denied = await denyUnlessAdmin();
  if (denied) {
    denied.headers.set("Cache-Control", headers["Cache-Control"]);
    return denied;
  }
  try {
    return NextResponse.json(
      {
        success: true,
        data: {
          expired: await countExpiredContacts(),
          days: CONTACT_RETENTION_DAYS,
          limit: CONTACT_DELETE_LIMIT,
          deleting: contactAutoDeleteEnabled(),
        },
      },
      { headers },
    );
  } catch {
    console.error("Failed to count expired contact messages");
    return NextResponse.json(
      { success: false, error: "件数を取得できませんでした。" },
      { status: 500, headers },
    );
  }
}
