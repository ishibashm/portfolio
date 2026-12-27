// @vitest-environment node
import { createHash } from "node:crypto";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { createMcpServer } from "@/lib/mcpServer";
import type { buildTodayDirections } from "@/lib/todayDirections";
import * as solarTime from "@/utils/solarTime";

const server = createMcpServer();
const client = new Client({ name: "today-light", version: "0" });
beforeAll(async () => {
  const [a, b] = InMemoryTransport.createLinkedPair();
  await server.connect(a);
  await client.connect(b);
});
afterAll(async () => {
  await client.close();
  await server.close();
});

async function call(args: Record<string, unknown>) {
  const result = await client.callTool({
    name: "get_today_directions",
    arguments: args,
  });
  expect(result.isError).not.toBe(true);
  const { text } = (result.content as { text: string }[])[0];
  expect(JSON.parse(text)).toEqual(result.structuredContent);
  return text;
}

// 変更前（ffb4a758）の buildTodayDirections の JSON から控えた値
const BEFORE: Record<string, string> = {
  "1900-01-01":
    "737b61910bf7d5a698515c6405766afee7086de7a3c3cf9ee3f82b09cf62770e",
  "2026-11-04":
    "0cd2c6c88ab875ec951101c2ae974fa572af4157aa84fa029bc5f1728ee60091",
  "2026-12-27":
    "b8b4c7c2bb5afbd37d46271fe408bfc369b3109ad375a8125c7c91c46efba0a3",
  "2027-02-04":
    "5e011adcec60dd04739df2b41c7cbcfc81ff637ea440729503f9f5b85cdc18ec",
  "2099-12-31":
    "3768447fb3e5021ba599a7905b2f542ff0b08a50dac40d4d680f40c620765352",
};

it.each(Object.entries(BEFORE))(
  "%s は includeHours を省いても true でも、変更前と1文字も変わらない",
  async (date, hash) => {
    for (const args of [{ date }, { date, includeHours: true }])
      expect(
        createHash("sha256")
          .update(await call(args))
          .digest("hex"),
      ).toBe(hash);
  },
);

it.each(Object.keys(BEFORE))(
  "%s の includeHours=false は、時間帯だけを除いた同じ日盤を返す",
  async (date) => {
    const full = JSON.parse(await call({ date })) as ReturnType<
      typeof buildTodayDirections
    >;
    const light = await call({ date, includeHours: false });
    expect(JSON.parse(light)).toEqual({
      ...full,
      stars: full.stars.map(({ star, name, today, tomorrow }) => ({
        star,
        name,
        today,
        tomorrow,
      })),
    });
    expect(light).not.toMatch(/"(hours|lateHours)"/);
  },
);

it("includeHours=false は刻を計算しない", async () => {
  const schedule = vi.spyOn(solarTime, "getDailySolarSchedule");
  await call({ date: "2031-03-03", includeHours: false });
  expect(schedule).not.toHaveBeenCalled();
  // 空回りしていないこと（時間帯つきでは同じ見張りに掛かる）
  await call({ date: "2031-03-03" });
  expect(schedule).toHaveBeenCalled();
  schedule.mockRestore();
});

it.each([{ includeHours: "false" }, { date: "1899-12-31" }])(
  "%j は入力エラーになる",
  async (args) => {
    const result = await client.callTool({
      name: "get_today_directions",
      arguments: args,
    });
    expect(result.isError).toBe(true);
  },
);
