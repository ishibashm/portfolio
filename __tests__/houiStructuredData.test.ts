import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import HouiPage from "@/app/houi/page";

const houi = readFileSync("src/app/houi/page.tsx", "utf8");
const today = readFileSync("src/app/houi/today/page.tsx", "utf8");

describe("/houi と /houi/today の構造化データ", () => {
  it("/houi は BreadcrumbList と FAQPage を出す", () => {
    expect(houi).toMatch(/<BreadcrumbJsonLd/);
    expect(houi).toMatch(/<FaqJsonLd items=\{HOUI_FAQ\}/);
    expect(houi).toMatch(/よくある質問/);
    expect(houi).toMatch(/HOUI_FAQ\.map\(\(\{ question, answer \}\)/);
    for (const question of [
      "本命星はどうやって調べますか？",
      "五黄殺とは何ですか？",
      "暗剣殺とは何ですか？",
    ]) {
      expect(houi).toContain(`question: "${question}"`);
    }
  });
  it("FAQ の答えは頁の本文（用語について）と同じ文言", () => {
    expect(houi).toMatch(
      /answer: "五黄土星が回座する方位。最も避けるべき方位とされます。"/,
    );
    expect(
      houi.split("五黄土星が回座する方位。最も避けるべき方位とされます。")
        .length,
    ).toBe(3);
    expect(houi.split("五黄殺の正反対にあたる方位です。").length).toBe(3);
  });
  it("同じ FAQ の3問を頁に表示する", () => {
    const markup = renderToStaticMarkup(HouiPage());
    expect(markup).toContain("よくある質問");
    for (const question of [
      "本命星はどうやって調べますか？",
      "五黄殺とは何ですか？",
      "暗剣殺とは何ですか？",
    ]) {
      expect(markup).toContain(question);
    }
  });
  it("/houi から /blog/houi-and-tenchusatsu へ文脈リンク", () => {
    expect(houi).toMatch(/href="\/blog\/houi-and-tenchusatsu"/);
  });
  it("/houi/today は BreadcrumbList を出す", () => {
    expect(today).toMatch(/<BreadcrumbJsonLd/);
    expect(today).toMatch(/path: "\/houi\/today"/);
  });
});

const fengshui = readFileSync("src/app/houi/fengshui/page.tsx", "utf8");
const tenchusatsu = readFileSync("src/app/houi/tenchusatsu/page.tsx", "utf8");

describe("/houi/fengshui と /houi/tenchusatsu のパンくず", () => {
  it("両方とも BreadcrumbList を出し、見た目の名も引越しの方位に揃える", () => {
    expect(fengshui).toMatch(/<BreadcrumbJsonLd/);
    expect(fengshui).toMatch(/path: "\/houi\/fengshui"/);
    expect(fengshui).toMatch(/\{HOUI_BREADCRUMB_LABEL\}/);
    expect(fengshui).toMatch(/aria-label="パンくず"/);
    expect(tenchusatsu).toMatch(/<BreadcrumbJsonLd/);
    expect(tenchusatsu).toMatch(/path: "\/houi\/tenchusatsu"/);
    expect(tenchusatsu).toMatch(/\{HOUI_BREADCRUMB_LABEL\}/);
    expect(tenchusatsu).toMatch(/aria-label="パンくず"/);
  });
});

describe("/houi から道具への相互リンク", () => {
  it("入口からプランナーと天中殺の道具へ辿れる", () => {
    expect(houi).toMatch(/href="\/houi\/planner"/);
    expect(houi).toMatch(/href="\/houi\/tenchusatsu"/);
  });
});

describe("月ページと年別ページの構造化データの型", () => {
  const month = readFileSync(
    "src/app/houi/[year]/[star]/[month]/page.tsx",
    "utf8",
  );
  const yearStar = readFileSync("src/app/houi/[year]/[star]/page.tsx", "utf8");
  it("noindex の月ページは Article を出さず、BreadcrumbList は残す", () => {
    expect(month).toMatch(/robots: \{ index: false, follow: true \}/);
    expect(month).not.toMatch(/<ArticleJsonLd/);
    expect(month).toMatch(/<BreadcrumbJsonLd/);
  });
  it("年別の早見表ページは Article ではなく WebPage を出し、BreadcrumbList は残す", () => {
    expect(yearStar).not.toMatch(/<ArticleJsonLd/);
    expect(yearStar).toMatch(/<WebPageJsonLd/);
    expect(yearStar).toMatch(/<BreadcrumbJsonLd/);
  });
});
