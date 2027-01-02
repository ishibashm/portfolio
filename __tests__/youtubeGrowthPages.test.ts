import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { GET as home } from "@/app/youtube-growth/route";
import { GET as privacy } from "@/app/youtube-growth/privacy/route";
import { GET as terms } from "@/app/youtube-growth/terms/route";
import { isProtectedRoute } from "@/utils/supabase/routeAccess";

/**
 * YouTube 分析ツールの説明 3 頁（Google の認証アプリの審査用）。
 *
 * 文面は審査に出したものと一字一句同じであること、広告と計測が
 * 入らないことを固定する。bodySha256 は元の文面の <body> の中身
 * （前後の改行を除く）のハッシュ。文面を改めるときは、元の文面を
 * 直してからここも直す。
 */
const PAGES = [
  {
    path: "/youtube-growth",
    get: home,
    title: "YouTube チャンネルの週次分析ツール | youtube-growth-weekly",
    bodySha256:
      "10cbb7aa979e7e90e46b04f5f101879e1c5215d5c1bc178e287517a14fffcede",
  },
  {
    path: "/youtube-growth/privacy",
    get: privacy,
    title: "プライバシーポリシー | youtube-growth-weekly",
    bodySha256:
      "3bc927918962bf9d24b5d02b2c37db81823a6dc11f23613d86290f175fe64505",
  },
  {
    path: "/youtube-growth/terms",
    get: terms,
    title: "利用条件 | youtube-growth-weekly",
    bodySha256:
      "befe9f51ef8c01b1cfba679b1bce8fc2dcbec1ae0fcb4feb719d790b988bf628",
  },
];

const read = (file: string) => readFileSync(join(process.cwd(), file), "utf8");

describe.each(PAGES)("$path", ({ path, get, title, bodySha256 }) => {
  it("ログインなしで HTML を 200 で返す", () => {
    const res = get();
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("text/html; charset=utf-8");
    expect(res.headers.get("set-cookie")).toBeNull();
    expect(isProtectedRoute(path)).toBe(false);
  });

  it("本文が審査に出す文面と一字一句同じ", async () => {
    const html = await get().text();
    const body = html.match(/<body>\n([\s\S]*)\n<\/body>/)?.[1] ?? "";
    expect(createHash("sha256").update(body).digest("hex")).toBe(bodySha256);
  });

  it("題にサイト名を足さず、canonical は自分を指し、索引しない", async () => {
    const html = await get().text();
    expect(html).toContain(`<title>${title}</title>`);
    expect(html).toContain(
      `<link rel="canonical" href="https://cloud-palette.com${path}">`,
    );
    expect(html).toContain('<meta name="robots" content="noindex, follow">');
  });

  it("外のプログラム・広告・計測・端末への書き込みが無い", async () => {
    const html = await get().text();
    expect(html).not.toMatch(/<(?:script|img|iframe|ins)\b[^>]*\bsrc=/i);
    expect(html).not.toMatch(
      /adsbygoogle|googlesyndication|google-adsense|gtag|metrics\/view|serviceWorker|document\.cookie|setItem/i,
    );
  });

  it("サイトマップから外れ、夜間監査の 2 つの一覧に入っている", () => {
    const config = createRequire(import.meta.url)(
      join(process.cwd(), "next-sitemap.config.js"),
    );
    expect(config.exclude).toContain(path);
    const loops = read(".github/workflows/site-audit.yml")
      .split("\n")
      .filter((line) => line.includes("for path in /login "));
    expect(loops).toHaveLength(2);
    for (const line of loops) expect(line.split(/[\s;]+/)).toContain(path);
  });
});

describe("配色", () => {
  it("globals.css のライト・ダークの色と同じ値を使う", async () => {
    const colors = (css: string, dark: boolean) => {
      const block = (
        dark ? /:root\.dark\s*\{([^}]*)\}/ : /:root\s*\{([^}]*)\}/
      ).exec(css)![1];
      return new Map(
        [...block.matchAll(/(--[\w-]+):\s*([^;]+)/g)].map((m) => [m[1], m[2]]),
      );
    };
    const html = await home().text();
    const css = read("src/app/globals.css");
    for (const dark of [false, true]) {
      const site = colors(css, dark);
      const own = colors(html, dark);
      expect(own.size).toBe(8);
      for (const [name, value] of own) {
        // globals.css の側は var(--…) で別の色を指すことがある
        const ref = /^var\((.+)\)$/.exec(site.get(name) ?? "");
        expect(value, name).toBe(site.get(ref ? ref[1] : name));
      }
    }
  });
});
