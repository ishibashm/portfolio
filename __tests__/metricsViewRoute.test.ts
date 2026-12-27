import { beforeEach, describe, expect, it, vi } from "vitest";

const createMock = vi.fn();
const getAuthUserMock = vi.fn();

vi.mock("@/lib/prisma", () => ({
  default: {
    pageView: {
      create: (...args: unknown[]) => createMock(...args),
    },
  },
}));

vi.mock("@/lib/userConfig", () => ({
  getAuthUser: (...args: unknown[]) => getAuthUserMock(...args),
}));

import { POST } from "@/app/api/metrics/view/route";

function makeRequest(ua: string, path = "/houi/today") {
  return new Request("https://cloud-palette.com/api/metrics/view", {
    method: "POST",
    headers: {
      "user-agent": ua,
      "x-forwarded-for": "203.0.113.10",
    },
    body: JSON.stringify({ path, referrer: "", internal: false }),
  });
}

describe("POST /api/metrics/view bot exclusion", () => {
  beforeEach(() => {
    createMock.mockReset().mockResolvedValue({});
    getAuthUserMock.mockReset().mockResolvedValue(null);
  });

  it.each([
    "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/156.0.8078.47 Safari/537.36",
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36 (compatible; meta-webindexer/1.1 (+https://developers.facebook.com/docs/sharing/webmasters/web-crawlers))",
    "Mozilla/5.0 (compatible; SERankingBacklinksBot/1.0; +https://seranking.com/backlinks-crawler)",
    "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; GoogleOther) Chrome/131.0.0.0 Safari/537.36",
    "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
    "curl/8.18.0",
    "python-httpx/0.27.2",
  ])("returns 204 without calling DB or auth for bot UA: %s", async (ua) => {
    const res = await POST(makeRequest(ua));
    expect(res.status).toBe(204);
    expect(createMock).not.toHaveBeenCalled();
    expect(getAuthUserMock).not.toHaveBeenCalled();
  });

  it.each([
    [
      "desktop Chrome",
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
      "pc",
    ],
    [
      "mobile Safari",
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.7 Mobile/15E148 Safari/604.1",
      "mobile",
    ],
    [
      "desktop Firefox",
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:135.0) Gecko/20100101 Firefox/135.0",
      "pc",
    ],
    [
      "desktop Edge",
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0",
      "pc",
    ],
  ])("records page view for normal browser (%s)", async (_, ua, device) => {
    const res = await POST(makeRequest(ua, "/houi/2027/4"));
    expect(res.status).toBe(204);
    expect(createMock).toHaveBeenCalledTimes(1);
    expect(createMock).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          path: "/houi/2027/4",
          device,
          is_internal: false,
        }),
      }),
    );
  });
});
