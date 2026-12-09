import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { OwnerAccess } from "@/lib/adminApi";

/*
  /bunseki を実際に描いて、本人だけの札（騰落レシオ 25 日）が
  匿名・別の利用者には出ず、持ち主にだけ出ることを確かめる。

  - 外への取得は全部失敗させる（既存の「全部失敗」の検査と同じ形）
  - 持ち主の判定 getOwnerAccess だけ差し替える
  - J-Quants の鍵は無いので、本番以外のこのテストではサンプルの
    クライアントが選ばれる（本物の API は呼ばない）
*/
let access: OwnerAccess = "anonymous";
vi.mock("@/lib/adminApi", () => ({
  getOwnerAccess: async () => access,
}));
vi.mock("@/lib/todayWeather/registeredOrigin", () => ({
  getRegisteredProfile: async () => null,
}));

const { default: BunsekiDashboardPage } = await import("@/app/bunseki/page");
const { __resetMarketCacheForTests } =
  await import("@/lib/bunseki/marketSources");
const { OWNER_ADR_SAMPLE_LABEL, OWNER_ADR_TITLE } =
  await import("@/components/bunseki/ParallelGrid");

async function renderPage(): Promise<string> {
  const element = await BunsekiDashboardPage({
    searchParams: Promise.resolve({}),
  });
  return renderToStaticMarkup(element);
}

describe("/bunseki の本人だけの札", () => {
  beforeEach(() => {
    __resetMarketCacheForTests();
    vi.stubEnv("JQUANTS_API_KEY", "");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("error", { status: 500 })),
    );
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    __resetMarketCacheForTests();
  });

  it.each(["anonymous", "forbidden"] as const)(
    "is absent from the HTML for %s",
    async (a) => {
      access = a;
      const html = await renderPage();
      expect(html).toContain('id="parallel"'); // 格子そのものは出ている
      expect(html).not.toContain('data-parallel-tile="owner-adr"');
      expect(html).not.toContain(OWNER_ADR_TITLE);
      expect(html).not.toContain("J-Quants");
    },
  );

  it("is present for the owner, labelled as sample data when there is no key", async () => {
    access = "owner";
    const html = await renderPage();
    expect(html).toContain('data-parallel-tile="owner-adr"');
    expect(html).toContain(OWNER_ADR_TITLE);
    expect(html).toContain(OWNER_ADR_SAMPLE_LABEL);
  });
});
