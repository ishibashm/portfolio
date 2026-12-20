import { afterEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { HonmeiStarLinks } from "@/components/houi/HonmeiStarLinks";
import TenchusatsuPage from "@/app/houi/tenchusatsu/page";
import { contentYears } from "@/lib/kigakuContent";

vi.mock("@/components/guide/GuideCharacter", () => ({ default: () => null }));

afterEach(() => vi.useRealTimers());

function hrefs(html: string): string[] {
  const doc = new DOMParser().parseFromString(html, "text/html");
  return [...doc.querySelectorAll("a")].map((a) => a.getAttribute("href")!);
}

/*
  Google に索引されていない中核ページ（翌年の年まとめ・本命星別 9 頁・
  年間の日取り・天中殺の早見）へ、トップと関連ページから内部リンクを集める
  （2026-12-20 の AI Search Visibility の指摘）。
*/
describe("中核ページへの内部リンク", () => {
  it("トップの本命星の入口は、当年に加えて翌年の 9 星・年まとめ・年間の日取り・天中殺へつなぐ", () => {
    const html = renderToStaticMarkup(
      <HonmeiStarLinks year={2026} withNextYear />,
    );
    const links = hrefs(html);
    for (const year of [2026, 2027]) {
      for (let star = 1; star <= 9; star++) {
        expect(links).toContain(`/houi/${year}/${star}`);
      }
    }
    expect(links).toContain("/houi/2027");
    expect(links).toContain("/calendar/2027");
    expect(links).toContain("/houi/tenchusatsu");
    expect(readFileSync("src/components/home/HomeMain.tsx", "utf8")).toContain(
      "<HonmeiStarLinks year={year} withNextYear />",
    );
  });

  it("withNextYear を付けなければ従来どおり当年の 9 星だけ（/houi の一覧はこちら）", () => {
    const links = hrefs(renderToStaticMarkup(<HonmeiStarLinks year={2026} />));
    expect(links).toHaveLength(9);
    expect(links.every((h) => h.startsWith("/houi/2026/"))).toBe(true);
  });

  it("天中殺の早見から、当年・翌年の年まとめと年間の日取りへつなぐ", () => {
    const links = hrefs(renderToStaticMarkup(TenchusatsuPage()));
    for (const year of contentYears().slice(0, 2)) {
      expect(links).toContain(`/houi/${year}`);
      expect(links).toContain(`/calendar/${year}`);
    }
  });
});
