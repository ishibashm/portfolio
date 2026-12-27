import { createHash } from "node:crypto";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import CalendarMonthPage from "@/app/calendar/[month]/page";
import HouiYearPage from "@/app/houi/[year]/page";
import { MONTHLY_DIRECTIONS_ID } from "@/lib/calendarMonths";
import { contentYears, DIRECTION_LABELS, STARS } from "@/lib/kigakuContent";
import { createMcpServer } from "@/lib/mcpServer";
import type {
  monthStarDirections,
  yearStarDirections,
} from "@/lib/starDirectionLists";

vi.mock("@/components/ads/AdBanner", () => ({ AdBanner: () => null }));
vi.mock("@/components/timing/TimingFactPanels", () => ({
  TimingFactPanels: () => null,
}));

type MonthList = ReturnType<typeof monthStarDirections>;
type YearList = ReturnType<typeof yearStarDirections>;

const server = createMcpServer();
const client = new Client({ name: "star-lists", version: "0" });
beforeAll(async () => {
  const [a, b] = InMemoryTransport.createLinkedPair();
  await server.connect(a);
  await client.connect(b);
});
afterAll(async () => {
  await client.close();
  await server.close();
});

async function call<T>(name: string, args: Record<string, unknown>) {
  const result = await client.callTool({ name, arguments: args });
  expect(result.isError).not.toBe(true);
  const [content] = result.content as { text: string }[];
  expect(JSON.parse(content.text)).toEqual(result.structuredContent);
  return result.structuredContent as T;
}
const month = (year: number, m: number) =>
  call<MonthList>("get_month_directions", { year, month: m });
const year = (y: number, star?: number) =>
  call<YearList>("get_year_directions", { year: y, star });

/** 8 方位が吉・凶・平のどれか 1 つに必ず入っている */
function expectAllDirections(stars: MonthList["stars"]) {
  expect(stars.map((s) => s.star)).toEqual(STARS);
  for (const s of stars) {
    expect(
      [
        ...s.lucky,
        ...s.unlucky.map((u) => u.replace(/（.+）$/, "")),
        ...s.neutral,
      ].sort(),
    ).toEqual(Object.values(DIRECTION_LABELS).sort());
  }
}

describe("get_month_directions の9星一覧", () => {
  it.each(["2026-12", "2027-01", "2027-02", "2028-02"])(
    "%s は /calendar の月盤の表と一致する",
    async (slug) => {
      const [y, m] = slug.split("-").map(Number);
      const list = await month(y, m);
      expectAllDirections(list.stars);
      const box = document.createElement("div");
      box.innerHTML = renderToStaticMarkup(
        await CalendarMonthPage({ params: Promise.resolve({ month: slug }) }),
      );
      const rows = [
        ...box
          .querySelector(`#${MONTHLY_DIRECTIONS_ID}`)!
          .closest("section")!
          .querySelectorAll('tbody > [role="row"]'),
      ].map((row) => {
        row.querySelectorAll('[aria-hidden="true"]').forEach((e) => {
          e.remove();
        });
        return [...row.children].map((cell) => cell.textContent);
      });
      expect(rows).toEqual(
        list.stars.map((s) => [
          s.name,
          s.lucky.join("・") || "なし",
          s.unlucky.join("、") || "なし",
        ]),
      );
    },
  );

  it("期間は日本時間の日付で、年またぎでも切れ目なく続く", async () => {
    const december = await month(2026, 12);
    const january = await month(2027, 1);
    const february = await month(2027, 2);
    expect([december.start, december.end]).toEqual([
      "2026-12-07",
      "2027-01-05",
    ]);
    expect([january.start, january.end]).toEqual(["2027-01-06", "2027-02-03"]);
    expect(february.start).toBe("2027-02-04");
    // 1 月の月盤と組む年盤は前年
    expect(january.note).toContain("get_year_directions の 2026年");
    expect(february.note).toContain("get_year_directions の 2027年");
  });

  it("star を指定したときの応答は、一覧を足す前と1文字も変わらない", async () => {
    let all = "";
    for (const y of [2026, 2027])
      for (let m = 1; m <= 12; m++)
        for (const star of STARS) {
          const result = await client.callTool({
            name: "get_month_directions",
            arguments: { year: y, month: m, star },
          });
          all += (result.content as { text: string }[])[0].text;
        }
    // 変更前（ffb4a758）の getMonthDirections の JSON から控えた値
    expect(createHash("sha256").update(all).digest("hex")).toBe(
      "9301903ee707e1585c335791d279a975dff0d53892f99e960d58844f4254a4e8",
    );
  });
});

describe("get_year_directions", () => {
  it.each(contentYears())(
    "%s年は /houi/{年} の早見表・本命星別の一覧と一致する",
    async (y) => {
      const list = await year(y);
      expectAllDirections(list.stars);
      const box = document.createElement("div");
      box.innerHTML = renderToStaticMarkup(
        await HouiYearPage({ params: Promise.resolve({ year: String(y) }) }),
      );
      const quick = [
        ...box.querySelectorAll(
          '[data-testid="houi-year-quick-table"] tbody > tr',
        ),
      ].map((row) => [
        row.querySelector("th")!.textContent,
        row.querySelector("td")!.textContent,
      ]);
      expect(quick).toEqual(
        list.stars.map((s) => [s.name, s.lucky.join("・") || "なし"]),
      );
      const cards = [...box.querySelectorAll("li.wg-card")].map(
        (card) => card.querySelectorAll("p")[1].textContent,
      );
      expect(cards).toEqual(
        list.stars.map((s) => `凶方位：${s.unlucky.join("、") || "なし"}`),
      );
      // 立春当日は頁と同じ時刻で切り替わる
      const [, mo, d, h, mi] = /-(\d+)-(\d+)T(\d+):(\d+)/
        .exec(list.risshun)!
        .map(Number);
      expect(box.textContent).toContain(`${y}年${mo}月${d}日 ${h}時${mi}分`);
    },
  );

  it("期間は立春の日〜翌年の立春の前日で、前後の年と切れ目なく続く", async () => {
    const lists = await Promise.all(
      [2024, 2025, 2026, 2027, 2028].map((y) => year(y)),
    );
    expect(lists.map((l) => [l.start, l.end])).toEqual([
      ["2024-02-04", "2025-02-02"],
      ["2025-02-03", "2026-02-03"],
      ["2026-02-04", "2027-02-03"],
      ["2027-02-04", "2028-02-03"],
      ["2028-02-04", "2029-02-02"],
    ]);
    expect(lists[2].note).toContain("立春の前までは2025年の年盤");
  });

  it("star を指定すると同じ形で1星だけ返す", async () => {
    const all = await year(2027);
    const one = await year(2027, 5);
    expect(one).toEqual({ ...all, stars: [all.stars[4]] });
  });

  it("対応範囲の両端で計算できる", async () => {
    expect((await year(1900)).start).toBe("1900-02-04");
    expect((await year(2099)).end).toBe("2100-02-03");
  });
});

it.each([
  ["get_month_directions", { month: 12 }],
  ["get_month_directions", { year: 2026 }],
  ["get_month_directions", { year: 2026, month: 13 }],
  ["get_month_directions", { year: 1899, month: 1 }],
  ["get_month_directions", { year: 2026, month: 12, star: 0 }],
  ["get_year_directions", {}],
  ["get_year_directions", { year: 1899 }],
  ["get_year_directions", { year: 2100 }],
  ["get_year_directions", { year: 2027.5 }],
  ["get_year_directions", { year: 2027, star: 10 }],
])("%s %j は入力エラーになる", async (name, args) => {
  const result = await client.callTool({ name, arguments: args });
  expect(result.isError).toBe(true);
});
