// @vitest-environment node
import { afterEach, expect, it, vi } from "vitest";
import type { Prisma } from "@prisma/client";
import { revokeMcpOnRegistrationDeletion } from "@/lib/mcpDeletion";

const userId = "11111111-1111-4111-8111-111111111111";

afterEach(() => vi.unstubAllEnvs());

function makeTx() {
  const mcpGrantUpdateMany = vi.fn().mockResolvedValue({ count: 1 });
  const memoryDeleteMany = vi.fn().mockResolvedValue({ count: 0 });
  const tx = {
    mcpGrant: { updateMany: mcpGrantUpdateMany },
    memoryEntry: { deleteMany: memoryDeleteMany },
  } as unknown as Prisma.TransactionClient;
  return { tx, mcpGrantUpdateMany, memoryDeleteMany };
}

it("revokes legacy grants and deletes memory entries when flags/config are set", async () => {
  vi.stubEnv("MCP_RUNTIME_CONFIG", "TEST_ONLY_CONFIG_PRESENT");
  vi.stubEnv("MCP_PERSONAL_ENABLED", "false");
  vi.stubEnv("MCP_MEMORY_ENABLED", "true");
  const { tx, mcpGrantUpdateMany, memoryDeleteMany } = makeTx();

  await revokeMcpOnRegistrationDeletion(tx, userId);

  expect(memoryDeleteMany).toHaveBeenCalledWith({ where: { userId } });
  expect(mcpGrantUpdateMany).toHaveBeenCalledWith({
    where: { userId, revokedAt: null },
    data: { revokedAt: expect.any(Date) },
  });
});

it("does not require unapplied MCP tables when flags/config are absent", async () => {
  vi.stubEnv("MCP_RUNTIME_CONFIG", "");
  vi.stubEnv("MCP_PERSONAL_ENABLED", "false");
  vi.stubEnv("MCP_MEMORY_KEYS", "");
  vi.stubEnv("MCP_MEMORY_ENABLED", "false");
  const { tx, mcpGrantUpdateMany, memoryDeleteMany } = makeTx();

  await revokeMcpOnRegistrationDeletion(tx, userId);

  expect(mcpGrantUpdateMany).not.toHaveBeenCalled();
  expect(memoryDeleteMany).not.toHaveBeenCalled();
});
