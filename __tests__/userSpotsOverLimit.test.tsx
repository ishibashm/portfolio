import { act, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { UserSpotLimitNote } from "@/components/map/UserSpotLimitNote";
import { deleteAccountData } from "@/lib/accountData";
import {
  MAX_USER_SPOTS,
  USER_SPOTS_STORAGE_KEY,
  addUserSpot,
  isUnsentSpot,
  mergeUserSpots,
  readUserSpots,
  removeUserSpot,
  resetUserSpotsSyncForTest,
  syncUserSpots,
  type UserSpot,
} from "@/lib/userSpots";

/**
 * アカウントが上限（50 件）のとき、端末にしか無い地点を失わないこと。
 * サーバーは、API と同じく新しい地点だけを上限で断る代用品。
 */
const URL_A = "https://example.com/room/1";
const db = new Map<string, UserSpot>();
let posts: string[] = [];
let serial = 0;

const keyOf = (s: { lat: number; lon: number }) => `${s.lat},${s.lon}`;
const reply = (body: unknown, status = 200) =>
  ({ ok: status < 300, status, json: async () => body }) as Response;

const make = (prefix: string, count: number, lat: number): UserSpot[] =>
  Array.from({ length: count }, (_, i) => ({
    id: `${prefix}${i}`,
    name: `${prefix}${i}`,
    lat: lat + i / 100,
    lon: 139,
    url: URL_A,
    memo: `メモ${i}`,
    createdAt: new Date(Date.UTC(2026, 0, 1, 0, i)).toISOString(),
  }));
const seedServer = (list: UserSpot[]) => {
  db.clear();
  for (const s of list) db.set(keyOf(s), s);
};
const seedLocal = (list: UserSpot[]) =>
  localStorage.setItem(USER_SPOTS_STORAGE_KEY, JSON.stringify(list));
const waiting = () => readUserSpots().filter(isUnsentSpot);
const signIn = () => {
  document.cookie = "sb-test-auth-token=1";
};
const signOut = () => {
  document.cookie = "sb-test-auth-token=; max-age=0";
};
async function reopen() {
  resetUserSpotsSyncForTest();
  await syncUserSpots();
}

beforeEach(() => {
  localStorage.clear();
  db.clear();
  posts = [];
  serial = 0;
  signIn();
  resetUserSpotsSyncForTest();
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      if (url === "/api/user-config") {
        db.clear();
        return reply({});
      }
      if (init?.method === "DELETE") {
        const id = new URL(url, "http://localhost").searchParams.get("id");
        for (const [key, s] of db) if (s.id === id) db.delete(key);
        return reply({ ok: true });
      }
      if (url !== "/api/spots") return reply({});
      if (init?.method !== "POST") return reply({ spots: [...db.values()] });
      const body = JSON.parse(String(init.body)) as UserSpot;
      posts.push(body.name);
      const old = db.get(keyOf(body));
      if (!old && db.size >= MAX_USER_SPOTS) return reply({}, 409);
      const saved = {
        ...body,
        id: old?.id ?? `cnew${++serial}`,
        createdAt: old?.createdAt ?? "2026-06-01T00:00:00.000Z",
      };
      db.set(keyOf(body), saved);
      return reply({ spot: saved });
    }),
  );
});
afterEach(() => {
  signOut();
  vi.unstubAllGlobals();
});

describe("アカウントの上限と、端末にしか無い地点", () => {
  it.each([
    [48, 2, 2],
    [49, 2, 1],
    [50, 2, 0],
    [50, 50, 0],
  ])(
    "サーバー %i 件＋端末だけ %i 件：%i 件を送り、残りは端末に残す",
    async (onServer, onDevice, sent) => {
      seedServer(make("cs", onServer, 30));
      seedLocal(make("a-", onDevice, 40));
      await reopen();
      expect(posts).toHaveLength(sent);
      expect(readUserSpots()).toHaveLength(onServer + onDevice);
      expect(waiting()).toHaveLength(onDevice - sent);
      for (const s of waiting())
        expect(s).toMatchObject({
          url: URL_A,
          memo: s.name.replace("a-", "メモ"),
        });

      /* 開き直しても減らず、断られると分かっている送信を繰り返さない */
      await reopen();
      await reopen();
      expect(posts).toHaveLength(sent);
      expect(readUserSpots()).toHaveLength(onServer + onDevice);
    },
  );

  it("ログインする前は送らず、ログイン後も失わない", async () => {
    seedServer(make("cs", 50, 30));
    seedLocal(make("a-", 3, 40));
    signOut();
    await reopen();
    expect(readUserSpots()).toHaveLength(3);
    signIn();
    await reopen();
    expect(waiting()).toHaveLength(3);
    signOut();
    await reopen();
    expect(waiting()).toHaveLength(3);
  });

  it("別の端末で空きができたら、次の同期で古い順に保存する", async () => {
    const server = make("cs", 50, 30);
    seedServer(server);
    seedLocal(make("a-", 3, 40));
    await reopen();
    seedServer(server.slice(2));
    await reopen();
    expect(posts).toEqual(["a-0", "a-1"]);
    expect(db.get("40,139")).toMatchObject({ url: URL_A, memo: "メモ0" });
    expect(waiting().map((s) => s.name)).toEqual(["a-2"]);
  });

  it("地図から 1 件消すと、待っている地点を 1 件だけ保存する", async () => {
    seedServer(make("cs", 50, 30));
    seedLocal(make("a-", 2, 40));
    await reopen();
    removeUserSpot("cs0");
    await vi.waitFor(() => expect(posts).toEqual(["a-0"]));
    await vi.waitFor(() => expect(waiting()).toHaveLength(1));
    expect(db.size).toBe(50);
    /* 待っている地点そのものを消しても、ほかは送らない */
    removeUserSpot("a-1");
    await new Promise((r) => setTimeout(r, 10));
    expect(posts).toEqual(["a-0"]);
  });

  it("上限のあいだも、保存済みの地点の変更は送る", async () => {
    seedServer(make("cs", 50, 30));
    seedLocal(make("a-", 1, 40));
    await reopen();
    addUserSpot({ name: "改名", lat: 30, lon: 139 });
    await vi.waitFor(() => expect(db.get("30,139")?.name).toBe("改名"));
    expect(waiting()).toHaveLength(1);
  });

  it("端末の件数は際限なく増えない", async () => {
    seedServer(make("cs", 50, 30));
    seedLocal(make("a-", 50, 40));
    await reopen();
    expect(addUserSpot({ name: "新", lat: 10, lon: 139 }).reason).toBe("full");
    expect(readUserSpots()).toHaveLength(100);
  });

  it("別のアカウントの地点は送らず、待っている地点を押し出さない", () => {
    const other = make("cother", 50, 20);
    const { list, toPush } = mergeUserSpots(
      [...other, ...make("a-", 3, 40)],
      make("cs", 50, 30),
    );
    expect(toPush).toEqual([]);
    expect(list).toHaveLength(100);
    expect(list.filter(isUnsentSpot)).toHaveLength(3);
    expect(list.filter((s) => s.id.startsWith("cs"))).toHaveLength(50);
  });

  it("一括削除では、待っている地点も消えて戻らない", async () => {
    seedServer(make("cs", 50, 30));
    seedLocal(make("a-", 3, 40));
    await reopen();
    expect(await deleteAccountData(fetch, localStorage)).toBe("cleared");
    await reopen();
    expect(readUserSpots()).toHaveLength(0);
    expect(db.size).toBe(0);
    expect(posts).toEqual([]);
  });
});

describe("地図の下の案内", () => {
  it("待っている件数を出し、無くなれば消える", async () => {
    seedServer(make("cs", 50, 30));
    seedLocal(make("a-", 1, 40));
    render(<UserSpotLimitNote />);
    expect(screen.queryByRole("status")).toBeNull();
    await act(reopen);
    expect(screen.getByRole("status")).toHaveTextContent(
      "1件は、この端末にだけ保存しています",
    );
    act(() => removeUserSpot("cs0"));
    await waitFor(() => expect(screen.queryByRole("status")).toBeNull());
  });

  it("上限でなければ出さない", async () => {
    seedLocal(make("a-", 2, 40));
    render(<UserSpotLimitNote />);
    await act(reopen);
    expect(screen.queryByRole("status")).toBeNull();
  });
});
