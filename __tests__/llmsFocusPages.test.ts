import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * llms.txt / llms-full.txt に、年の吉方位と月の日取りの頁が載ること。
 *
 * 2026-12-20 の監査（P1-4・P1-5）で見つかった 2 点を固定する。
 * - 検索で表示の多い /houi/2027・/houi/2027/4・/houi/2028/7・
 *   /calendar/2027-02・/calendar/2027-03 が、どちらにも 1 つも無かった
 * - llms-full.txt が、GET で 404 を返す /api/mcp/personal（既定で無効）と
 *   /profile/connections（頁が無い）を URL として載せていた
 *
 * 記事は DB を読むので、blogStore だけ差し替えて route をそのまま呼ぶ。
 */
vi.mock("@/lib/blogStore", () => ({
  loadBlogPosts: async () => [],
}));

const BASE = "https://cloud-palette.com";
const FOCUS = [
  `${BASE}/houi/2027)`,
  `${BASE}/houi/2027/4)`,
  `${BASE}/houi/2028/7)`,
  `${BASE}/calendar/2027-02)`,
  `${BASE}/calendar/2027-03)`,
];

async function body(path: "llms.txt" | "llms-full.txt"): Promise<string> {
  const mod =
    path === "llms.txt"
      ? await import("@/app/llms.txt/route")
      : await import("@/app/llms-full.txt/route");
  const res = await mod.GET();
  return res.text();
}

describe("llms の年・月の頁", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    // 監査の日（日本時間 2026-12-20 正午）
    vi.setSystemTime(new Date("2026-12-20T03:00:00Z"));
    vi.stubEnv("NEXT_PUBLIC_BASE_URL", BASE);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  it.each(["llms.txt", "llms-full.txt"] as const)(
    "%s に重点の 5 頁がリンクとして載る",
    async (path) => {
      const text = await body(path);
      for (const url of FOCUS) expect(text).toContain(url);
    },
  );

  it.each(["llms.txt", "llms-full.txt"] as const)(
    "%s の年の行は、生成している 3 年ぶん × 本命星 9 頁を持つ",
    async (path) => {
      const text = await body(path);
      for (const year of [2026, 2027, 2028]) {
        expect(text).toContain(`](${BASE}/houi/${year}):`);
        for (let star = 1; star <= 9; star++) {
          expect(text).toContain(`](${BASE}/houi/${year}/${star})`);
        }
      }
      // 頁を作っていない年は載せない
      expect(text).not.toContain(`${BASE}/houi/2029`);
    },
  );

  it("月の行は今月から 18 か月（2026-12〜2028-05）", async () => {
    const text = await body("llms.txt");
    expect(text).toContain(`${BASE}/calendar/2026-12)`);
    expect(text).toContain(`${BASE}/calendar/2028-05)`);
    expect(text).not.toContain(`${BASE}/calendar/2026-11)`);
    expect(text).not.toContain(`${BASE}/calendar/2028-06)`);
  });

  it.each(["llms.txt", "llms-full.txt"] as const)(
    "%s は GET で 404 になる URL を載せない",
    async (path) => {
      const text = await body(path);
      expect(text).not.toContain(`${BASE}/api/mcp/personal`);
      expect(text).not.toContain(`${BASE}/profile/connections`);
    },
  );
});
