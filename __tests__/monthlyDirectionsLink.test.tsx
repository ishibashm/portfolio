import { act } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { hydrateRoot } from "react-dom/client";
import { renderToStaticMarkup, renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import CalendarMonthPage, {
  generateMetadata,
} from "@/app/calendar/[month]/page";
import AreaPage from "@/app/houi/area/[code]/page";
import { MonthlyDirectionsLink } from "@/components/houi/MonthlyDirectionsLink";
import { MONTHLY_DIRECTIONS_ID } from "@/lib/calendarMonths";
import { buildMonthlyCalendar } from "@/lib/monthlyCalendar";

vi.mock("@/components/ads/AdBanner", () => ({ AdBanner: () => null }));
vi.mock("@/components/timing/TimingFactPanels", () => ({
  TimingFactPanels: () => null,
}));

/** 実装の日付計算を借りず、日本時間の時刻をそのまま書く。 */
const at = (jst: string) => vi.setSystemTime(new Date(`${jst}+09:00`));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const parse = (html: string) =>
  new DOMParser().parseFromString(html, "text/html");
const linkOf = (html: string) =>
  parse(html).querySelector(`a[href*="#${MONTHLY_DIRECTIONS_ID}"]`)!;

async function calendarPage(slug: string) {
  return parse(
    renderToStaticMarkup(
      await CalendarMonthPage({ params: Promise.resolve({ month: slug }) }),
    ),
  );
}

describe("今月の本命星別・吉方位へのリンク", () => {
  it.each([
    ["2026-12-06T23:59:59", "2026-11"],
    ["2026-12-07T00:00:00", "2026-12"],
    ["2026-12-27T12:00:00", "2026-12"],
    ["2026-12-31T23:59:59", "2026-12"],
    ["2027-01-01T00:00:00", "2026-12"],
    ["2027-01-05T23:59:59", "2026-12"],
    ["2027-01-06T00:00:00", "2027-01"],
  ])("%s は %s の表へ送り、着地先の id と適用期間が合う", async (now, slug) => {
    at(now);
    const link = linkOf(renderToStaticMarkup(<MonthlyDirectionsLink />));
    const [path, hash] = link.getAttribute("href")!.split("#");
    expect(path).toBe(`/calendar/${slug}`);

    const heading = (await calendarPage(slug)).getElementById(hash)!;
    const [y, m] = slug.split("-").map(Number);
    expect(heading.textContent).toBe(`${y}年${m}月の本命星別・吉方位（月盤）`);
    expect(heading.className).toContain("scroll-mt-6");
    expect(
      heading.closest("section")!.querySelectorAll("tbody tr"),
    ).toHaveLength(9);
    const cal = buildMonthlyCalendar(y, m);
    expect(now.slice(0, 10) >= cal.termStart).toBe(true);
    expect(now.slice(0, 10) <= cal.termEnd).toBe(true);
  });

  it("文言に適用期間を出す", () => {
    at("2027-01-03T12:00:00");
    expect(
      linkOf(renderToStaticMarkup(<MonthlyDirectionsLink />)).textContent,
    ).toBe("今月の本命星別・吉方位（12月7日〜1月5日）");
  });

  it("12月に作った HTML でも、節入り後に開けば水和の不一致なしで1月へ替わる", async () => {
    at("2026-12-27T12:00:00");
    const element = <MonthlyDirectionsLink />;
    const container = document.createElement("div");
    // サーバー部品の結果（props を焼き付けた要素）をそのまま水和に使う
    const rendered = MonthlyDirectionsLink(element.props);
    container.innerHTML = renderToString(rendered);
    expect(container.querySelector("a")!.getAttribute("href")).toContain(
      "/calendar/2026-12#",
    );

    at("2027-01-06T00:00:00");
    const onRecoverableError = vi.fn();
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});
    await act(async () => {
      hydrateRoot(container, rendered, { onRecoverableError });
    });
    expect(container.querySelector("a")!.getAttribute("href")).toContain(
      "/calendar/2027-01#",
    );
    expect(container.textContent).toContain("（1月6日〜2月3日）");
    expect(onRecoverableError).not.toHaveBeenCalled();
    expect(consoleError).not.toHaveBeenCalled();
  });

  it("エリアページの HTML にリンクがある", async () => {
    at("2026-12-27T12:00:00");
    const html = renderToStaticMarkup(
      await AreaPage({ params: Promise.resolve({ code: "26104" }) }),
    );
    expect(linkOf(html).getAttribute("href")).toBe(
      `/calendar/2026-12#${MONTHLY_DIRECTIONS_ID}`,
    );
  });

  it.each([
    "src/components/home/HomeMain.tsx",
    "src/app/houi/today/page.tsx",
    "src/app/houi/page.tsx",
    "src/app/houi/[year]/page.tsx",
  ])("%s に 1 つだけ置く", (file) => {
    expect(
      readFileSync(file, "utf8").match(/<MonthlyDirectionsLink /g),
    ).toHaveLength(1);
  });
});

describe("/calendar/YYYY-MM の過ぎた月の注記", () => {
  it("1/1〜節入り前は月盤が有効と伝え、索引の扱い（noindex）は変えない", async () => {
    at("2027-01-05T12:00:00");
    const text = (await calendarPage("2026-12")).body.textContent!;
    expect(text).toContain("本命星別・吉方位の表は1月5日まで有効です");
    expect(text).not.toContain("すでに過ぎた月です");
    const meta = await generateMetadata({
      params: Promise.resolve({ month: "2026-12" }),
    });
    expect(meta.robots).toEqual({ index: false, follow: true });
  });

  it("節入り後は従来の「過ぎた月」、今月には注記を出さない", async () => {
    at("2027-01-06T00:00:00");
    const past = (await calendarPage("2026-12")).body.textContent!;
    expect(past).toContain("2026年12月はすでに過ぎた月です");
    expect(past).not.toContain("まで有効です");
    const current = (await calendarPage("2027-01")).body.textContent!;
    expect(current).not.toContain("過ぎた月です");
    expect(current).not.toContain("まで有効です");
  });

  it("title は引越しに向く日を先頭に保ち、吉方位も伝える", async () => {
    at("2026-12-27T12:00:00");
    const meta = await generateMetadata({
      params: Promise.resolve({ month: "2026-12" }),
    });
    expect(meta.title).toBe("2026年12月の引越しに向く日と吉方位（本命星別）");
    expect(meta.description).toContain("本命星別の吉方位（月盤）の表");
  });
});
