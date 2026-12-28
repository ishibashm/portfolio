import type { Prisma } from "@prisma/client";
import { z } from "zod";

/**
 * 登録内容削除トランザクション内で、旧個人 MCP の残存行があれば無効化・削除する。
 * DB テーブルは破壊せず残しているため、過去に保存された行が残っていても確実に消去する。
 */
export async function revokeMcpOnRegistrationDeletion(
  tx: Prisma.TransactionClient,
  userId: string,
) {
  if (
    process.env.MCP_MEMORY_KEYS ||
    process.env.MCP_MEMORY_ENABLED === "true"
  ) {
    if (!z.uuid().safeParse(userId).success)
      throw new Error("MCP_INVALID_OWNER");
    await tx.memoryEntry.deleteMany({ where: { userId } });
  }
  if (
    !process.env.MCP_RUNTIME_CONFIG &&
    process.env.MCP_PERSONAL_ENABLED !== "true"
  )
    return;
  if (!z.uuid().safeParse(userId).success) throw new Error("MCP_INVALID_OWNER");
  await tx.mcpGrant.updateMany({
    where: { userId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
}
