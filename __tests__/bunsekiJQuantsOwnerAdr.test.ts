// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createLiveClient,
  createSampleClient,
  MAX_RETRIES_ON_429,
  selectJQuantsClient,
  type JQuantsClient,
} from "@/lib/bunseki/jquantsClient";
import { __resetMarketCacheForTests } from "@/lib/bunseki/marketSources";
import {
  computeOwnerAdvanceDecline,
  fetchOwnerAdvanceDecline,
  loadOwnerAdvanceDecline,
} from "@/lib/bunseki/ownerAdvanceDecline";

/*
  本物の J-Quants は一度も呼ばない。fetch は全部ここで差し替える。
  鍵は作り物（"test-key-…"）。
*/
const FAKE_KEY = "test-key-not-real-0000";

function jsonResponse(
  body: unknown,
  status = 200,
  headers: Record<string, string> = {},
) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });
}

describe("selectJQuantsClient（モックへの切り替え）", () => {
  it("uses the live client when JQUANTS_API_KEY is set", () => {
    expect(selectJQuantsClient({ JQUANTS_API_KEY: FAKE_KEY })?.kind).toBe(
      "live",
    );
  });

  it("falls back to the sample client outside production when the key is missing", () => {
    expect(selectJQuantsClient({ NODE_ENV: "development" })?.kind).toBe(
      "sample",
    );
    expect(
      selectJQuantsClient({ NODE_ENV: "development", JQUANTS_API_KEY: "  " })
        ?.kind,
    ).toBe("sample");
  });

  it("returns null in production without a key, so sample values are never shown in production", () => {
    expect(selectJQuantsClient({ NODE_ENV: "production" })).toBeNull();
  });
});

describe("createLiveClient", () => {
  it("sends the key only in x-api-key and follows pagination_key until it is absent", async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        jsonResponse({
          data: [{ Date: "2026-12-08", Code: "11110", C: 1, AdjC: 1 }],
          pagination_key: "next-1",
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          data: [{ Date: "2026-12-08", Code: "22220", C: null, AdjC: null }],
        }),
      );
    const client = createLiveClient({ apiKey: FAKE_KEY, fetchImpl });
    const rows = await client.dailyBars("2026-12-08");

    expect(rows).toEqual([
      { Date: "2026-12-08", Code: "11110", C: 1, AdjC: 1 },
      { Date: "2026-12-08", Code: "22220", C: null, AdjC: null },
    ]);
    const [url1, init1] = fetchImpl.mock.calls[0];
    expect(String(url1)).toBe(
      "https://api.jquants.com/v2/equities/bars/daily?date=2026-12-08",
    );
    expect(init1?.headers).toEqual({ "x-api-key": FAKE_KEY });
    expect(String(url1)).not.toContain(FAKE_KEY);
    expect(String(fetchImpl.mock.calls[1][0])).toContain(
      "pagination_key=next-1",
    );
  });

  it("reads Mkt from the listed-issue master", async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValueOnce(
      jsonResponse({
        data: [
          { Code: "11110", Mkt: "0111", MktNm: "プライム" },
          { Code: "22220", Mkt: "0112", MktNm: "スタンダード" },
        ],
      }),
    );
    const client = createLiveClient({ apiKey: FAKE_KEY, fetchImpl });
    expect(await client.master("2026-12-08")).toEqual([
      { Code: "11110", Mkt: "0111" },
      { Code: "22220", Mkt: "0112" },
    ]);
    expect(String(fetchImpl.mock.calls[0][0])).toContain(
      "/v2/equities/master?",
    );
  });

  it("waits and retries on 429, honouring Retry-After", async () => {
    const sleep = vi.fn<(ms: number) => Promise<void>>(async () => {});
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(jsonResponse({}, 429, { "retry-after": "2" }))
      .mockResolvedValueOnce(jsonResponse({ data: [] }));
    const client = createLiveClient({ apiKey: FAKE_KEY, fetchImpl, sleep });
    expect(await client.dailyBars("2026-12-06")).toEqual([]);
    expect(sleep).toHaveBeenCalledWith(2000);
  });

  it("gives up after a finite number of 429 retries, without the key in the error", async () => {
    const sleep = vi.fn<(ms: number) => Promise<void>>(async () => {});
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockImplementation(async () => jsonResponse({}, 429));
    const client = createLiveClient({ apiKey: FAKE_KEY, fetchImpl, sleep });
    const err = await client.dailyBars("2026-12-08").catch((e: unknown) => e);
    expect(err).toBeInstanceOf(Error);
    expect(String(err)).not.toContain(FAKE_KEY);
    expect(fetchImpl).toHaveBeenCalledTimes(MAX_RETRIES_ON_429 + 1);
    // 1・2・4 秒と延ばす
    expect(sleep.mock.calls.map((c) => c[0])).toEqual([1000, 2000, 4000]);
  });

  it("treats a response without a data array as a failure, not as an empty day", async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(jsonResponse({ daily_quotes: [] }));
    const client = createLiveClient({ apiKey: FAKE_KEY, fetchImpl });
    await expect(client.dailyBars("2026-12-08")).rejects.toThrow();
  });
});

describe("サンプルのクライアント", () => {
  it("has no trading on weekends and marks itself as sample", async () => {
    const c = createSampleClient();
    expect(c.kind).toBe("sample");
    expect(await c.dailyBars("2026-12-06")).toEqual([]); // 日曜
    expect((await c.dailyBars("2026-12-08")).length).toBeGreaterThan(0);
  });

  it("computes a 25-day value from 26 trading days", async () => {
    const res = await computeOwnerAdvanceDecline(
      createSampleClient(),
      "2026-12-09",
    );
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.data.kind).toBe("sample");
    expect(res.data.tradingDays).toBe(26);
    expect(res.data.latest.date).toBe("2026-12-09");
    expect(typeof res.data.latest.value).toBe("number");
  });
});

describe("24 時間のキャッシュ", () => {
  beforeEach(() => __resetMarketCacheForTests());
  afterEach(() => __resetMarketCacheForTests());

  function countingClient(kind: JQuantsClient["kind"]): {
    client: JQuantsClient;
    calls: () => number;
  } {
    const base = createSampleClient();
    let n = 0;
    return {
      client: {
        kind,
        dailyBars: (d) => {
          n += 1;
          return base.dailyBars(d);
        },
        master: (d) => base.master(d),
      },
      calls: () => n,
    };
  }

  it("serves the same day from memory within 24 hours and refetches after", async () => {
    let t = Date.UTC(2026, 11, 9, 3);
    const now = () => t;
    const { client, calls } = countingClient("sample");
    await fetchOwnerAdvanceDecline(client, "2026-12-09", now);
    const first = calls();
    expect(first).toBeGreaterThan(0);

    t += 23 * 3600 * 1000;
    await fetchOwnerAdvanceDecline(client, "2026-12-09", now);
    expect(calls()).toBe(first);

    t += 2 * 3600 * 1000;
    await fetchOwnerAdvanceDecline(client, "2026-12-09", now);
    expect(calls()).toBe(first * 2);
  });

  it("keeps sample and live results under different keys", async () => {
    const now = () => Date.UTC(2026, 11, 9, 3);
    const sample = countingClient("sample");
    const live = countingClient("live");
    const a = await fetchOwnerAdvanceDecline(sample.client, "2026-12-09", now);
    const b = await fetchOwnerAdvanceDecline(live.client, "2026-12-09", now);
    expect(live.calls()).toBeGreaterThan(0);
    expect(a.ok && a.data.kind).toBe("sample");
    expect(b.ok && b.data.kind).toBe("live");
  });
});

describe("loadOwnerAdvanceDecline（本人だけ）", () => {
  it.each(["anonymous", "forbidden"] as const)(
    "returns null for %s and never selects a client or fetches",
    async (access) => {
      const selectClient = vi.fn(() => createSampleClient());
      const fetcher = vi.fn(fetchOwnerAdvanceDecline);
      const res = await loadOwnerAdvanceDecline({
        access,
        todayJst: "2026-12-09",
        selectClient,
        fetcher,
      });
      expect(res).toBeNull();
      expect(selectClient).not.toHaveBeenCalled();
      expect(fetcher).not.toHaveBeenCalled();
    },
  );

  it("fetches for the owner", async () => {
    __resetMarketCacheForTests();
    const res = await loadOwnerAdvanceDecline({
      access: "owner",
      todayJst: "2026-12-09",
      selectClient: () => createSampleClient(),
    });
    expect(res?.ok).toBe(true);
  });

  it("returns null for the owner when no client is available (本番で鍵が無い)", async () => {
    const res = await loadOwnerAdvanceDecline({
      access: "owner",
      todayJst: "2026-12-09",
      selectClient: () => null,
    });
    expect(res).toBeNull();
  });
});
