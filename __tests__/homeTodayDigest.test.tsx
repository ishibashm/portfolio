/**
 * ホームの「今日の判断材料」（/bunseki の要約）。
 *
 * - 暦（占い）と経済・生活の指標を別の列に分けていること（合算しない）
 * - 地価・不動産を載せず、地価を取りに行かないこと
 * - 要約を県×日で覚え、2 回目以降は取得し直さないこと
 * - 間に合わなければ null（/bunseki への案内）に落ち、取得は裏で続くこと
 * - ホームから /bunseki を先読みしないこと
 */
import fs from "node:fs";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  originCityWeather,
  WhenEconomyView,
} from "@/components/home/TodayTiles";
import { parseCabinetWatcherXlsx } from "@/lib/bunseki/cabinetWatcher";
import { buildCpiItemsData, parseCpiCsv } from "@/lib/bunseki/cpiItems";
import { decodeShiftJis } from "@/lib/bunseki/marketParsers";
import { parseMlitHousingXlsx } from "@/lib/bunseki/mlitHousing";
import {
  __resetHomeDigestCacheForTests,
  buildHomeDigest,
  bunsekiHrefFor,
  getHomeDigest,
  getHomeDigestWithin,
  getHomeKoyomi,
  prefCodeForOrigin,
  summarizeMarket,
  type HomeDigestSources,
} from "@/lib/home/todayDigest";
import type { NationalWeather } from "@/lib/todayWeather/national";
import { CITY_ORIGINS, TOKYO_ORIGIN } from "@/lib/todayWeather/origin";

const FIXTURES_DIR = path.join(__dirname, "fixtures", "bunseki");
const NOW = new Date("2026-12-13T09:00:00+09:00");
const FAIL = { ok: false as const, reason: "取得できませんでした" };

function readFixture(name: string): Buffer {
  return fs.readFileSync(path.join(FIXTURES_DIR, name));
}

function readFixtureArrayBuffer(name: string): ArrayBuffer {
  const buf = readFixture(name);
  return buf.buffer.slice(
    buf.byteOffset,
    buf.byteOffset + buf.byteLength,
  ) as ArrayBuffer;
}

function makeDailyHistory(
  days: number,
  endDate: string,
  fn: (i: number) => number,
) {
  const endMs = Date.parse(`${endDate}T00:00:00Z`);
  return Array.from({ length: days }, (_, idx) => {
    const dt = new Date(endMs - (days - 1 - idx) * 86_400_000);
    return { date: dt.toISOString().slice(0, 10), value: fn(idx) };
  });
}

function fixtureSources(): HomeDigestSources {
  const fetchedAt = "2026-12-05T03:00:00.000Z";
  const cpi20 = parseCpiCsv(
    decodeShiftJis(readFixtureArrayBuffer("cpi-2020-sample.csv")),
    2020,
  );
  const cpi25 = parseCpiCsv(
    decodeShiftJis(readFixtureArrayBuffer("cpi-2025-sample.csv")),
    2025,
  );
  return {
    usdjpy: {
      ok: true,
      data: makeDailyHistory(
        1900,
        "2026-12-10",
        (i) => 140 + Math.sin(i * 0.05) * 5,
      ),
    },
    us10y: {
      ok: true,
      data: makeDailyHistory(1900, "2026-12-10", (i) => 4 + Math.sin(i * 0.03)),
    },
    jp10y: {
      ok: true,
      data: makeDailyHistory(
        1900,
        "2026-12-10",
        (i) => 1 + Math.sin(i * 0.02) * 0.5,
      ),
    },
    cot: FAIL,
    mlitHousing: {
      ok: true,
      data: parseMlitHousingXlsx(
        readFixture("mlit-housing-sample.xlsx"),
        "https://www.mlit.go.jp/totikensangyo/content/001473668.xlsx",
        fetchedAt,
      ),
    },
    cabinetWatcher: {
      ok: true,
      data: parseCabinetWatcherXlsx(
        readFixture("cabinet-watcher-sa-sample.xlsx"),
        fetchedAt,
      ),
    },
    cpiItems: { ok: true, data: buildCpiItemsData(cpi20, cpi25, fetchedAt) },
  };
}

function failedSources(): HomeDigestSources {
  return {
    usdjpy: FAIL,
    us10y: FAIL,
    jp10y: FAIL,
    cot: FAIL,
    mlitHousing: FAIL,
    cabinetWatcher: FAIL,
    cpiItems: FAIL,
  };
}

afterEach(() => {
  __resetHomeDigestCacheForTests();
  vi.useRealTimers();
});

describe("buildHomeDigest", () => {
  const digest = buildHomeDigest({
    now: NOW,
    prefCode: 13,
    sources: fixtureSources(),
  });

  it("暦（占い）の行と経済・生活の行を別の列に分ける", () => {
    expect(digest.koyomiLines.map((l) => l.id)).toEqual(["move"]);
    const lifeIds = digest.lifeLines.map((l) => l.id);
    expect(lifeIds).not.toContain("move");
    expect(lifeIds).toEqual(
      expect.arrayContaining(["asset", "loan", "purchase", "deadline"]),
    );
  });

  it("地価・不動産は載せず、取得できなかった項目にも数えない", () => {
    const ids = [...digest.koyomiLines, ...digest.lifeLines].map((l) => l.id);
    expect(ids.some((id) => id.startsWith("estate"))).toBe(false);
    expect(digest.failed.join("・")).not.toMatch(/地価|不動産/);
  });

  it("最初の画面に統計の％値（前年比◯%）を出さない（/bunseki と同じ規則）", () => {
    const purchase = digest.lifeLines.find((l) => l.id === "purchase");
    expect(purchase).toBeDefined();
    expect(purchase!.text).not.toMatch(
      /（(?:前年比)?[−+]?\d+(?:\.\d+)?%+\s*）/,
    );
  });

  it("詳細は /bunseki の該当箇所へ、行動に移す道具があれば添える", () => {
    const move = digest.koyomiLines[0];
    expect(move.detailHref).toBe("/bunseki#move");
    expect(move.next?.href).toBe("/calendar");
    const loan = digest.lifeLines.find((l) => l.id === "loan");
    expect(loan?.next?.href).toBe("/bunseki#life-calculators");
  });

  it("市場は 3 本、温度計と暦の要約も組める", () => {
    expect(digest.markets.map((m) => m.id)).toEqual([
      "usdjpy",
      "jp10y",
      "us10y",
    ]);
    expect(digest.koyomi?.rokuyo).toBeTruthy();
    expect(digest.todayJst).toBe("2026-12-13");
  });

  it("一覧は8項目を固定順で返し、月次は観測月を保持する", () => {
    expect(digest.indicators.map((item) => item.id)).toEqual([
      "temperature",
      "usdjpy",
      "jp10y",
      "us10y",
      "cot-jpy",
      "watcher",
      "cpi",
      "housing",
    ]);
    expect(
      digest.indicators.find((item) => item.id === "watcher"),
    ).toMatchObject({ frequency: "monthly", observedAt: "2026-10-01" });
    expect(
      digest.indicators.find((item) => item.id === "temperature"),
    ).toMatchObject({ missing: true, valueText: "取得なし" });
  });

  it("取得に失敗したら推測で埋めず、失敗として並べる", () => {
    const d = buildHomeDigest({
      now: NOW,
      prefCode: 13,
      sources: failedSources(),
    });
    expect(d.markets).toEqual([]);
    expect(d.thermometer).toBeNull();
    expect(d.failed).toEqual(
      expect.arrayContaining(["ドル円", "日本10年債", "米国10年債"]),
    );
    // 暦は取得に頼らないので残る
    expect(d.koyomiLines.map((l) => l.id)).toEqual(["move"]);
  });
});

describe("summarizeMarket", () => {
  const meta = {
    id: "usdjpy" as const,
    label: "ドル円",
    unit: "円",
    digits: 2,
  };
  it("前回比の符号と向き", () => {
    const m = summarizeMarket(meta, {
      ok: true,
      data: [
        { date: "2026-12-09", value: 150 },
        { date: "2026-12-10", value: 149.5 },
      ],
    });
    expect(m).toMatchObject({
      valueText: "149.50円",
      changeText: "前回比−0.50",
      direction: "down",
      date: "2026-12-10",
    });
  });
  it("1 点だけなら前回比を出さない・失敗なら null", () => {
    expect(
      summarizeMarket(meta, {
        ok: true,
        data: [{ date: "2026-12-10", value: 150 }],
      })?.changeText,
    ).toBeNull();
    expect(summarizeMarket(meta, FAIL)).toBeNull();
  });
});

describe("県の決め方とリンク", () => {
  it("方位の起点の県コードを使い、無ければ東京", () => {
    const osaka = CITY_ORIGINS.find((c) => c.slug === "osaka")!;
    expect(prefCodeForOrigin(osaka)).toBe(27);
    expect(prefCodeForOrigin(TOKYO_ORIGIN)).toBe(13);
    expect(prefCodeForOrigin(null)).toBe(13);
    // 登録地（座標だけ）は最寄りの市区町村から県を引く
    expect(
      prefCodeForOrigin({
        lat: 34.6937,
        lon: 135.5023,
        name: "登録地",
        slug: "registered",
      }),
    ).toBe(27);
  });
  it("東京以外は ?pref を付けて /bunseki の地域をそろえる", () => {
    expect(bunsekiHrefFor(13)).toBe("/bunseki");
    expect(bunsekiHrefFor(27, "#loan")).toBe("/bunseki?pref=27#loan");
  });
});

describe("getHomeDigest のキャッシュ", () => {
  it("同じ県・同じ日は 1 回しか取得しない（同時の呼び出しもまとめる）", async () => {
    const load = vi.fn(async () => fixtureSources());
    const now = () => NOW;
    const [a, b] = await Promise.all([
      getHomeDigest(13, { now, load }),
      getHomeDigest(13, { now, load }),
    ]);
    await getHomeDigest(13, { now, load });
    expect(load).toHaveBeenCalledTimes(1);
    expect(a).toBe(b);
    await getHomeDigest(27, { now, load });
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("欠けがあれば 2 分で組み直す", async () => {
    const load = vi.fn(async () => failedSources());
    let t = NOW.getTime();
    const now = () => new Date(t);
    await getHomeDigest(13, { now, load });
    t += 60_000;
    await getHomeDigest(13, { now, load });
    expect(load).toHaveBeenCalledTimes(1);
    t += 90_000;
    await getHomeDigest(13, { now, load });
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("間に合わなければ null、取得は裏で続いて次は即座に返る", async () => {
    let release: (v: HomeDigestSources) => void = () => {};
    const load = vi.fn(
      () =>
        new Promise<HomeDigestSources>((resolve) => {
          release = resolve;
        }),
    );
    const now = () => NOW;
    const first = await getHomeDigestWithin(13, 20, { now, load });
    expect(first).toBeNull();
    release(fixtureSources());
    await getHomeDigest(13, { now, load });
    const second = await getHomeDigestWithin(13, 20, { now, load });
    expect(second?.prefCode).toBe(13);
    expect(load).toHaveBeenCalledTimes(1);
  });
});

describe("getHomeKoyomi（最初の画面の暦の札）", () => {
  it("取得を待たずに、取得ありと同じ引越しの目安を出す", async () => {
    const load = vi.fn(async () => fixtureSources());
    const koyomi = getHomeKoyomi(NOW, 13);
    expect(load).not.toHaveBeenCalled();
    const full = await getHomeDigest(13, { now: () => NOW, load });
    expect(koyomi.koyomiLines).toEqual(full.koyomiLines);
    expect(koyomi.koyomi).toEqual(full.koyomi);
    expect(koyomi.koyomi?.rokuyo).toBeTruthy();
  });
});

describe("今日の要点の札", () => {
  const digest = buildHomeDigest({
    now: NOW,
    prefCode: 13,
    sources: fixtureSources(),
  });
  const html = renderToStaticMarkup(
    <WhenEconomyView digest={digest} bunsekiHref="/bunseki" />,
  );

  it("温度計・為替と金利・判断ラインを札にする", () => {
    expect(html).toContain("全体の温度計");
    expect(html).toContain("経済と暮らし");
    expect(html).toContain("ドル円");
    expect(html).toContain("日本10年債");
    expect(html).toContain("次に決める時期");
    // 暦（占い）の行は経済の札に混ぜない
    expect(html).not.toContain('href="/bunseki#move"');
    expect(html).toContain('href="/bunseki#life-calculators"');
  });

  it("断定・勧誘の言い回しを使わない", () => {
    for (const word of ["買い時", "売り時", "おすすめ", "必ず", "予測"]) {
      expect(html).not.toContain(word);
    }
  });

  it("起点の天気は起点の県の都市、無ければいちばん近い都市", () => {
    const city = (prefectureCode: number, name: string) => ({
      city: name,
      areaName: name,
      prefectureCode,
      today: { date: "2026-12-13", weather: "晴れ", max: 10, min: 2 },
    });
    const data: NationalWeather = {
      reportDatetime: "2026-12-13T05:00:00+09:00",
      cities: [city(13, "東京"), city(27, "大阪"), city(40, "福岡")],
    };
    expect(originCityWeather(data, TOKYO_ORIGIN, 13)).toMatchObject({
      city: { city: "東京" },
      exact: true,
    });
    const kobe = { lat: 34.69, lon: 135.19, name: "神戸", slug: "registered" };
    expect(originCityWeather(data, kobe, 28)).toMatchObject({
      city: { city: "大阪" },
      exact: false,
    });
    expect(originCityWeather(null, TOKYO_ORIGIN, 13)).toBeNull();
  });
});

describe("ホームへの置き方", () => {
  const src = (p: string) =>
    fs.readFileSync(path.join(__dirname, "..", p), "utf8");
  const tiles = src("src/components/home/TodayTiles.tsx");
  const overview = src("src/components/home/TodayOverview.tsx");

  it("左右を独立した列にし、スマホは方位・天気と恋愛・指標の順にする", () => {
    const page = src("src/components/home/HomeMain.tsx");
    expect(page).toMatch(/<TodayOverview\s+origin=\{origin\}/);
    expect(overview).toContain("data-home-dashboard");
    expect(overview).toContain('data-home-column="left"');
    expect(overview).toContain('data-home-column="right"');
    expect(overview).toContain('panel="direction"');
    expect(overview).toContain('panel="decision"');
    expect(overview.indexOf('panel="direction"')).toBeLessThan(
      overview.lastIndexOf("<TodayOverviewCard"),
    );
    expect(overview.lastIndexOf("<TodayOverviewCard")).toBeLessThan(
      overview.indexOf('panel="decision"'),
    );
    expect(overview.indexOf('panel="decision"')).toBeLessThan(
      overview.indexOf("<TodayHoursPanel"),
    );
    expect(tiles).toContain('panel?: "direction" | "decision" | "both"');
  });

  it("大きな地図と本命星別の表はたたみ、中身は HTML に残す", () => {
    expect(overview).toMatch(
      /<details[^>]*>\s*<summary[^>]*>\s*全国の天気の地図を開く[\s\S]*?<NationalWeatherMap/,
    );
    expect(overview).toMatch(
      /<details[^>]*>\s*<summary[^>]*>\s*本命星別の今日の吉方位と天気を開く[\s\S]*?<table[\s\S]*?<\/details>/,
    );
  });

  it("恋愛は天気の次・指標の前に 1 回だけ、出典は 2 列の下に置く", () => {
    expect(overview.match(/<TodayLoveOutlook\b/g)).toHaveLength(1);
    expect(overview.match(/<TodaySources\b/g)).toHaveLength(1);
    const at = (s: string) => overview.lastIndexOf(s);
    expect(at("<TodayOverviewCard")).toBeLessThan(at("<TodayLoveOutlook"));
    expect(at("<TodayLoveOutlook")).toBeLessThan(
      at('data-home-column="right"'),
    );
    expect(at("<TodayHoursPanel")).toBeLessThan(at("<TodaySources"));
  });

  it("スマホで右の余白を打ち消すのは見出しと札だけ。下の区画には付け直す", () => {
    const page = src("src/components/home/HomeMain.tsx");
    const gutter = "[var(--shirube-mobile-content-gutter)]";
    expect(page).toContain(`max-sm:-mr-${gutter}`);
    expect(page.indexOf("<TodayOverview\n")).toBeLessThan(
      page.indexOf(`max-sm:pr-${gutter}`),
    );
    expect(page.indexOf(`max-sm:pr-${gutter}`)).toBeLessThan(
      page.indexOf("<AgentEntry"),
    );
    // 余白を打ち消した区画では、しるべが文字に重ならないよう退く
    expect(page).toContain('data-shirube-wander-away="mobile"');
    expect(overview).toContain('data-shirube-wander-away="mobile"');
  });

  it("経済の札だけ Suspense で後から流す（最初の 1 バイトを待たせない）", () => {
    expect(tiles).toMatch(/<Suspense\s+fallback=/);
    expect(tiles).toMatch(/<WhenEconomyLoader\s+prefCode=\{prefCode\}/);
  });

  it("/bunseki への Link は先読みしない", () => {
    const bunsekiLinks = tiles.match(
      /<Link\s+href=\{(?:bunsekiHref|line\.detailHref)\}[^>]*>/g,
    );
    expect(bunsekiLinks?.length).toBeGreaterThanOrEqual(2);
    for (const tag of bunsekiLinks ?? []) {
      expect(tag).toContain("prefetch={false}");
    }
  });

  it("ホームの要約は地価を取りに行かない", () => {
    const lib = src("src/lib/home/todayDigest.ts");
    expect(lib).not.toMatch(/fetchLandPrice|fetchAichiLandPrice/);
  });
});
