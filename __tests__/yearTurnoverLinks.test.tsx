import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { YearBoardChange } from "@/components/houi/YearBoardChange";
import { isBoardStillValid, yearBoardChange } from "@/lib/houiYearStarMonths";
import { getYearDirections, STAR_NAMES, STARS } from "@/lib/kigakuContent";
import { buildTodayBoard, buildTodayDirections } from "@/lib/todayDirections";

vi.mock("@/components/ads/AdBanner", () => ({ AdBanner: () => null }));
vi.mock("@/components/home/HomeDayRefresh", () => ({
  HomeDayRefresh: () => null,
}));
vi.mock("@/lib/todayWeather/prefForecast", () => ({
  getPrefWeather: async () => null,
}));

/** 年が明けてから立春までは、前の年の年盤も使う。両方の年へ進めること。 */
const at = (t: string) => vi.setSystemTime(new Date(`${t}+09:00`));
const parse = (html: string) =>
  new DOMParser().parseFromString(html, "text/html");

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  at("2027-01-01T12:00:00");
});
afterEach(() => vi.useRealTimers());

const goodOf = (year: number, star: number) =>
  getYearDirections(year, star, "classical")
    .verdicts.filter((v) => v.kind === "good")
    .map((v) => v.jp)
    .sort();

describe("本命星別ページ：立春で方位がどう変わるか", () => {
  it("続けて吉＋新しく吉＝後の年の吉、続けて吉＋吉ではなくなる＝前の年の吉（9星×3年）", () => {
    for (const from of [2026, 2027, 2028]) {
      for (const star of STARS) {
        const c = yearBoardChange(from, from + 1, star);
        const jp = (...groups: { jp: string }[][]) =>
          groups
            .flat()
            .map((v) => v.jp)
            .sort();
        expect(jp(c.kept, c.gained)).toEqual(goodOf(from + 1, star));
        expect(jp(c.kept, c.lost)).toEqual(goodOf(from, star));
        expect(c.january.month).toBe(1);
        if (c.first) expect(c.first.month).toBeGreaterThan(1);
      }
    }
  });

  it("2026年の頁は2027年へ、2027年の頁は2026年へ、同じ本命星でつなぐ", () => {
    for (const star of STARS) {
      for (const [year, other] of [
        [2026, 2027],
        [2027, 2026],
        [2028, 2027],
      ]) {
        const doc = parse(
          renderToStaticMarkup(<YearBoardChange year={year} star={star} />),
        );
        const links = [...doc.querySelectorAll("a")];
        expect(links.map((a) => a.getAttribute("href"))).toEqual([
          `/houi/${other}/${star}`,
        ]);
        expect(links[0].textContent).toContain(
          `${other}年の${STAR_NAMES[star]}`,
        );
      }
    }
  });

  it("公開していない年（2025年）へはリンクしない", () => {
    at("2026-12-01T12:00:00");
    const html = renderToStaticMarkup(<YearBoardChange year={2026} star={1} />);
    expect(html).toContain("2026年の立春でどう変わるか");
    expect(html).not.toContain("<a ");
  });
});

describe("年が明けてから立春まで", () => {
  it("立春の瞬間を境に、前の年の年盤の案内を出し分ける", () => {
    expect(isBoardStillValid(2026, new Date("2027-02-04T10:40:00+09:00"))).toBe(
      true,
    );
    expect(isBoardStillValid(2026, new Date("2027-02-04T10:50:00+09:00"))).toBe(
      false,
    );
    expect(isBoardStillValid(2025, new Date("2026-01-10T00:00:00+09:00"))).toBe(
      false,
    );
  });

  it("/houi は立春まで2026年の一覧へ案内し、その後は出さない", async () => {
    const { default: Page } = await import("@/app/houi/page");
    const note = () =>
      parse(renderToStaticMarkup(<Page />)).querySelector(
        '[data-testid="houi-last-year-board"]',
      );
    expect(note()?.querySelector("a")?.getAttribute("href")).toBe("/houi/2026");
    at("2027-02-05T12:00:00");
    expect(note()).toBeNull();
  });
});

describe("/houi/today：入力なしで今日の答えが先に出る", () => {
  it("見出し→本命星別の今日の吉→今の刻→時間別の表→羅針盤の順で、値は日盤の計算と同じ", async () => {
    const { default: Page } = await import("@/app/houi/today/page");
    const html = renderToStaticMarkup(await Page({}));
    const doc = parse(html);
    const order = [
      "<h1",
      'id="today-answer-heading"',
      'id="current-directions-heading"',
      'id="hours-overview-heading"',
      'id="today-compass-heading"',
    ].map((mark) => html.indexOf(mark));
    expect(order.every((i) => i >= 0)).toBe(true);
    expect(order).toEqual([...order].sort((a, b) => a - b));

    const answer = doc.querySelector('[data-testid="today-answer"]')!;
    const { stars } = buildTodayDirections();
    expect(
      [...answer.querySelectorAll("dt")].map((el) => el.textContent),
    ).toEqual(stars.map((s) => s.name));
    expect(
      [...answer.querySelectorAll("dd")].map((el) => el.textContent),
    ).toEqual(stars.map((s) => s.today.lucky.join("・") || "なし"));
    for (const item of buildTodayBoard().common) {
      expect(answer.textContent).toContain(`${item.label}（${item.reason}）`);
    }
    expect(html).not.toContain("未判定");

    const hrefs = [...doc.querySelectorAll("a")].map((a) =>
      a.getAttribute("href"),
    );
    for (const star of STARS) expect(hrefs).toContain(`/houi/2027/${star}`);
    expect(hrefs).toContain("/houi/2026");
    expect(hrefs).toContain("/houi/2027");
  });
});
