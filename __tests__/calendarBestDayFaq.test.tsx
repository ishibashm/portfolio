import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import Page from "@/app/calendar/[month]/page";
import { buildMonthlyCalendar } from "@/lib/monthlyCalendar";
import { pickBestMovingDay } from "@/lib/calendarBestDay";
import { publishedCalendarMonths } from "@/lib/calendarMonths";

vi.mock("@/components/ads/AdBanner", () => ({ AdBanner: () => null }));
vi.mock("@/components/timing/TimingFactPanels", () => ({
  TimingFactPanels: () => null,
}));

async function render(slug: string) {
  const html = renderToStaticMarkup(
    await Page({ params: Promise.resolve({ month: slug }) }),
  );
  return new DOMParser().parseFromString(html, "text/html");
}

function jsonLd(doc: Document, type: string) {
  return [...doc.querySelectorAll('script[type="application/ld+json"]')]
    .map((s) => JSON.parse(s.textContent!))
    .filter((d) => d["@type"] === type);
}

describe("いちばん良い日（1日厳選）の選び方", () => {
  it("2027年3月は 7日（日・大安と一粒万倍日）、2月は 6日（土・大安）", () => {
    const mar = pickBestMovingDay(buildMonthlyCalendar(2027, 3))!;
    expect(mar.day.day).toBe(7);
    expect(mar.marks).toEqual(["大安", "一粒万倍日"]);
    expect(mar.inTerm).toBe(true);
    expect(mar.isWeekend).toBe(true);

    const feb = pickBestMovingDay(buildMonthlyCalendar(2027, 2))!;
    expect(feb.day.day).toBe(6);
    expect(feb.marks).toEqual(["大安"]);
  });

  it("選ぶのは必ず向く日（recommended）の中の 1 日で、向く日の判定は変えない", () => {
    for (const { year, month } of publishedCalendarMonths()) {
      const cal = buildMonthlyCalendar(year, month);
      const best = pickBestMovingDay(cal);
      if (cal.recommended.length === 0) {
        expect(best).toBeNull();
        continue;
      }
      expect(cal.recommended.map((d) => d.date)).toContain(best!.day.date);
      // 重なりの点が best より大きい向く日は無い
      const score = (d: (typeof cal.recommended)[number]) =>
        (d.luckyLabels.includes("天赦日") ? 2 : 0) +
        (d.luckyLabels.includes("一粒万倍日") ? 1 : 0) +
        (d.rokuyo === "大安" ? 1 : 0);
      for (const d of cal.recommended) {
        expect(score(d)).toBeLessThanOrEqual(score(best!.day));
      }
    }
  });

  it("天赦日の重なりを最優先する（天赦日 2 点を 1 点にすると選ぶ日が変わる月がある）", () => {
    let tenshaChosen = 0;
    for (const { year, month } of publishedCalendarMonths()) {
      const best = pickBestMovingDay(buildMonthlyCalendar(year, month));
      if (best?.marks.includes("天赦日")) tenshaChosen++;
    }
    expect(tenshaChosen).toBeGreaterThan(0);
  });
});

describe("/calendar/YYYY-MM の FAQ・FAQPage・WebPage", () => {
  for (const slug of ["2027-02", "2027-03"]) {
    it(`${slug} は冒頭にいちばん良い日を置き、FAQPage は画面の Q&A と完全一致で 1 つだけ`, async () => {
      const doc = await render(slug);
      const [y, m] = slug.split("-").map(Number);
      const best = pickBestMovingDay(buildMonthlyCalendar(y, m))!;

      const box = doc.querySelector('[data-testid="calendar-best-day"]')!;
      expect(box.querySelector("h2")!.textContent).toBe(
        `${m}月でいちばん良い日（1日厳選）`,
      );
      expect(box.textContent).toContain(`${m}月${best.day.day}日`);
      // H1 のすぐ後ろ（過ぎた月の注記を除く）に置く
      expect(
        doc.querySelector("h1")!.compareDocumentPosition(box) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();

      const faqs = jsonLd(doc, "FAQPage");
      expect(faqs).toHaveLength(1);
      const visible = [...doc.querySelectorAll("#faq-heading + dl > div")].map(
        (item) => ({
          question: item.querySelector("dt")!.textContent!,
          answer: item.querySelector("dd")!.textContent!,
        }),
      );
      expect(visible).toHaveLength(5);
      expect(
        faqs[0].mainEntity.map(
          (q: { name: string; acceptedAnswer: { text: string } }) => ({
            question: q.name,
            answer: q.acceptedAnswer.text,
          }),
        ),
      ).toEqual(visible);
      expect(visible[0].question).toBe(
        `${y}年${m}月で引越しにいちばん良い日は？`,
      );
      expect(visible[0].answer.startsWith(`${m}月${best.day.day}日`)).toBe(
        true,
      );

      const webPages = jsonLd(doc, "WebPage");
      expect(webPages).toHaveLength(1);
      expect(webPages[0].url).toContain(`/calendar/${slug}`);
      expect(webPages[0].name).toBe(doc.querySelector("h1")!.textContent);

      // 年まとめと天中殺の早見への内部リンク
      const hrefs = [...doc.querySelectorAll("a")].map((a) =>
        a.getAttribute("href"),
      );
      expect(hrefs).toContain(`/houi/${y}`);
      expect(hrefs).toContain("/houi/tenchusatsu");
    });
  }
});
