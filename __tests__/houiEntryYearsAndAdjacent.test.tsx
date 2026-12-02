// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import {
  STARS,
  STAR_NAMES,
  contentYears,
  getYearDirections,
} from "@/lib/kigakuContent";

vi.mock("@/components/ads/AdBanner", () => ({ AdBanner: () => null }));
vi.mock("@/components/practitioners/PractitionerStrip", () => ({
  PractitionerStrip: () => null,
}));
vi.mock("@/components/motion/CompassDial", () => ({ CompassDial: () => null }));
vi.mock("@/components/houi/HonmeiLookup", () => ({ HonmeiLookup: () => null }));
vi.mock("@/components/houi/MagneticCompass", () => ({
  MagneticCompass: () => null,
}));
vi.mock("@/components/profile/ActiveProfileBadge", () => ({
  ActiveProfileBadge: () => null,
}));

afterEach(() => vi.useRealTimers());

const parse = (html: string) =>
  new DOMParser().parseFromString(html, "text/html");
const goodOf = (year: number, star: number) =>
  getYearDirections(year, star, "classical")
    .verdicts.filter((v) => v.kind === "good")
    .map((v) => v.jp);

describe("/houi: 3 年ぶんの入口ページ", () => {
  it("早見表が全ての 年×本命星 ページへリンクし、吉方位は年別ページと同じ計算", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-02T00:00:00+09:00"));
    const { default: Page } = await import("@/app/houi/page");
    const doc = parse(renderToStaticMarkup(<Page />));
    expect(doc.querySelector("h1")!.textContent).toContain("2026〜2028年");
    const section = doc.querySelector('[data-testid="houi-quick-table"]')!;
    const years = contentYears();
    expect(years).toEqual([2026, 2027, 2028]);
    // 列見出しは年の一覧ページへ。
    expect(
      [...section.querySelectorAll("thead a")].map((a) =>
        a.getAttribute("href"),
      ),
    ).toEqual(years.map((y) => `/houi/${y}`));
    const rows = [...section.querySelectorAll("tbody tr")];
    expect(rows).toHaveLength(9);
    rows.forEach((row, i) => {
      const star = STARS[i];
      expect(row.querySelector("th")!.textContent).toBe(STAR_NAMES[star]);
      const links = [...row.querySelectorAll("td a")];
      expect(links.map((a) => a.getAttribute("href"))).toEqual(
        years.map((y) => `/houi/${y}/${star}`),
      );
      links.forEach((a, j) => {
        const good = goodOf(years[j], star);
        expect(a.textContent).toBe(good.length ? good.join("・") : "なし");
      });
    });
    // 27 ページ全部に早見表からリンクがある。
    expect(section.querySelectorAll("tbody a")).toHaveLength(27);
  });

  it("題と説明文が 3 年ぶんの吉方位早見表になる", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2027-03-01T00:00:00+09:00"));
    const { generateMetadata } = await import("@/app/houi/page");
    const metadata = generateMetadata();
    expect(metadata.title).toBe(
      "2027・2028・2029年の吉方位早見表｜本命星と吉方位の調べ方",
    );
    expect(metadata.description).toContain("2027〜2029年の吉方位");
  });
});

describe("/houi/[year]/[star]: 前の年・次の年のリンク", () => {
  it("中の年は前後の両方、最初の年は次だけ、最後の年は前だけ", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-02T00:00:00+09:00"));
    vi.resetModules();
    const { default: Page } = await import("@/app/houi/[year]/[star]/page");
    const render = async (year: number, star: number) =>
      parse(
        renderToStaticMarkup(
          await Page({
            params: Promise.resolve({ year: String(year), star: String(star) }),
          }),
        ),
      );
    const links = (doc: Document) =>
      [...doc.querySelectorAll('[data-testid="houi-adjacent-years"] a')].map(
        (a) => ({
          href: a.getAttribute("href"),
          rel: a.getAttribute("rel"),
          text: a.textContent ?? "",
        }),
      );

    for (const star of STARS) {
      const middle = links(await render(2027, star));
      expect(middle.map((l) => l.href)).toEqual([
        `/houi/2026/${star}`,
        `/houi/2028/${star}`,
      ]);
      expect(middle.map((l) => l.rel)).toEqual(["prev", "next"]);
      const prevGood = goodOf(2026, star);
      expect(middle[0].text).toContain(
        `2026年の${STAR_NAMES[star]}の吉方位（${prevGood.length === 2 ? prevGood.join("と") : prevGood.join("・") || "なし"}）`,
      );
      expect(links(await render(2026, star)).map((l) => l.href)).toEqual([
        `/houi/2027/${star}`,
      ]);
      expect(links(await render(2028, star)).map((l) => l.href)).toEqual([
        `/houi/2027/${star}`,
      ]);
    }
  });
});
