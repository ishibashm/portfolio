import { within } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import CalendarMonthPage from "@/app/calendar/[month]/page";
import { MONTHLY_DIRECTIONS_ID } from "@/lib/calendarMonths";
import { buildMonthlyCalendar } from "@/lib/monthlyCalendar";

vi.mock("@/components/ads/AdBanner", () => ({ AdBanner: () => null }));
vi.mock("@/components/timing/TimingFactPanels", () => ({
  TimingFactPanels: () => null,
}));

/*
  スマホでは月盤の表を display: block で縦に積む（横に動かさず読むため）。
  見た目を崩した表は、role を書いておかないと読み上げで表として扱われない。
*/
describe("本命星別・吉方位（月盤）の表", () => {
  it.each(["2026-06", "2026-12", "2027-01", "2028-04"])(
    "%s は9星の全方位を省かず、列と本命星の見出しを持つ",
    async (slug) => {
      const box = document.createElement("div");
      box.innerHTML = renderToStaticMarkup(
        await CalendarMonthPage({ params: Promise.resolve({ month: slug }) }),
      );
      const table = box
        .querySelector(`#${MONTHLY_DIRECTIONS_ID}`)!
        .closest("section")!
        .querySelector("table")!;

      expect(table.getAttribute("role")).toBe("table");
      expect(
        [...table.querySelectorAll('[role="columnheader"]')].map(
          (e) => e.textContent,
        ),
      ).toEqual(["本命星", "吉方位", "避けたい方位"]);

      const [year, month] = slug.split("-").map(Number);
      const stars = buildMonthlyCalendar(year, month).starDirections;
      const rows = [...table.querySelectorAll('tbody > [role="row"]')];
      expect(rows).toHaveLength(stars.length);
      rows.forEach((row, i) => {
        const star = stars[i];
        within(row as HTMLElement).getByRole("rowheader", {
          name: star.starName,
        });
        const cells = [...row.querySelectorAll('[role="cell"]')].map((cell) => {
          // 目で読む用の見出しは、列の見出しと二重に読ませない
          cell.querySelectorAll('[aria-hidden="true"]').forEach((e) => {
            e.remove();
          });
          return cell.textContent;
        });
        expect(cells).toEqual([
          star.good.join("・") || "なし",
          star.bad.map((b) => `${b.jp}（${b.label}）`).join("、") || "なし",
        ]);
      });
    },
  );
});
