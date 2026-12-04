import { NextResponse } from "next/server";
import { METHODOLOGY_BASE } from "@/lib/bunseki/methodologyConfig";
import { getIndicator } from "@/lib/bunseki/methodologyContent";

/**
 * /bunseki/methodology/{id}/latest → 最新版へ 307（一時的）で送る。
 *
 * 301 にしない。改訂して最新版が変わっても、ブラウザや検索エンジンが
 * 古い転送先を覚えたままになるため（設計書 7.2 節）。
 *
 * 転送先は相対パスで返す。`new URL(path, request.url)` で組むと、
 * standalone のサーバーでは request.url が待ち受けの内部ホスト
 * （localhost など）になり、外へその URL を返してしまう（手元で確認）。
 */
export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const doc = getIndicator(id.toLowerCase());
  if (!doc) {
    return NextResponse.json({ error: "Not Found" }, { status: 404 });
  }
  return new NextResponse(null, {
    status: 307,
    headers: { Location: `${METHODOLOGY_BASE}/${doc.id}` },
  });
}
