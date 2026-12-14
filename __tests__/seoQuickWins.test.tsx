import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { ArticleJsonLd } from "@/components/JsonLd";
import { contentYears } from "@/lib/kigakuContent";
import {
  HOME_TITLE,
  featuredMovingYear,
  homeDescription,
  homeMetadata,
} from "@/lib/homePage";
import { homeOriginRewritePath } from "@/lib/homeOriginRewrite";
import { SITE_AUTHOR, SITE_AUTHOR_ID } from "@/lib/siteAuthor";

describe("ホームの検索意図", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("title は吉方位と日取りを前に出す", () => {
    expect(HOME_TITLE).toBe(
      "引越しの吉方位と日取りを決める｜方位と家賃相場で比べる | Cloud Palette",
    );
    expect(homeMetadata().title).toEqual({ absolute: HOME_TITLE });
  });

  it("10月以降は翌年、それ以前はその年の引越し吉方位へつなぐ", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-02T12:00:00+09:00"));
    expect(featuredMovingYear()).toBe(2027);
    expect(contentYears()).toContain(2027);
    expect(homeDescription()).toContain("2027年");
    const home = readFileSync("src/components/home/HomeMain.tsx", "utf8");
    expect(home).toContain("引越しの吉方位と日取りを決める");
    expect(home).toContain("{year}年の引越し吉方位");
    expect(home).toContain("href={`/houi/${year}`}");
    expect(home).toContain('href="/houi#honmei-lookup"');
    vi.setSystemTime(new Date("2027-06-01T12:00:00+09:00"));
    expect(featuredMovingYear()).toBe(2027);
    vi.setSystemTime(new Date("2027-10-01T12:00:00+09:00"));
    expect(featuredMovingYear()).toBe(2028);
    expect(contentYears()).toContain(2028);
  });
});

describe("ホームの起点は / を動的にしない", () => {
  it("都市クエリとログインだけを内部パスへ振る", () => {
    expect(homeOriginRewritePath("/", "osaka", false)).toBe(
      "/home-origin/osaka",
    );
    expect(homeOriginRewritePath("/", "osaka", true)).toBe(
      "/home-origin/registered",
    );
    expect(homeOriginRewritePath("/", null, true)).toBe(
      "/home-origin/registered",
    );
    expect(homeOriginRewritePath("/", "nope", true)).toBe(
      "/home-origin/registered",
    );
    expect(homeOriginRewritePath("/", null, false)).toBeNull();
    expect(homeOriginRewritePath("/houi", "osaka", true)).toBeNull();
  });

  it("middleware がその振り分けを使う", () => {
    const src = readFileSync("src/middleware.ts", "utf8");
    expect(src).toContain("homeOriginRewritePath");
  });
});

describe("運営者", () => {
  it("編集部は既にあるチャンネルだけを指す", () => {
    expect(SITE_AUTHOR.name).toBe("Cloud Palette 編集部");
    expect(SITE_AUTHOR.sameAs).toEqual([
      "https://www.youtube.com/@houi-sumai-techo",
      "https://www.youtube.com/@penthouse-focus",
      "https://www.youtube.com/@AIの数式",
      "https://x.com/cloud8wq",
    ]);
    expect(SITE_AUTHOR.knowsAbout).toEqual(["九星気学", "方位", "暦", "Web"]);
    const layout = readFileSync("src/app/layout.tsx", "utf8");
    expect(layout).toContain('"@type": "Organization"');
    expect(layout).not.toContain('"@type": "Person"');
    expect(layout).toContain("SITE_AUTHOR_ID");
    const about = readFileSync("src/app/about/page.tsx", "utf8");
    expect(about).toContain("SITE_AUTHOR.name");
    expect(about).not.toMatch(/石橋|Ishibashi|資格者|鑑定士|監修/);
  });

  it("記事の author は編集部を指し、バイラインを出す", () => {
    const html = renderToStaticMarkup(
      <ArticleJsonLd
        type="BlogPosting"
        headline="題"
        description="説明"
        path="/blog/example"
      />,
    );
    expect(html).toContain(`"@id":"${SITE_AUTHOR_ID}"`);
    expect(html).toContain(
      '"publisher":{"@id":"https://cloud-palette.com/#organization"}',
    );
    const blog = readFileSync("src/app/blog/[slug]/page.tsx", "utf8");
    expect(blog).toContain("<OperatorByline />");
  });
});
