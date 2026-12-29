import { NextResponse } from "next/server";
import { z } from "zod";
import { readBoundedJson, requestLimiter } from "@/lib/requestSecurity";
import prisma from "@/lib/prisma";

/**
 * お問い合わせの受け口。
 *
 * 運営者の個人メールアドレスをサイトに書かずに連絡手段を用意するために置く。
 * 匿名で誰でも投稿できるので、保存する内容は最小限に絞り、
 * 長さの上限と簡単なボット除けだけ入れている。
 */

const limit = requestLimiter(5, 60);
const contactSchema = z.object({
  name: z.string().trim().min(1).max(100),
  email: z.string().trim().email().max(200),
  body: z.string().trim().min(1).max(4000),
  website: z.string().max(2000).optional(),
});

/**
 * メールアドレスを断る理由。
 *
 * 昔の携帯のアドレスには「@ の直前の点」「続いた点」を含むものがある。
 * ブラウザの type="email" は通すのに、ここの検査では落ちるので、理由を
 * 言わないと、本人には正しいアドレスがなぜ断られたのか分からない。
 */
function emailError(value: unknown): string {
  const local =
    typeof value === "string" ? value.trim().split("@")[0] : undefined;
  if (local && (/^\.|\.$/.test(local) || local.includes("..")))
    return "「@」より前の点（.）が、先頭か末尾にあるか、2つ以上続いているメールアドレスには対応していません。昔の携帯電話のアドレスに多い形です。お手数ですが、別のメールアドレスを入力してください。";
  return "メールアドレスの形が正しくありません。入力した内容をお確かめください。";
}

export async function POST(request: Request) {
  const denied = limit(request.headers);
  if (denied) return denied;
  const input = await readBoundedJson(request, 24_000);
  if (!input.ok) return input.response;
  const parsed = contactSchema.safeParse(input.value);
  if (!parsed.success) {
    const badEmail = parsed.error.issues.some((i) => i.path[0] === "email");
    return NextResponse.json(
      {
        error: badEmail
          ? emailError((input.value as { email?: unknown }).email)
          : "入力の形式が正しくありません。",
      },
      { status: 400 },
    );
  }
  /*
    見えない欄に値があれば、自動投稿とみて保存しない。以前は成功と同じ
    応答を返していたので、ブラウザの自動入力がこの欄を埋めた人には、
    届いていないのに「送信しました」と出ていた。保存しないことは変えず、
    届いていないと伝える。code は画面側がこの欄を空にする合図。
  */
  if (parsed.data.website) {
    return NextResponse.json(
      {
        code: "hidden_field",
        error:
          "まだ送信できていません。画面に見えない欄に自動で文字が入ったため、受け付けを止めました。入力した内容は残っています。もう一度「送信する」を押してください。",
      },
      { status: 400 },
    );
  }
  const { name, email, body } = parsed.data;

  try {
    await prisma.contact_messages.create({
      data: {
        name,
        email,
        body,
      },
    });
    return NextResponse.json({ ok: true });
  } catch {
    console.error("Failed to store contact message");
    return NextResponse.json(
      { error: "送信に失敗しました。時間をおいてお試しください。" },
      { status: 500 },
    );
  }
}
