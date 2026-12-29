import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";

/**
 * /api/admin/contact（お問い合わせの一覧と、対応済みの切り替え）。
 *
 * 守るもの:
 *   1. 管理者以外には中身も件数も返さず、DB にも触らない
 *   2. どの応答も控えさせない（no-store）
 *   3. `handled` と `resolved_at` を必ず一緒に書き、対応日時を上書きしない
 *   4. 失敗しても、入力や行の中身を応答・ログに出さない
 */
type Row = {
  id: string;
  name: string;
  email: string;
  body: string;
  user_agent: string | null;
  created_at: Date;
  handled: boolean;
  resolved_at: Date | null;
};
type Where = { id?: string; handled?: boolean };

const { getUser, db } = vi.hoisted(() => ({
  getUser: vi.fn(),
  db: {
    count: vi.fn(),
    findMany: vi.fn(),
    findUnique: vi.fn(),
    updateMany: vi.fn(),
  },
}));
vi.mock("@/utils/supabase/server", () => ({
  createClient: async () => ({ auth: { getUser } }),
}));
vi.mock("@/lib/prisma", () => ({ default: { contact_messages: db } }));

import { GET, PATCH } from "@/app/api/admin/contact/route";

const OWNER = "owner@example.com";
const uuid = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
let rows: Row[];

const matches =
  (where: Where = {}) =>
  (r: Row) =>
    (where.id === undefined || r.id === where.id) &&
    (where.handled === undefined || r.handled === where.handled);

function seed(n: number) {
  rows = Array.from({ length: n }, (_, i) => ({
    id: uuid(i + 1),
    name: `架空の人${i + 1}`,
    email: `person${i + 1}@example.com`,
    body: `本文${i + 1}`,
    user_agent: "old-agent",
    // 番号が大きいほど新しい。
    created_at: new Date(Date.UTC(2026, 11, 1, 0, i)),
    handled: false,
    resolved_at: null,
  }));
}

const login = (email: string | null) =>
  getUser.mockResolvedValue({
    data: { user: email ? { id: uuid(999), email } : null },
    error: null,
  });
const get = (query = "") =>
  GET(new Request(`https://example.com/api/admin/contact${query}`));
const patch = (body: unknown) =>
  PATCH(
    new Request("https://example.com/api/admin/contact", {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  );

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("ADMIN_EMAIL", OWNER);
  vi.stubEnv("NODE_ENV", "production");
  seed(0);
  login(OWNER);
  db.count.mockImplementation(
    async (a?: { where?: Where }) => rows.filter(matches(a?.where)).length,
  );
  db.findMany.mockImplementation(
    async (a: {
      where: Where;
      skip: number;
      take: number;
      select: Record<string, true>;
    }) =>
      rows
        .filter(matches(a.where))
        .sort((x, y) => +y.created_at - +x.created_at)
        .slice(a.skip, a.skip + a.take)
        .map((r) =>
          Object.fromEntries(
            Object.entries(r).filter(([key]) => a.select[key]),
          ),
        ),
  );
  db.findUnique.mockImplementation(
    async (a: { where: Where }) => rows.find(matches(a.where)) ?? null,
  );
  db.updateMany.mockImplementation(
    async (a: { where: Where; data: Partial<Row> }) => {
      const hit = rows.filter(matches(a.where));
      for (const r of hit) Object.assign(r, a.data);
      return { count: hit.length };
    },
  );
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

describe("権限", () => {
  for (const [who, email, status] of [
    ["未ログイン", null, 401],
    ["一般のログイン", "someone@example.com", 403],
  ] as const) {
    it(`${who}には中身も件数も返さず、DB にも触らない`, async () => {
      seed(3);
      login(email);
      for (const res of [
        await get(),
        await get("?view=count"),
        await get("?status=all"),
        await patch({ id: uuid(1), handled: true }),
      ]) {
        expect(res.status).toBe(status);
        expect(res.headers.get("cache-control")).toBe("private, no-store");
        const body = await res.json();
        expect(Object.keys(body).sort()).toEqual(["error", "success"]);
        expect(JSON.stringify(body)).not.toMatch(/架空|本文|person|\d/);
      }
      for (const fn of Object.values(db)) expect(fn).not.toHaveBeenCalled();
      expect(rows.every((r) => !r.handled)).toBe(true);
    });
  }

  it("本番で ADMIN_EMAIL が無ければ、誰にも見せない", async () => {
    vi.stubEnv("ADMIN_EMAIL", "");
    expect((await get()).status).toBe(403);
    expect(db.count).not.toHaveBeenCalled();
  });
});

describe("一覧", () => {
  it("0 件", async () => {
    const res = await get();
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect((await res.json()).data).toEqual({
      open: 0,
      total: 0,
      page: 1,
      pageCount: 1,
      messages: [],
    });
  });

  it("45 件は 20 件ずつ、新しい順に、抜けも重なりもなく出る", async () => {
    seed(45);
    const ids: string[] = [];
    for (const page of [1, 2, 3]) {
      const { data } = await (await get(`?page=${page}`)).json();
      expect(data).toMatchObject({ open: 45, total: 45, page, pageCount: 3 });
      ids.push(...data.messages.map((m: { id: string }) => m.id));
    }
    expect(ids).toEqual(rows.map((r) => r.id).reverse());
  });

  it("範囲の外や数字でないページは、ある頁に寄せる", async () => {
    seed(45);
    for (const [asked, page] of [
      ["99", 3],
      ["0", 1],
      ["-1", 1],
      ["1.5", 1],
      ["abc", 1],
    ] as const)
      expect((await (await get(`?page=${asked}`)).json()).data.page).toBe(page);
  });

  it("既定は未対応だけ。すべてを選ぶと対応済みも出る", async () => {
    seed(3);
    rows[0].handled = true;
    expect((await (await get()).json()).data).toMatchObject({
      open: 2,
      total: 2,
    });
    expect((await (await get("?status=all")).json()).data).toMatchObject({
      open: 2,
      total: 3,
    });
  });

  it("件数だけの口は、行を読まない", async () => {
    seed(3);
    expect((await (await get("?view=count")).json()).data).toEqual({ open: 3 });
    expect(db.findMany).not.toHaveBeenCalled();
  });

  it("以前の行に残っている user_agent は返さない", async () => {
    seed(1);
    expect(await (await get()).text()).not.toMatch(/old-agent|user_agent/);
  });
});

describe("対応済みの切り替え", () => {
  it("対応済みにすると日時が入り、戻すと消える", async () => {
    seed(2);
    vi.useFakeTimers({ now: new Date("2026-12-29T03:00:00Z") });
    const done = await patch({ id: uuid(1), handled: true });
    expect(done.headers.get("cache-control")).toBe("private, no-store");
    expect((await done.json()).data).toEqual({
      open: 1,
      handled: true,
      resolvedAt: "2026-12-29T03:00:00.000Z",
    });
    expect(rows[1].handled).toBe(false);

    expect(
      (await (await patch({ id: uuid(1), handled: false })).json()).data,
    ).toEqual({ open: 2, handled: false, resolvedAt: null });
    expect(rows[0]).toMatchObject({ handled: false, resolved_at: null });
  });

  it("二度押しても、最初に対応した日時を上書きしない", async () => {
    seed(1);
    vi.useFakeTimers({ now: new Date("2026-12-29T03:00:00Z") });
    await patch({ id: uuid(1), handled: true });
    vi.setSystemTime(new Date("2026-12-30T03:00:00Z"));
    const again = await (await patch({ id: uuid(1), handled: true })).json();
    expect(again.data.resolvedAt).toBe("2026-12-29T03:00:00.000Z");
  });

  it("無い行は 404、形の違う入力は 400 で、何も書かない", async () => {
    seed(1);
    expect((await patch({ id: uuid(7), handled: true })).status).toBe(404);
    db.updateMany.mockClear();
    for (const bad of [
      {},
      { id: "1", handled: true },
      { id: uuid(1) },
      { id: uuid(1), handled: "true" },
      { id: uuid(1), handled: true, body: "x" },
    ])
      expect((await patch(bad)).status).toBe(400);
    expect(db.updateMany).not.toHaveBeenCalled();
  });
});

it("DB の失敗は 500。例外の中身を応答にもログにも出さない", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  const secret = new Error("person1@example.com 本文1");
  db.count.mockRejectedValue(secret);
  db.updateMany.mockRejectedValue(secret);
  for (const res of [
    await get(),
    await patch({ id: uuid(1), handled: true }),
  ]) {
    expect(res.status).toBe(500);
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(await res.text()).not.toMatch(/person1|本文1/);
  }
  expect(log).toHaveBeenCalledTimes(2);
  expect(JSON.stringify(log.mock.calls)).not.toMatch(/person1|本文1/);
  log.mockRestore();
});
