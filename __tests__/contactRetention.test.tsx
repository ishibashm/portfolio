import { readFileSync } from "node:fs";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * 受付から 180 日を過ぎたお問い合わせの処理。
 *
 * 守るもの:
 *   1. 環境変数が "true" のときだけ消す。既定は数えるだけ
 *   2. 21 件以上なら 1 件も消さずに失敗する。取り出した後に対象が増えても、
 *      上限を超えて消えない
 *   3. 公開されるログと応答に、件数も中身も出さない
 */
type Row = { id: string; created_at: Date };
type Where = { id?: { in: string[] }; created_at: { lt: Date } };

const { getUser, db } = vi.hoisted(() => ({
  getUser: vi.fn(),
  db: { count: vi.fn(), findMany: vi.fn(), deleteMany: vi.fn() },
}));
vi.mock("@/utils/supabase/server", () => ({
  createClient: async () => ({ auth: { getUser } }),
}));
vi.mock("@/lib/prisma", () => ({ default: { contact_messages: db } }));

import {
  contactRetentionCutoff,
  runContactRetention,
} from "@/lib/retention/contactRetention";
import { POST } from "@/app/api/cron/contact-retention/route";
import { GET } from "@/app/api/admin/contact-retention/route";
import { ContactRetentionStatus } from "@/components/admin/ContactRetentionStatus";

const FLAG = "CONTACT_AUTO_DELETE_180D_ENABLED";
// 日本時間 2026-12-29 07:00
const now = new Date("2026-12-28T22:00:00Z");
const DAY = 24 * 60 * 60 * 1000;
let rows: Row[];

const matches = (w: Where) => (r: Row) =>
  r.created_at < w.created_at.lt && (!w.id || w.id.in.includes(r.id));
const add = (n: number, created_at: Date) => {
  for (let i = 0; i < n; i++)
    rows.push({ id: `row-${rows.length}`, created_at });
};
const old = new Date(now.getTime() - 200 * DAY);
const call = (authorization?: string) =>
  POST(
    new Request("https://example.com/api/cron/contact-retention", {
      method: "POST",
      headers: authorization ? { authorization } : {},
    }),
  );

beforeEach(() => {
  vi.resetAllMocks();
  vi.useFakeTimers({ now, toFake: ["Date"] });
  vi.stubEnv(FLAG, undefined);
  vi.stubEnv("CRON_SECRET", "test-secret");
  vi.stubEnv("ADMIN_EMAIL", "owner@example.com");
  vi.stubEnv("NODE_ENV", "production");
  rows = [];
  db.count.mockImplementation(
    async (a: { where: Where }) => rows.filter(matches(a.where)).length,
  );
  db.findMany.mockImplementation(async (a: { where: Where; take: number }) =>
    rows
      .filter(matches(a.where))
      .slice(0, a.take)
      .map(({ id }) => ({ id })),
  );
  db.deleteMany.mockImplementation(async (a: { where: Where }) => {
    const before = rows.length;
    rows = rows.filter((r) => !matches(a.where)(r));
    return { count: before - rows.length };
  });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("180 日の境目（日本時間の日付）", () => {
  // 2026-07-02 に受け付けたもの。180 日目は 2026-12-29。
  const first = new Date("2026-07-02T00:00:00+09:00");
  const last = new Date("2026-07-02T23:59:59.999+09:00");
  const isExpired = (received: Date, at: string) =>
    received < contactRetentionCutoff(new Date(at));

  it("ちょうど 180 日目が終わるまでは残す", () => {
    for (const at of [
      "2026-12-29T00:00:00+09:00",
      "2026-12-29T23:59:59.999+09:00",
    ]) {
      expect(isExpired(first, at)).toBe(false);
      expect(isExpired(last, at)).toBe(false);
    }
  });

  it("181 日目の 0 時に、その日に受け付けたものがそろって対象になる", () => {
    const at = "2026-12-30T00:00:00+09:00";
    expect(isExpired(first, at)).toBe(true);
    expect(isExpired(last, at)).toBe(true);
    expect(isExpired(new Date("2026-07-03T00:00:00+09:00"), at)).toBe(false);
  });
});

describe("消す条件", () => {
  for (const flag of [undefined, "", "false", "1", "TRUE"]) {
    it(`環境変数が ${JSON.stringify(flag)} なら数えるだけ`, async () => {
      vi.stubEnv(FLAG, flag);
      add(3, old);
      expect(await runContactRetention()).toBe("counted");
      expect(db.deleteMany).not.toHaveBeenCalled();
      expect(rows).toHaveLength(3);
    });
  }

  it("以前の環境変数が残っていても消さない", async () => {
    vi.stubEnv("CONTACT_RETENTION_ENABLED", "true");
    add(1, old);
    expect(await runContactRetention()).toBe("counted");
    expect(db.deleteMany).not.toHaveBeenCalled();
  });

  it("true なら、期限を過ぎたものだけを消す", async () => {
    vi.stubEnv(FLAG, "true");
    add(20, old);
    add(2, new Date(now.getTime() - 100 * DAY));
    expect(await runContactRetention()).toBe("deleted");
    expect(rows.map((r) => r.id)).toEqual(["row-20", "row-21"]);
  });

  it("0 件なら何もしない", async () => {
    vi.stubEnv(FLAG, "true");
    expect(await runContactRetention()).toBe("deleted");
    expect(db.deleteMany).not.toHaveBeenCalled();
  });

  for (const flag of [undefined, "true"]) {
    it(`21 件なら 1 件も消さずに止まる（環境変数 ${flag}）`, async () => {
      vi.stubEnv(FLAG, flag);
      add(21, old);
      expect(await runContactRetention()).toBe("over-limit");
      expect(db.deleteMany).not.toHaveBeenCalled();
      expect(rows).toHaveLength(21);
    });
  }

  it("取り出した後に対象が増えても、取り出した分しか消えない", async () => {
    vi.stubEnv(FLAG, "true");
    add(20, old);
    const read = db.findMany.getMockImplementation()!;
    db.findMany.mockImplementation(async (a) => {
      const found = await read(a);
      add(30, old);
      return found;
    });
    expect(await runContactRetention()).toBe("deleted");
    expect(rows).toHaveLength(30);
  });
});

describe("毎日の呼び出し口", () => {
  it("秘密が無い・違うときは動かず、DB にも触らない", async () => {
    expect((await call()).status).toBe(401);
    expect((await call("Bearer wrong")).status).toBe(401);
    vi.stubEnv("CRON_SECRET", "");
    expect((await call("Bearer ")).status).toBe(503);
    expect((await call("Bearer undefined")).status).toBe(503);
    expect(db.findMany).not.toHaveBeenCalled();
  });

  it("応答は成否だけ。上限超えと DB の失敗を区別させず、ログに件数も中身も出さない", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    add(3, old);
    const ok = await call("Bearer test-secret");
    expect([ok.status, await ok.json()]).toEqual([200, { ok: true }]);
    expect(ok.headers.get("cache-control")).toBe("private, no-store");

    add(18, old);
    const over = await call("Bearer test-secret");
    db.findMany.mockRejectedValue(new Error("person@example.com 21"));
    const broken = await call("Bearer test-secret");
    for (const res of [over, broken])
      expect([res.status, await res.json()]).toEqual([500, { ok: false }]);
    expect(log).toHaveBeenCalledTimes(2);
    expect(JSON.stringify(log.mock.calls)).not.toMatch(/\d|person/);
    log.mockRestore();
  });
});

describe("件数は管理者だけが見られる", () => {
  const login = (email: string | null) =>
    getUser.mockResolvedValue({
      data: { user: email ? { id: "x", email } : null },
      error: null,
    });

  it("未ログインは 401、一般のログインは 403。数えもしない", async () => {
    for (const [email, status] of [
      [null, 401],
      ["someone@example.com", 403],
    ] as const) {
      login(email);
      const res = await GET();
      expect(res.status).toBe(status);
      expect(res.headers.get("cache-control")).toBe("private, no-store");
      expect(await res.json()).not.toHaveProperty("data");
    }
    expect(db.count).not.toHaveBeenCalled();
  });

  it("管理者には件数と、削除が動いているかを返す", async () => {
    login("owner@example.com");
    add(3, old);
    const res = await GET();
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect((await res.json()).data).toEqual({
      expired: 3,
      days: 180,
      limit: 20,
      deleting: false,
    });
  });

  const show = (data: unknown, ok = true) => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        Response.json({ success: ok, data }, { status: ok ? 200 : 500 }),
      ),
    );
    return render(<ContactRetentionStatus />).container;
  };

  it("画面：止めていることと、上限を超えたことが分かる", async () => {
    const base = { days: 180, limit: 20, deleting: false };
    const c = show({ ...base, expired: 20 });
    await screen.findByText("20件");
    expect(c.textContent).toContain("止めています（数えるだけ）");
    expect(c.textContent).not.toContain("上限");
    cleanup();
    const over = show({ ...base, expired: 21 });
    await screen.findByText("21件");
    expect(over.textContent).toContain("1件も消さずに失敗します");
  });

  it("画面：数えられなかったら 0 件と出さない", async () => {
    const c = show(null, false);
    await screen.findByText("件数を取得できませんでした。");
    expect(c.textContent).not.toMatch(/0件/);
  });
});

describe("毎日のワークフロー", () => {
  const yml = readFileSync(".github/workflows/telemetry.yml", "utf8");
  const [record, retention] = yml.split("\n  contact-retention:\n");

  it("既存の記録と別のジョブで、互いを待たない", () => {
    expect(record).toContain("\n  record:\n");
    expect(retention).toContain("/api/cron/contact-retention");
    expect(yml).not.toMatch(/^\s*needs:/m);
  });

  it("応答を公開ログに出さず、削除の環境変数も設定しない", () => {
    expect(retention).toContain("-o /dev/null");
    expect(retention).not.toMatch(/response\.json|\bcat\b/);
    for (const file of ["telemetry.yml", "deploy.yml"])
      expect(readFileSync(`.github/workflows/${file}`, "utf8")).not.toContain(
        FLAG,
      );
  });
});
