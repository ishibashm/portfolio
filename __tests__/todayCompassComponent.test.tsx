// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { TodayCompass } from "@/components/houi/TodayCompass";

const hours = Array.from({ length: 12 }, (_, index) => {
  const start = new Date(
    `2026-11-25T${String(index * 2).padStart(2, "0")}:00:00+09:00`,
  );
  return {
    branch: [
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
    ][index],
    time: `${String(index * 2).padStart(2, "0")}:00〜${String(index * 2 + 2).padStart(2, "0")}:00`,
    start: start.toISOString(),
    end: new Date(start.getTime() + 2 * 60 * 60 * 1000).toISOString(),
    lucky: ["北東"],
    unlucky: ["南（五黄殺）"],
    common: { unlucky: ["南（五黄殺）"] },
  };
});

describe("TodayCompass", () => {
  it("十二支・八方位・文字の吉凶・出典・操作を表示する", () => {
    render(
      <TodayCompass
        date="2026-11-25"
        generatedAt="2026-11-25T03:00:00Z"
        stars={[{ star: 1, name: "一白水星", hours }]}
        initialStar={1}
        birthYear={1985}
        region={{ prefCode: 13, prefName: "東京都", city: "東京" }}
        prefectures={[{ code: 13, name: "東京都" }]}
        weather={{
          text: "晴れ",
          pop: 10,
          updatedAt: "2026-11-25T05:00:00+09:00",
        }}
        daylight={{ sunrise: "06:25", sunset: "16:30", minutes: 605 }}
        calendar={{ rokuyo: "大安", kanshiDay: "甲子", labels: ["一粒万倍日"] }}
      />,
    );
    expect(
      screen.getByRole("heading", { name: "今日の方位から、次の一歩へ" }),
    ).toBeTruthy();
    expect(screen.getAllByRole("button", { name: /北東、吉/ })).toHaveLength(1);
    expect(
      screen.getByRole("button", { name: "前の刻を選ぶ" }),
    ).toHaveTextContent("前");
    expect(
      screen.getByRole("button", { name: "現在の刻に戻る" }),
    ).toHaveTextContent("今");
    expect(
      screen.getByRole("button", { name: "次の刻を選ぶ" }),
    ).toHaveTextContent("次");
    expect(screen.getByText("選択中の刻")).toBeTruthy();
    expect(screen.getByText("現在の刻")).toBeTruthy();
    expect(screen.getByText(/同じ位置が子の刻/)).toBeTruthy();
    expect(screen.getByAltText("案内するしるべ")).toBeTruthy();
    expect(
      screen.getByText("気象庁 府県天気予報", { exact: false }),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "南、凶" }));
    expect(screen.getByText("南は「凶」")).toBeTruthy();
    expect(screen.getByText("理由：南（五黄殺）")).toBeTruthy();
    expect(screen.queryByRole("link", { name: /南方面を街検索/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "北東（吉）へ切替" }));
    expect(screen.getByRole("link", { name: /北東方面を街検索/ })).toBeTruthy();
  });
});
