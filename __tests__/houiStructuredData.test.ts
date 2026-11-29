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
