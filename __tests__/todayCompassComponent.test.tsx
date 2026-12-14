// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { TodayCompass } from "@/components/houi/TodayCompass";
import { parseCompassKoku, parseCompassStar } from "@/lib/todayCompass";

const branches = [
  "子",
  "丑",
  "寅",
  "卯",
  "辰",
  "巳",
  "午",
  "未",
  "申",
  "酉",
  "戌",
  "亥",
];
const hours = Array.from({ length: 12 }, (_, index) => {
  const start = new Date(
    Date.parse("2026-11-25T00:00:00+09:00") + index * 2 * 60 * 60 * 1000,
  );
  return {
    branch: branches[index],
    time: "刻",
    start: start.toISOString(),
    end: new Date(start.getTime() + 2 * 60 * 60 * 1000).toISOString(),
    lucky: ["北東"],
    unlucky: ["南（五黄殺）"],
    common: { unlucky: ["南（五黄殺）"] },
  };
});

const base = {
  date: "2026-11-25",
  // 05:00 JST → 3 番目（index 2、寅の刻）
  generatedAt: "2026-11-24T20:00:00Z",
  stars: [
    { star: 1, name: "一白水星", hours },
    { star: 2, name: "二黒土星", hours },
  ],
  initialStar: 1,
  birthYear: 1985,
  region: { prefCode: 13, prefName: "東京都", city: "東京" },
  prefectures: [{ code: 13, name: "東京都" }],
  weather: { text: "晴れ", pop: 10, updatedAt: "2026-11-25T05:00:00+09:00" },
  daylight: { sunrise: "06:25", sunset: "16:30", minutes: 605 },
  calendar: { rokuyo: "大安", kanshiDay: "甲子", labels: ["一粒万倍日"] },
};

const href = (el: Element | null) => el?.getAttribute("href") ?? "";

describe("TodayCompass（JS なし）", () => {
  it("十二支・八方位・文字の吉凶・出典を表示し、操作はリンクと GET フォームだけ", () => {
    const { container } = render(<TodayCompass {...base} />);
    expect(
      screen.getByRole("heading", { name: "今日の方位から、次の一歩へ" }),
    ).toBeTruthy();
    expect(screen.getAllByRole("link", { name: /北東、吉/ })).toHaveLength(1);
    expect(screen.getByText("選択中の刻")).toBeTruthy();
    expect(screen.getByText("現在の刻")).toBeTruthy();
    expect(screen.getByText(/同じ位置が子の刻/)).toBeTruthy();
    expect(screen.getByAltText("案内するしるべ")).toBeTruthy();
    expect(
      screen.getByText("気象庁 府県天気予報", { exact: false }),
    ).toBeTruthy();
    // 既定はいまの刻（寅）
    expect(screen.getByText("2026-11-25 · 寅の刻")).toBeTruthy();
    expect(href(screen.getByRole("link", { name: "前の刻を選ぶ" }))).toContain(
      "koku=1",
    );
    expect(href(screen.getByRole("link", { name: "次の刻を選ぶ" }))).toContain(
      "koku=3",
    );
    expect(container.querySelector("button[onclick]")).toBeNull();
    for (const form of container.querySelectorAll("form")) {
      expect(form.getAttribute("method")).toBe("get");
    }
  });

  it("URL の koku・dir で刻と方位を切り替え、凶の方位からは吉の方位へのリンクを出す", () => {
    render(
      <TodayCompass {...base} selection={{ koku: 5, dir: "S", star: null }} />,
    );
    expect(screen.getByText("2026-11-25 · 巳の刻")).toBeTruthy();
    expect(screen.getByText("南は「凶」")).toBeTruthy();
    expect(screen.getByText("理由：南（五黄殺）")).toBeTruthy();
    expect(screen.queryByRole("link", { name: /南方面を街検索/ })).toBeNull();
    const alt = screen.getByRole("link", { name: "北東（吉）へ切替" });
    expect(href(alt)).toContain("koku=5");
    expect(href(alt)).toContain("dir=NE");
  });

  it("端の刻では前・次をリンクにしない。star で本命星を選べる", () => {
    render(<TodayCompass {...base} selection={{ koku: 0, star: 2 }} />);
    expect(screen.queryByRole("link", { name: "前の刻を選ぶ" })).toBeNull();
    expect(screen.getByRole("link", { name: "次の刻を選ぶ" })).toBeTruthy();
    const starSelect = screen.getByLabelText("本命星") as HTMLSelectElement;
    expect(starSelect.value).toBe("2");
    expect(href(screen.getByRole("link", { name: "次の刻を選ぶ" }))).toContain(
      "star=2",
    );
  });

  it("部品のソースに use client と状態・イベント処理が無い", () => {
    const source = readFileSync(
      path.resolve("src/components/houi/TodayCompass.tsx"),
      "utf8",
    );
    expect(source).not.toMatch(/use client|useState|useMemo|onClick|onChange/);
  });

  it("URL の値を読む", () => {
    expect(parseCompassStar("3")).toBe(3);
    expect(parseCompassStar("0")).toBeNull();
    expect(parseCompassStar("10")).toBeNull();
    expect(parseCompassStar(["4", "5"])).toBe(4);
    expect(parseCompassKoku("0")).toBe(0);
    expect(parseCompassKoku("-1")).toBeNull();
    expect(parseCompassKoku("abc")).toBeNull();
    expect(parseCompassKoku(undefined)).toBeNull();
  });
});
