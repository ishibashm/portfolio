// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { readBoundedJson, requestLimiter } from "@/lib/requestSecurity";
import { getGeomagneticData } from "@/utils/geomagnetism";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("bounded public requests", () => {
  it("rejects oversized streamed JSON without trusting content-length", async () => {
    const request = new Request("https://example.invalid", {
      method: "POST",
      headers: { "content-length": "1" },
      body: JSON.stringify("a".repeat(40)),
    });
    const result = await readBoundedJson(request, 20);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.response.status).toBe(413);
  });
  it("rejects malformed JSON and accepts valid JSON", async () => {
    const request = (body: string) =>
      new Request("https://example.invalid", { method: "POST", body });
    const bad = await readBoundedJson(request("{"), 100);
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.response.status).toBe(400);
    expect(await readBoundedJson(request('{"ok":true}'), 100)).toEqual({
      ok: true,
      value: { ok: true },
    });
  });
  it("limits both individual callers and rotating identities", () => {
    const limit = requestLimiter(1, 60);
    expect(limit(new Headers({ "x-real-ip": "caller" }))).toBeNull();
    expect(limit(new Headers({ "x-real-ip": "caller" }))?.status).toBe(429);
    let denied = false;
    for (let i = 0; i < 30; i++)
      denied ||= limit(new Headers({ "x-real-ip": String(i) }))?.status === 429;
    expect(denied).toBe(true);
  });
  it("rejects invalid calculation arguments", async () => {
    expect(await getGeomagneticData(NaN, 0)).toBeNull();
    expect(await getGeomagneticData(0, 181)).toBeNull();
    expect(await getGeomagneticData(0, 0, Infinity)).toBeNull();
  });
});

it("RLS inventory covers every Prisma model including mapped names", () => {
  const schema = readFileSync("prisma/schema.prisma", "utf8");
  const sql = readFileSync("prisma/sql/20261031_security_rls.sql", "utf8");
  for (const match of schema.matchAll(/model (\w+) \{([\s\S]*?)\n\}/g)) {
    const name = match[2].match(/@@map\("([^"]+)"\)/)?.[1] ?? match[1];
    expect(sql).toContain(`'${name}'`);
  }
  expect(sql).toContain("ENABLE ROW LEVEL SECURITY");
  expect(sql).toContain("FROM PUBLIC, anon, authenticated");
  expect(sql).toContain("TO service_role USING (true) WITH CHECK (true)");
});
