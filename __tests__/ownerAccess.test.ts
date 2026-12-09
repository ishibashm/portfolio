// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/*
  持ち主（サイトの本人）の判定。/bunseki の本人だけのカード（騰落レシオ
  25 日）と、管理者 API（denyUnlessAdmin）が同じ getOwnerAccess を見る。
  ログイン中の利用者は userConfig.getAuthUser を差し替えて作る。
*/
const mockGetAuthUser = vi.fn();
vi.mock("@/lib/userConfig", () => ({
  getAuthUser: () => mockGetAuthUser(),
}));

const { denyUnlessAdmin, getOwnerAccess } = await import("@/lib/adminApi");

const user = (email: string) => ({
  id: "00000000-0000-4000-8000-000000000000",
  email,
  emailVerified: true,
});

describe("getOwnerAccess と denyUnlessAdmin", () => {
  beforeEach(() => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("ADMIN_EMAIL", "owner@example.com");
    mockGetAuthUser.mockReset();
  });
  afterEach(() => vi.unstubAllEnvs());

  it("anonymous → 401", async () => {
    mockGetAuthUser.mockResolvedValue(null);
    expect(await getOwnerAccess()).toBe("anonymous");
    expect((await denyUnlessAdmin())?.status).toBe(401);
  });

  it("another signed-in user → 403", async () => {
    mockGetAuthUser.mockResolvedValue(user("stranger@example.com"));
    expect(await getOwnerAccess()).toBe("forbidden");
    expect((await denyUnlessAdmin())?.status).toBe(403);
  });

  it("the owner → allowed", async () => {
    mockGetAuthUser.mockResolvedValue(user("owner@example.com"));
    expect(await getOwnerAccess()).toBe("owner");
    expect(await denyUnlessAdmin()).toBeNull();
  });

  it("in production with ADMIN_EMAIL unset, nobody is the owner", async () => {
    vi.stubEnv("ADMIN_EMAIL", "");
    mockGetAuthUser.mockResolvedValue(user("owner@example.com"));
    expect(await getOwnerAccess()).toBe("forbidden");
    expect((await denyUnlessAdmin())?.status).toBe(403);
  });
});
