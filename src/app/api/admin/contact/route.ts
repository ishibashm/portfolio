import { NextResponse } from "next/server";
import { z } from "zod";
import prisma from "@/lib/prisma";
import { denyUnlessAdmin } from "@/lib/adminApi";
import { readBoundedJson } from "@/lib/requestSecurity";

/**
 * 管理画面のお問い合わせ（一覧・未対応の件数・対応済みの切り替え）。
 *
 * 届いたことに気付く手段も、対応済みにする操作も無かった。DB を直接
 * 見ないかぎり、`handled` は永久に false のままだった。
 *
 * - middleware は API のログインを見ないので、必ず denyUnlessAdmin を通す。
 *   断るときは中身も件数も返さない（DB にも触らない）
 * - 名前・メールアドレス・本文を返すので、どの応答も控えさせない
 * - 失敗の記録に例外の中身を出さない（Prisma の文には値が載ることがある）
 * - 消す操作は置かない
 */
export const dynamic = "force-dynamic";

/** 1 ページの件数。 */
const PAGE_SIZE = 20;

const NO_STORE = { "Cache-Control": "private, no-store" };

const json = (body: unknown, status = 200) =>
  NextResponse.json(body, { status, headers: NO_STORE });

async function denied() {
  const res = await denyUnlessAdmin();
  res?.headers.set("Cache-Control", NO_STORE["Cache-Control"]);
  return res;
}

/**
 * - `?view=count` … 未対応の件数だけ（ほかの管理画面の入口が使う）
 * - `?status=open|all&page=1` … 一覧。新しい順
 */
export async function GET(request: Request) {
  const refused = await denied();
  if (refused) return refused;

  const params = new URL(request.url).searchParams;
  try {
    const open = await prisma.contact_messages.count({
      where: { handled: false },
    });
    if (params.get("view") === "count")
      return json({ success: true, data: { open } });

    const all = params.get("status") === "all";
    const total = all ? await prisma.contact_messages.count() : open;
    const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
    // 範囲の外や数字でない値は、ある頁に寄せる。
    const asked = Number(params.get("page"));
    const page = Number.isInteger(asked)
      ? Math.min(Math.max(asked, 1), pageCount)
      : 1;
    const rows = await prisma.contact_messages.findMany({
      where: all ? {} : { handled: false },
      // 同じ時刻の行が頁の境目で重なったり抜けたりしないよう id も見る。
      orderBy: [{ created_at: "desc" }, { id: "desc" }],
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      // user_agent は以前の行に残っているだけの値。画面に要らないので読まない。
      select: {
        id: true,
        name: true,
        email: true,
        body: true,
        created_at: true,
        handled: true,
        resolved_at: true,
      },
    });
    return json({
      success: true,
      data: {
        open,
        total,
        page,
        pageCount,
        messages: rows.map((r) => ({
          id: r.id,
          name: r.name,
          email: r.email,
          body: r.body,
          createdAt: r.created_at.toISOString(),
          handled: r.handled,
          resolvedAt: r.resolved_at?.toISOString() ?? null,
        })),
      },
    });
  } catch {
    console.error("Failed to read contact messages");
    return json(
      { success: false, error: "お問い合わせを読み込めませんでした。" },
      500,
    );
  }
}

const patchSchema = z
  .object({ id: z.string().uuid(), handled: z.boolean() })
  .strict();

/** 対応済み・未対応の切り替え。`handled` と `resolved_at` は必ず一緒に書く。 */
export async function PATCH(request: Request) {
  const refused = await denied();
  if (refused) return refused;

  const input = await readBoundedJson(request, 1_000);
  const parsed = input.ok ? patchSchema.safeParse(input.value) : null;
  if (!parsed?.success)
    return json(
      { success: false, error: "入力の形式が正しくありません。" },
      400,
    );
  const { id, handled } = parsed.data;

  try {
    // 逆の状態の行だけを書き換える。2 つの画面から続けて押しても、
    // 最初に対応済みにした日時を後のほうで上書きしない。
    await prisma.contact_messages.updateMany({
      where: { id, handled: !handled },
      data: { handled, resolved_at: handled ? new Date() : null },
    });
    const [row, open] = await Promise.all([
      prisma.contact_messages.findUnique({
        where: { id },
        select: { handled: true, resolved_at: true },
      }),
      prisma.contact_messages.count({ where: { handled: false } }),
    ]);
    if (!row)
      return json(
        { success: false, error: "このお問い合わせは見つかりませんでした。" },
        404,
      );
    return json({
      success: true,
      data: {
        open,
        handled: row.handled,
        resolvedAt: row.resolved_at?.toISOString() ?? null,
      },
    });
  } catch {
    console.error("Failed to update a contact message");
    return json(
      {
        success: false,
        error: "変更できませんでした。もう一度お試しください。",
      },
      500,
    );
  }
}
