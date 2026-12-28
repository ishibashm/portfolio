import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TodayOverviewCard } from "@/components/home/TodayOverview";
import { NationalWeatherCards } from "@/components/home/NationalWeather";
import { buildTodayBoard } from "@/lib/todayDirections";
import { __resetFetchJsonCacheForTest } from "@/lib/todayWeather/fetchJson";
import {
  getNationalWeather,
  parseNationalWeather,
} from "@/lib/todayWeather/national";
import { getPrefWeather } from "@/lib/todayWeather/prefForecast";
import jma from "./fixtures/jmaBeforeDawn.json";

/**
 * 気象庁の発表は 5 時・11 時・17 時。0 時から 5 時の発表までは前の日の 17 時の
 * 発表が最新で、その 1 本目は前の日の予報になる。並び順で「今日」を選んでいた
 * ため、この時間は前の日の天気が今日として出ていた。
 */
const at = (jst: string) => new Date(`${jst}+09:00`);
const serve = (json: unknown) =>
  vi.fn(async () => ({ ok: true, json: async () => json }) as Response);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
});
afterEach(() => {
  __resetFetchJsonCacheForTest();
  vi.useRealTimers();
});

describe("前の日の 17 時の発表しか無い時間帯（実際の応答）", () => {
  it("23:59 までは 12/23、0 時からは 12/24 を今日にする", () => {
    const sapporo = (jst: string) =>
      parseNationalWeather(jma.national, at(jst))!.cities[0];
    expect(sapporo("2026-12-23T23:59:00")).toMatchObject({
      city: "札幌",
      today: { date: "2026-12-23" },
      tomorrow: { date: "2026-12-24", min: 1, max: 4 },
      pop: 50,
    });
    for (const jst of ["2026-12-24T00:00:00", "2026-12-24T03:27:54"])
      expect(sapporo(jst)).toMatchObject({
        today: { date: "2026-12-24", min: 1, max: 4 },
        tomorrow: { date: "2026-12-25", weather: "くもり 後 雪" },
        pop: 50,
      });
    // 0〜6 時の降水確率（50%）は、過ぎたら数えない
    expect(sapporo("2026-12-24T12:30:00").pop).toBe(30);
  });

  it("都道府県の予報（/houi/today）も同じ。今日の気温と降水がそろう", async () => {
    vi.setSystemTime(at("2026-12-01T01:32:47"));
    const weather = await getPrefWeather(13, serve(jma.tokyo));
    expect(weather).toMatchObject({
      today: { date: "2026-12-01", min: 7, max: 20 },
      tomorrow: { date: "2026-12-02", weather: "晴れ 後 くもり" },
      pop: 0,
      reportDatetime: "2026-11-30T17:00:00+09:00",
    });
  });

  it("取得は全国の 1 回だけ。観測値を足しに行かない", async () => {
    vi.setSystemTime(at("2026-12-24T03:27:54"));
    const fetchImpl = serve(jma.national);
    const data = await getNationalWeather(fetchImpl);
    expect(data!.cities).toHaveLength(3);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("画面に、いつの発表かを出す", () => {
    vi.setSystemTime(at("2026-12-24T03:27:54"));
    const html = renderToStaticMarkup(
      <TodayOverviewCard
        data={parseNationalWeather(jma.national, new Date())}
        board={buildTodayBoard()}
      />,
    );
    expect(html).toContain("天気は気象庁の12月23日17時の発表");
    expect(html).toContain("くもり 昼前 まで 時々 雪か雨");
    expect(html).not.toContain("夜のはじめ頃 雪か雨");
  });
});

describe("今日の予報が無いとき（発表が何日も届いていない）", () => {
  it("古い日の予報を今日として出さず、最後の発表がいつかを書く", async () => {
    vi.setSystemTime(at("2026-12-27T09:00:00"));
    const data = parseNationalWeather(jma.national, new Date());
    expect(data).toEqual({
      cities: [],
      reportDatetime: "2026-12-23T17:00:00+09:00",
    });
    for (const html of [
      renderToStaticMarkup(
        <TodayOverviewCard data={data} board={buildTodayBoard()} />,
      ),
      renderToStaticMarkup(<NationalWeatherCards data={data} />),
    ]) {
      expect(html).toContain(
        "今日の予報がまだ届いていません（最後に届いたのは12月23日17時の発表）",
      );
      expect(html).not.toContain("天気の地図を開く");
    }
    const pref = await getPrefWeather(13, serve(jma.tokyo));
    expect(pref!.today).toBeUndefined();
    expect(pref!.pop).toBeUndefined();
  });
});
