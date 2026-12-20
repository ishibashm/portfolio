import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import Page, {
  generateMetadata,
  YEAR_STAR_DESCRIPTION_MAX,
} from "@/app/houi/[year]/[star]/page";
import {
  contentYears,
  getYearDirections,
  STAR_NAMES,
  STARS,
} from "@/lib/kigakuContent";
import { movingMonthRows } from "@/lib/houiYearStarMonths";
import { isPublishedCalendarMonth } from "@/lib/calendarMonths";
import {
  MovingQuotePrSlot,
  MOVING_QUOTE_PR_OFFERS,
} from "@/components/houi/MovingQuotePrSlot";

vi.mock("@/components/ads/AdBanner", () => ({ AdBanner: () => null }));
vi.mock("@/components/practitioners/PractitionerStrip", () => ({
  PractitionerStrip: () => null,
}));
vi.mock("@/components/motion/CompassDial", () => ({ CompassDial: () => null }));

const paramsFor = (year: number, star: number) => ({
  params: Promise.resolve({ year: String(year), star: String(star) }),
});

async function render(year: number, star: number) {
  const html = renderToStaticMarkup(await Page(paramsFor(year, star)));
  return new DOMParser().parseFromString(html, "text/html");
}

function jsonLd(doc: Document, type: string) {
  return [...doc.querySelectorAll('script[type="application/ld+json"]')]
    .map((s) => JSON.parse(s.textContent!))
    .filter((d) => d["@type"] === type);
}

describe("/houi/[year]/[star] 共通テンプレ（要点・引越しに向く月・FAQ・導線）", () => {
  it("全年×全星で、要点・引越しに向く月の表が早見表と同じ計算を使い、FAQPage は画面の Q&A と完全一致で 1 つだけ", async () => {
    for (const year of contentYears()) {
      for (const star of STARS) {
        const doc = await render(year, star);
        const name = STAR_NAMES[star];
        const { verdicts } = getYearDirections(year, star, "classical");
        const good = verdicts.filter((v) => v.kind === "good");
        const moving = movingMonthRows(year, star);

        // 要点ボックス
        const summary = doc.querySelector('[data-testid="houi-summary"]')!;
        const dds = [...summary.querySelectorAll("dd")].map(
          (dd) => dd.textContent,
        );
        expect(dds[0]).toBe(
          good.length ? good.map((v) => v.jp).join("・") : "なし",
        );
        expect(dds[2]).toBe(
          moving.length
            ? `${moving.map((r) => `${r.month}月（${r.bothText}）`).join("、")}（年盤と月盤の両方で吉）`
            : "この年は年盤と月盤がそろう月がありません",
        );
        expect(summary.querySelector(`a[href="/houi/${year}"]`)).not.toBeNull();

        // 引越しに向く月の表
        const section = doc.querySelector(
          'section[aria-labelledby="houi-moving-months-heading"]',
        )!;
        expect(section.querySelector("h2")!.textContent).toBe(
          `${name}が${year}年に引越しに向く月と方位`,
        );
        const rows = [...section.querySelectorAll("tbody > tr")];
        expect(rows.map((r) => r.querySelector("th")!.textContent)).toEqual(
          moving.map((r) => `${r.month}月`),
        );
        rows.forEach((row, i) => {
          const m = moving[i].month;
          const link = row.querySelector("a");
          if (isPublishedCalendarMonth(year, m)) {
            expect(link?.getAttribute("href")).toBe(
              `/calendar/${year}-${String(m).padStart(2, "0")}`,
            );
          } else {
            expect(link).toBeNull();
          }
        });
        expect(
          section.querySelector(`a[href="/calendar/${year}"]`),
        ).not.toBeNull();
        expect(
          section.querySelector('a[href="/houi/tenchusatsu"]'),
        ).not.toBeNull();

        // FAQPage: 画面と完全一致・重複なし
        const faqs = jsonLd(doc, "FAQPage");
        expect(faqs).toHaveLength(1);
        const visible = [
          ...doc.querySelectorAll("#faq-heading + dl > div"),
        ].map((item) => ({
          question: item.querySelector("dt")!.textContent!,
          answer: item.querySelector("dd")!.textContent!,
        }));
        expect(visible).toHaveLength(6);
        expect(
          faqs[0].mainEntity.map(
            (q: { name: string; acceptedAnswer: { text: string } }) => ({
              question: q.name,
              answer: q.acceptedAnswer.text,
            }),
          ),
        ).toEqual(visible);
        expect(new Set(visible.map((v) => v.question)).size).toBe(6);

        // 本命星 9 ページの相互リンク（自分は印だけ）
        const siblings = doc.querySelector(
          '[data-testid="houi-star-siblings"]',
        )!;
        expect(
          [...siblings.querySelectorAll("a")].map((a) =>
            a.getAttribute("href"),
          ),
        ).toEqual(
          STARS.filter((s) => s !== star).map((s) => `/houi/${year}/${s}`),
        );
        expect(
          siblings.querySelector('[aria-current="page"]')?.textContent,
        ).toBe(`${year}年 ${name}`);

        // 家賃相場・空き家率への導線と、計算ルール・更新日
        expect(
          doc.querySelector(
            'section[aria-labelledby="houi-rent-compare-heading"] a[href="/houi/pref"]',
          ),
        ).not.toBeNull();
        const rules = doc.querySelector('[data-testid="houi-calc-rules"]')!;
        expect(rules.textContent).toContain("立春");
        expect(rules.textContent).toContain("住宅・土地統計調査");
        expect(rules.querySelector("time")?.getAttribute("dateTime")).toBe(
          "2026-12-20",
        );

        // PR 枠はタグが届くまで描かない（広告リンクを入れていない）
        expect(doc.querySelector('[data-testid="moving-quote-pr-slot"]')).toBe(
          null,
        );
        expect(doc.querySelector('a[rel~="sponsored"]')).toBe(null);
      }
    }
  });

  it("2027年四緑木星・2028年七赤金星はタイトル・説明文・H1 を据え置き、ほかは新しい型", async () => {
    for (const year of contentYears()) {
      for (const star of STARS) {
        const name = STAR_NAMES[star];
        const meta = await generateMetadata(paramsFor(year, star));
        const title = (meta.title as { absolute: string }).absolute;
        const doc = await render(year, star);
        const h1 = doc.querySelector("h1")!.textContent;
        const frozen =
          (year === 2027 && star === 4) || (year === 2028 && star === 7);
        if (frozen) {
          expect(title).toBe(
            `${year}年 ${name}の吉方位・凶方位｜月盤一覧と引越し時期 | Cloud Palette`,
          );
          expect(h1).toBe(`${year}年 ${name}の吉方位・凶方位【月別】`);
          expect(meta.description).toBe(
            `${year}年の${name}の吉方位と避けたい方位（五黄殺・暗剣殺・歳破・本命殺）を、年盤と1〜12月の月盤一覧で比較できます。引越しや旅行の時期選びの早見表です（方位の吉凶は占い上の目安です）。`,
          );
        } else {
          expect(title).toBe(
            `${year}年 ${name}の吉方位・凶方位｜月別の早見表と引越しのタイミング | Cloud Palette`,
          );
          expect(h1).toBe(
            `${year}年 ${name}の吉方位・凶方位と引越しのタイミング【月別】`,
          );
          expect(meta.description!.length).toBeLessThanOrEqual(
            YEAR_STAR_DESCRIPTION_MAX,
          );
          expect(meta.description).toContain(name);
          expect(meta.description).toContain("引越しの月");
        }
        const webPage = jsonLd(doc, "WebPage")[0];
        expect(webPage.description).toBe(meta.description);
        expect(webPage.name).toBe(h1);
      }
    }
  });

  it("PR 枠の部品は、中身を渡したときだけ PR 表記と rel=sponsored で描く", () => {
    expect(MOVING_QUOTE_PR_OFFERS).toHaveLength(0);
    expect(renderToStaticMarkup(<MovingQuotePrSlot />)).toBe("");
    const html = renderToStaticMarkup(
      <MovingQuotePrSlot
        offers={[
          {
            label: "見積もりの比較",
            href: "https://example.com/x",
            area: "全国",
          },
        ]}
      />,
    );
    expect(html).toContain("PR（広告）");
    expect(html).toContain('rel="sponsored noopener"');
  });
});
