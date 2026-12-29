import { act } from "@testing-library/react";
import type { ReactElement } from "react";
import { hydrateRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup, renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { generateMetadata as calendarMetadata } from "@/app/calendar/layout";
import CalendarPage, {
  revalidate as calendarRevalidate,
} from "@/app/calendar/page";
import * as areaRoute from "@/app/houi/area/[code]/page";
import YearPage from "@/app/houi/[year]/page";
import StarPage from "@/app/houi/[year]/[star]/page";
import MonthPage from "@/app/houi/[year]/[star]/[month]/page";
import { AuspiciousDayFinder } from "@/components/relocation/AuspiciousDayFinder";
import { CosmicCalendar } from "@/components/widgets/CosmicCalendar";
import { AreaYearDirections } from "@/components/houi/AreaYearDirections";
import { JapanYear } from "@/components/JapanToday";
import { SiteFooter } from "@/components/SiteFooter";
import {
  DIRECTION_LABELS,
  getYearDirections,
  STARS,
  STAR_NAMES,
} from "@/lib/kigakuContent";

/**
 * 静的な頁は次のデプロイまで描き直さない。年末に作った HTML を年が明けてから
 * 開いても、作り直しなしで新しい年と中身になることを固定する。
 */
vi.mock("@/components/ads/AdBanner", () => ({ AdBanner: () => null }));

const at = (jst: string) => vi.setSystemTime(new Date(`${jst}+09:00`));
const LAST = "2026-12-31T23:59:00";
const NEW = "2027-01-01T00:00:00";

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

/** 頁を描いた結果から部品の要素を取り出す（焼き付いた props のまま使う）。 */
function findElement(node: unknown, type: unknown): ReactElement | null {
  if (Array.isArray(node)) {
    for (const n of node) {
      const hit = findElement(n, type);
      if (hit) return hit;
    }
    return null;
  }
  if (!node || typeof node !== "object" || !("props" in node)) return null;
  const el = node as ReactElement<{ children?: unknown }>;
  return el.type === type ? el : findElement(el.props.children, type);
}

async function areaSection() {
  const page = await areaRoute.default({
    params: Promise.resolve({ code: "26104" }),
  });
  return findElement(page, AreaYearDirections)!;
}

/** builtAt に描いた HTML を openedAt に開く。水和のエラーも集める。 */
async function open(el: ReactElement, openedAt: string) {
  const box = document.createElement("div");
  document.body.append(box);
  box.innerHTML = renderToString(el);
  const html = box.innerHTML.replaceAll("<!-- -->", "");
  at(openedAt);
  const onRecoverableError = vi.fn();
  const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
  await act(async () => {
    root = hydrateRoot(box, el, { onRecoverableError });
  });
  expect(onRecoverableError).not.toHaveBeenCalled();
  expect(consoleError).not.toHaveBeenCalled();
  return { box, html };
}

/** 見出し・列名・リンク・吉方位が、すべてその年のものか。 */
function expectYear(box: Element, year: number) {
  expect(box.querySelector("h2")!.textContent).toBe(
    `${year}年、自分にとっての吉方位はどれか`,
  );
  expect(box.querySelectorAll("th")[1].textContent).toBe(`${year}年の吉方位`);
  const rows = [...box.querySelectorAll("tbody tr")].map((tr) => [
    tr.querySelector("a")!.getAttribute("href"),
    ...[...tr.querySelectorAll("td")].map((td) => td.textContent),
  ]);
  expect(rows).toEqual(
    STARS.map((star) => [
      `/houi/${year}/${star}`,
      STAR_NAMES[star],
      getYearDirections(year, star)
        .verdicts.filter((v) => v.kind === "good")
        .map((v) => DIRECTION_LABELS[v.direction])
        .join("・") || "この年は吉方位なし",
    ]),
  );
  expect(box.textContent).not.toContain(`${year - 1}年`);
  expect(box.textContent).not.toContain(`${year + 1}年`);
}

describe("/houi/area/[code] の年替わり", () => {
  it("12/31 23:59 に開けば 2026 年のまま", async () => {
    at("2026-12-29T12:00:00");
    const { box } = await open(await areaSection(), LAST);
    expectYear(box, 2026);
  });

  it("12 月に作った HTML を 1/1 0:00 に開くと、水和の不一致なしで 2027 年になる", async () => {
    at("2026-12-29T12:00:00");
    const { box, html } = await open(await areaSection(), NEW);
    expect(html).toContain("2026年、自分にとっての吉方位");
    expectYear(box, 2027);
  });

  it("開いたまま 0 時をまたいでも替わる（1 秒前はまだ 2026 年）", async () => {
    at("2026-12-01T12:00:00");
    const { box } = await open(await areaSection(), "2026-12-01T12:00:00");
    const toLastSecond =
      Date.parse("2026-12-31T23:59:59+09:00") -
      Date.parse("2026-12-01T12:00:00+09:00");
    await act(async () => vi.advanceTimersByTime(toLastSecond));
    expectYear(box, 2026);
    await act(async () => vi.advanceTimersByTime(1000));
    expectYear(box, 2027);
  });

  it("年が明けてから作った頁は、端末の時計が遅れていても 2027 年", async () => {
    at(NEW);
    const { box, html } = await open(await areaSection(), LAST);
    expect(html).toContain("2027年、自分にとっての吉方位");
    expectYear(box, 2027);
  });

  it("暦年の表が替わっても、今月の月盤は節入りまで 12 月のまま", async () => {
    at(NEW);
    const page = await areaRoute.default({
      params: Promise.resolve({ code: "26104" }),
    });
    const html = renderToStaticMarkup(page);
    expect(html).toContain("2027年、自分にとっての吉方位");
    expect(html).toContain("/calendar/2026-12#");
  });

  it("頁の定期的な作り直しは足さない（1,161 頁ぶんの負荷になる）", () => {
    expect(areaRoute).not.toHaveProperty("revalidate");
  });
});

describe("同じ原因で古い年が残っていた所", () => {
  it("全頁共通のフッターの © も開いた時刻の年になる", async () => {
    at(LAST);
    const footer = SiteFooter();
    const year = findElement(footer, JapanYear)!;
    const { box, html } = await open(year, NEW);
    expect(html).toBe("2026");
    expect(box.textContent).toBe("2027");
    at(LAST);
    expect(renderToStaticMarkup(footer)).toContain(
      "© 2026 Cloud Palette. 引越し",
    );
  });

  it("/calendar の一覧と説明文は、描き直せば新しい年・月になる", () => {
    expect(calendarRevalidate).toBe(3600);
    const snapshot = () => ({
      html: renderToStaticMarkup(<CalendarPage />),
      description: calendarMetadata().description,
    });
    at(LAST);
    const before = snapshot();
    expect(before.html).toContain("2026年の年間一覧");
    expect(before.html).toContain("2026年12月</a>");
    expect(before.description).toContain("2026年・2027年・2028年の");
    at(NEW);
    const after = snapshot();
    expect(after.html).not.toContain("2026年の年間一覧");
    expect(after.html).toContain("2029年の年間一覧");
    expect(after.html).not.toContain("2026年12月</a>");
    expect(after.html).toContain("2028年6月</a>");
    expect(after.description).toContain("2027年・2028年・2029年の");
  });
});

describe("/calendar の水和（React #418）", () => {
  // 部品の初期値が「開いた日」だと、作った日と違うだけで水和に失敗していた。
  it.each([
    ["同じ日", "2026-12-29T12:00:00", "2026-12-29T13:00:00"],
    ["翌日", "2026-12-28T23:59:00", "2026-12-29T00:00:00"],
    ["年をまたぐ", LAST, NEW],
  ])("%s に開いても食い違わず、開いた日が入る", async (_, built, opened) => {
    localStorage.clear();
    vi.stubGlobal("matchMedia", () => ({
      matches: true,
      addEventListener() {},
      removeEventListener() {},
    }));
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("{}", { status: 200 })),
    );
    at(built);
    const page = CalendarPage();
    const finder = findElement(page, AuspiciousDayFinder)!;
    const cosmic = findElement(page, CosmicCalendar)!;
    const { box, html } = await open(
      <>
        {finder}
        {cosmic}
      </>,
      opened,
    );
    expect(html).toContain(`>${built.slice(0, 10)}</p>`);
    expect(box.innerHTML).toContain(`>${opened.slice(0, 10)}</p>`);
    expect(box.textContent).toContain(opened.slice(0, 7).replace("-", "."));
    const chip = [...box.querySelectorAll("button")].find(
      (b) => b.textContent === "今日",
    )!;
    expect(chip.getAttribute("aria-pressed")).toBe("true");
    vi.unstubAllGlobals();
  });
});

describe("年が明けた直後の年盤・月盤の頁", () => {
  it.each([2027, 2028, 2029])("%s 年の年盤と本命星別が描ける", async (y) => {
    at(NEW);
    const year = String(y);
    const list = renderToStaticMarkup(
      await YearPage({ params: Promise.resolve({ year }) }),
    );
    expect(list).toContain(`${y}年の吉方位・凶方位`);
    // 立春より前は前年の盤、という注意は暦年が替わっても残る
    expect(list).toContain("1月から立春までは前年の年盤を使います");
    const star = renderToStaticMarkup(
      await StarPage({ params: Promise.resolve({ year, star: "1" }) }),
    );
    expect(star).toContain(`${y}年`);
    for (const d of getYearDirections(y, 1).verdicts.filter(
      (v) => v.kind === "good",
    ))
      expect(star).toContain(d.jp);
  });

  it.each([
    [2027, 1],
    [2027, 12],
    [2028, 1],
    [2028, 12],
  ])("%s 年 %s 月の月盤が描ける", async (y, m) => {
    at(NEW);
    const html = renderToStaticMarkup(
      await MonthPage({
        params: Promise.resolve({
          year: String(y),
          star: "1",
          month: String(m),
        }),
      }),
    );
    expect(html).toContain(`${y}年${m}月`);
  });
});
