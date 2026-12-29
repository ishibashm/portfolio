import { act } from "@testing-library/react";
import type { ReactElement } from "react";
import { hydrateRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup, renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as calendarRoute from "@/app/calendar/[month]/page";
import YearPage, * as yearRoute from "@/app/houi/[year]/page";
import StarPage, * as starRoute from "@/app/houi/[year]/[star]/page";
import MonthPage, * as monthRoute from "@/app/houi/[year]/[star]/[month]/page";
import { PastYearNotice } from "@/components/houi/PastYearNotice";
import {
  canonicalHouiRedirect,
  houiPublishedMonthYears,
  houiPublishedYears,
} from "@/lib/houiCanonicalPath";
import { risshunLabel } from "@/lib/houiYearStarMonths";
import { solarTermsForYear } from "@/lib/kanshi";
import { contentYears } from "@/lib/kigakuContent";

/**
 * 年が明けても、公開済みの年（2026 年〜）の頁を 404 にしない。
 * 立春までは盤が有効、その後は記録、という案内を開いた時刻で出し分ける。
 */
vi.mock("@/components/ads/AdBanner", () => ({ AdBanner: () => null }));

const NOT_FOUND = "NEXT_HTTP_ERROR_FALLBACK;404";
const RISSHUN = Date.parse(
  solarTermsForYear(2027).find((t) => t.name === "立春")!.atJst,
);
const at = (t: string | number) =>
  vi.setSystemTime(typeof t === "number" ? t : new Date(`${t}+09:00`));

const render = {
  year: async (year: number | string) =>
    renderToStaticMarkup(
      await YearPage({ params: Promise.resolve({ year: String(year) }) }),
    ),
  star: async (year: number | string) =>
    renderToStaticMarkup(
      await StarPage({
        params: Promise.resolve({ year: String(year), star: "3" }),
      }),
    ),
  month: async (year: number | string) =>
    renderToStaticMarkup(
      await MonthPage({
        params: Promise.resolve({ year: String(year), star: "3", month: "12" }),
      }),
    ),
  calendar: async (year: number | string) =>
    renderToStaticMarkup(
      await calendarRoute.default({
        params: Promise.resolve({ month: String(year) }),
      }),
    ),
};
type Kind = keyof typeof render;
const KINDS = Object.keys(render) as Kind[];

let root: Root | undefined;
beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  document.body.innerHTML = "";
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("200 で開ける年", () => {
  it.each([
    ["2026-12-31T23:59:59", 2028],
    ["2027-01-01T00:00:00", 2029],
    ["2027-02-05T00:00:00", 2029],
    ["2028-01-01T00:00:00", 2030],
  ])("%s でも 2026 年から始まり、%s 年で終わる", (jst, last) => {
    const now = new Date(`${jst}+09:00`);
    const years = houiPublishedYears(now);
    expect([years[0], years.at(-1)]).toEqual([2026, last]);
    expect(years).toHaveLength(last - 2026 + 1);
    expect(houiPublishedMonthYears(now)).toEqual(years.slice(0, -1));
  });

  it.each([
    "2026-12-31T23:59:59",
    "2027-01-01T00:00:00",
    "2027-02-05T00:00:00",
  ])("%s に 2026 年と翌年の頁が開け、2025 年は 404", async (jst) => {
    at(jst);
    for (const kind of KINDS) {
      expect(await render[kind](2026)).toContain("2026年");
      expect(await render[kind](2027)).toContain("2027年");
      await expect(render[kind](2025)).rejects.toThrow(NOT_FOUND);
      await expect(render[kind](contentYears()[2] + 1)).rejects.toThrow(
        NOT_FOUND,
      );
    }
    // 月盤は翌年まで。翌々年は年が明けるまで 404 のまま。
    await expect(render.month(contentYears()[2])).rejects.toThrow(NOT_FOUND);
  });

  it("過ぎた年はビルドで作らない（年が増えても頁数は同じ）", () => {
    const params = () => [
      ...yearRoute.generateStaticParams(),
      ...starRoute.generateStaticParams(),
      ...monthRoute.generateStaticParams(),
    ];
    at("2026-12-31T12:00:00");
    const before = params();
    at("2027-01-01T12:00:00");
    const after = params();
    expect(after).toHaveLength(before.length);
    expect(after.some((p) => p.year === "2026")).toBe(false);
    expect(calendarRoute.generateStaticParams()).not.toContainEqual({
      month: "2026",
    });
  });

  it("緩いパスの 301 も過ぎた年で続く", () => {
    const now = new Date("2027-03-01T00:00:00+09:00");
    expect(canonicalHouiRedirect("/houi/2026/03", now)).toBe("/houi/2026/3");
    expect(canonicalHouiRedirect("/houi/2026/3/01", now)).toBe(
      "/houi/2026/3/1",
    );
    expect(canonicalHouiRedirect("/houi/2025/03", now)).toBeNull();
  });
});

describe("検索向けの扱い", () => {
  it("年が明けても、題名・説明・canonical・索引の指定は変わらない", async () => {
    const metas = () =>
      Promise.all([
        yearRoute.generateMetadata({
          params: Promise.resolve({ year: "2026" }),
        }),
        starRoute.generateMetadata({
          params: Promise.resolve({ year: "2026", star: "3" }),
        }),
        monthRoute.generateMetadata({
          params: Promise.resolve({ year: "2026", star: "3", month: "12" }),
        }),
        calendarRoute.generateMetadata({
          params: Promise.resolve({ month: "2026" }),
        }),
      ]);
    at("2026-12-31T12:00:00");
    const before = await metas();
    at("2027-03-01T12:00:00");
    expect(await metas()).toEqual(before);
    expect(before.map((m) => m.alternates?.canonical)).toEqual([
      "/houi/2026",
      "/houi/2026/3",
      "/houi/2026/3/12",
      "/calendar/2026",
    ]);
    expect(before.map((m) => m.robots)).toEqual([
      undefined,
      undefined,
      { index: false, follow: true },
      undefined,
    ]);
  });

  it("2027 年の頁は案内を出さず、2026 年への行き先を年明け後も残す", async () => {
    for (const jst of ["2026-12-31T12:00:00", "2027-03-01T12:00:00"]) {
      at(jst);
      expect(await render.year(2027)).toContain('href="/houi/2026"');
      expect(await render.star(2027)).toContain('href="/houi/2026/3"');
      expect(await render.calendar(2027)).toContain('href="/calendar/2026"');
      for (const kind of KINDS)
        expect(await render[kind](2027)).not.toContain("past-year-notice");
    }
  });
});

describe("立春までの案内", () => {
  const label = risshunLabel(2027);
  const UNTIL = `2026年の年盤は、立春の${label}（日本時間・計算値）まで有効です。`;
  const RECORD = "このページは2026年の記録として残しています。";
  const next: Record<Kind, string> = {
    year: "/houi/2027",
    star: "/houi/2027/3",
    month: "/houi/2027/3/12",
    calendar: "/calendar/2027",
  };
  const noticeOf = (html: string) =>
    new DOMParser()
      .parseFromString(html, "text/html")
      .querySelector('[data-testid="past-year-notice"]');

  it.each(KINDS)("%s の頁: 年明けから立春まで、その後", async (kind) => {
    at("2026-12-31T23:59:59");
    expect(noticeOf(await render[kind](2026))).toBeNull();
    for (const [t, text] of [
      [Date.parse("2027-01-01T00:00:00+09:00"), UNTIL],
      [RISSHUN - 1000, UNTIL],
      [RISSHUN, RECORD],
    ] as const) {
      at(t);
      const notice = noticeOf(await render[kind](2026))!;
      expect(notice.textContent).toContain(text);
      expect(notice.querySelector("a")!.getAttribute("href")).toBe(next[kind]);
    }
  });

  /** builtAt に描いた HTML を openedAt に開く。水和の食い違いは許さない。 */
  async function open(builtAt: string | number, openedAt: string | number) {
    at(builtAt);
    const el = PastYearNotice({ year: 2026 }) as ReactElement;
    const box = document.createElement("div");
    document.body.append(box);
    box.innerHTML = renderToString(el);
    at(openedAt);
    const onRecoverableError = vi.fn();
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});
    await act(async () => {
      root = hydrateRoot(box, el, { onRecoverableError });
    });
    expect(onRecoverableError).not.toHaveBeenCalled();
    expect(consoleError).not.toHaveBeenCalled();
    return box;
  }

  it.each([
    ["2026-12-29T12:00:00", "2026-12-31T23:59:59", ""],
    ["2026-12-29T12:00:00", "2027-01-01T00:00:00", UNTIL],
    ["2026-12-29T12:00:00", RISSHUN, RECORD],
    ["2027-01-10T12:00:00", RISSHUN - 1000, UNTIL],
    ["2027-01-10T12:00:00", RISSHUN, RECORD],
    // 端末の時計が遅れていても、描いた時刻より前の文に戻さない
    ["2027-01-10T12:00:00", "2026-12-31T00:00:00", UNTIL],
  ])("%s に作った頁を %s に開く", async (built, opened, text) => {
    const box = await open(built, opened);
    if (text) expect(box.textContent).toContain(text);
    else expect(box.textContent).toBe("");
  });

  it("開いたまま元日と立春をまたいでも替わる", async () => {
    const box = await open("2026-12-29T12:00:00", "2026-12-31T23:59:59");
    await act(async () => vi.advanceTimersByTime(1000));
    expect(box.textContent).toContain(UNTIL);
    await act(async () => vi.advanceTimersByTime(RISSHUN - Date.now() - 1000));
    expect(box.textContent).toContain(UNTIL);
    await act(async () => vi.advanceTimersByTime(1000));
    expect(box.textContent).toContain(RECORD);
  });

  it("何年たっても、行き先は開いた年の頁", async () => {
    const box = await open("2027-03-01T12:00:00", "2029-06-01T12:00:00");
    expect(box.querySelector("a")!.getAttribute("href")).toBe("/houi/2029");
  });
});
