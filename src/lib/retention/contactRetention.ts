import prisma from "@/lib/prisma";
import { todayInJapan } from "@/utils/japanDate";

/**
 * お問い合わせの保存期間。**受付から 180 日。決まりはここ 1 か所だけ。**
 *
 * 以前は「解決から 90 日」だったが、解決にする操作が無く、1 件も対象に
 * ならなかった。受付日時は必ず入っているので、対応済みかどうかや解決日時の
 * 有無に関係なく期限が決まる。
 */
export const CONTACT_RETENTION_DAYS = 180;

/** 1 回に消してよい件数。超えたら 1 件も消さない。 */
export const CONTACT_DELETE_LIMIT = 20;

/**
 * 消すのは、この環境変数が "true" のときだけ。既定は数えるだけ。
 *
 * 以前の手動スクリプト用の名前（CONTACT_RETENTION_ENABLED）は使わない。
 * どこかに残っていた値で、毎日の削除が始まるのを避けるため。
 */
export function contactAutoDeleteEnabled(): boolean {
  return process.env.CONTACT_AUTO_DELETE_180D_ENABLED === "true";
}

/**
 * この時刻より前に受け付けたものが期限切れ。
 *
 * 日本時間の日付で数える。受け付けた日を 0 日目とし、180 日目が終わるまで
 * 残す。ちょうど 180 日目の行は、受付が 0 時ちょうどでもまだ消さない。
 */
export function contactRetentionCutoff(now = new Date()): Date {
  const today = Date.parse(`${todayInJapan(now)}T00:00:00+09:00`);
  return new Date(today - CONTACT_RETENTION_DAYS * 24 * 60 * 60 * 1000);
}

const expired = (now: Date) => ({
  created_at: { lt: contactRetentionCutoff(now) },
});

/** 期限切れの件数（管理画面が使う）。 */
export function countExpiredContacts(now = new Date()): Promise<number> {
  return prisma.contact_messages.count({ where: expired(now) });
}

/**
 * 1 日 1 回の処理。件数も中身も返さない（呼び出し元のログは公開される）。
 *
 * 先に対象の id を上限 + 1 件まで取り、上限以内ならその id だけを消す。
 * 条件だけで消すと、数えてから消すまでに対象が増えたとき、上限を超えて
 * 消えうる。
 */
export async function runContactRetention(
  now = new Date(),
): Promise<"counted" | "deleted" | "over-limit"> {
  const targets = await prisma.contact_messages.findMany({
    where: expired(now),
    orderBy: { created_at: "asc" },
    take: CONTACT_DELETE_LIMIT + 1,
    select: { id: true },
  });
  if (targets.length > CONTACT_DELETE_LIMIT) return "over-limit";
  if (!contactAutoDeleteEnabled()) return "counted";
  if (targets.length > 0)
    await prisma.contact_messages.deleteMany({
      where: { id: { in: targets.map((t) => t.id) }, ...expired(now) },
    });
  return "deleted";
}
