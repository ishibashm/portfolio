// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import Page, { metadata } from "@/app/houi/fengshui/page";
import {
  EAST_GROUP,
  GUA_NAME,
  WEST_GROUP,
  buildHonmeiGuaYearRows,
  honmeiGua,
  honmeiGuaSteps,
  readFengShui,
  readFengShuiByGua,
  type Gua,
  type Sex,
} from "@/utils/fengShuiEngine";
import { DIRECTION_LABELS } from "@/utils/directionGeo";
import { ContentDisclaimer } from "@/components/houi/ContentDisclaimer";

vi.mock("@/components/houi/FengShuiLookup", () => ({
  FengShuiLookup: () => <div data-testid="lookup" />,
}));
vi.mock("@/components/profile/ActiveProfileBadge", () => ({
  ActiveProfileBadge: () => null,
}));
vi.mock("@/components/ads/AdBanner", () => ({ AdBanner: () => null }));
vi.mock("@/components/houi/RelocationStepNavigator", () => ({
  RelocationStepNavigator: () => null,
}));

const doc = () =>
  new DOMParser().parseFromString(renderToStaticMarkup(<Page />), "text/html");

describe("本命卦の計算の途中（honmeiGuaSteps）", () => {
  it("全年・両性で honmeiGua と一致し、5 の振り替えを示す", () => {
    for (let year = 1900; year <= 2050; year++) {
      for (const sex of ["male", "female"] as Sex[]) {
        const steps = honmeiGuaSteps(year, sex);
        expect(steps.gua).toBe(honmeiGua(year, sex));
        expect(steps.replaced).toBe(steps.remainder === 5);
      }
    }
    expect(honmeiGuaSteps(1990, "male")).toMatchObject({ base: 10, gua: 1 });
    expect(honmeiGuaSteps(1990, "female")).toMatchObject({
      base: 86,
      replaced: true,
      gua: 8,
    });
  });
  it("readFengShuiByGua は readFengShui と同じ見立てを返す", () => {
    for (const sex of ["male", "female"] as Sex[]) {
      expect(readFengShuiByGua(honmeiGua(1985, sex))).toEqual(
        readFengShui(1985, sex),
      );
    }
  });
});

describe("男女別の本命卦早見表", () => {
  it("年の両端・世紀の境界・5の例外を含め、個別計算と一致する", () => {
    const rows = buildHonmeiGuaYearRows(1900, 2050);
    expect(rows).toHaveLength(151);
    expect(rows[0].year).toBe(1900);
    expect(rows.at(-1)?.year).toBe(2050);
    for (const row of rows) {
      expect(row.male, `${row.year} male`).toBe(honmeiGua(row.year, "male"));
      expect(row.female, `${row.year} female`).toBe(
        honmeiGua(row.year, "female"),
      );
    }
    expect(rows.find((row) => row.year === 1999)).toBeDefined();
    expect(rows.find((row) => row.year === 2000)).toBeDefined();
    expect(rows.find((row) => row.year === 1990)).toMatchObject({
      male: 1,
      female: 8,
    });
  });

  it("画面にも全151年を同じ順で出す", () => {
    const rows = [
      ...doc().querySelectorAll(
        '[data-testid="honmei-gua-year-table"] tbody tr',
      ),
    ];
    expect(rows).toHaveLength(151);
    expect(rows[0].textContent).toContain("1900年");
    expect(rows.at(-1)?.textContent).toContain("2050年");
  });
});

describe("/houi/fengshui: 冒頭に答え・計算式と例・吉方位表", () => {
  it("題の「自動計算」「生年月日」を維持する", () => {
    expect(String(metadata.title)).toContain("自動計算");
    expect(String(metadata.title)).toContain("生年月日");
  });

  it("h1 の直後の答えが、東四命・西四命の吉方位を判定から出している", () => {
    const d = doc();
    const answer = d.querySelector('[data-testid="fengshui-answer"]')!;
    expect(d.querySelector("h1")!.nextElementSibling).toBe(answer);
    const names = (group: readonly Gua[]) =>
      readFengShuiByGua(group[0])
        .directions.filter((x) => x.auspicious)
        .map((x) => DIRECTION_LABELS[x.direction])
        .join("・");
    expect(answer.textContent).toContain(`の吉方位は${names(EAST_GROUP)}、`);
    expect(answer.textContent).toContain(`の吉方位は${names(WEST_GROUP)}です`);
    // 4 卦とも同じ 4 方位（答えの前提）。
    for (const group of [EAST_GROUP, WEST_GROUP]) {
      for (const gua of group) {
        const set = readFengShuiByGua(gua)
          .directions.filter((x) => x.auspicious)
          .map((x) => x.direction)
          .sort();
        const first = readFengShuiByGua(group[0])
          .directions.filter((x) => x.auspicious)
          .map((x) => x.direction)
          .sort();
        expect(set).toEqual(first);
      }
    }
  });

  it("式と例の行が honmeiGua の結果と一致する", () => {
    const items = [
      ...doc().querySelectorAll('[data-testid="fengshui-examples"] li'),
    ].map((li) => li.textContent ?? "");
    expect(items).toHaveLength(3);
    expect(items[0]).toContain("1990年生まれの男性：100 − 90 = 10。");
    expect(items[0]).toContain(`本命卦は${GUA_NAME[honmeiGua(1990, "male")]}`);
    expect(items[1]).toContain("余りは5");
    expect(items[1]).toContain(
      `本命卦は${GUA_NAME[honmeiGua(1990, "female")]}`,
    );
    expect(items[2]).toContain("99 − 5 = 94");
    expect(items[2]).toContain(`本命卦は${GUA_NAME[honmeiGua(2005, "male")]}`);
  });

  it("8 卦の表が、判定の遊星と方位に一致する", () => {
    const rows = [
      ...doc().querySelectorAll(
        'section[aria-labelledby="fengshui-table-heading"] tbody tr',
      ),
    ];
    expect(rows).toHaveLength(8);
    const guas = [...EAST_GROUP, ...WEST_GROUP];
    rows.forEach((row, i) => {
      const reading = readFengShuiByGua(guas[i]);
      const cells = [...row.querySelectorAll("td")].map((td) => td.textContent);
      const dir = (y: string) =>
        DIRECTION_LABELS[
          reading.directions.find((d) => d.youxing === y)!.direction
        ];
      expect(cells.slice(0, 4)).toEqual(
        ["生気", "天医", "延年", "伏位"].map(dir),
      );
      expect(cells[4]).toBe(
        ["絶命", "五鬼", "六殺", "禍害"].map(dir).join("・"),
      );
    });
  });

  it("免責文（既定では使っていない）は、表・自動計算より後ろにある", () => {
    const html = renderToStaticMarkup(<Page />);
    const note = html.indexOf("八宅は既定では使っていません");
    expect(note).toBeGreaterThan(-1);
    expect(note).toBeGreaterThan(html.indexOf('data-testid="lookup"'));
    expect(note).toBeGreaterThan(html.indexOf("fengshui-table-heading"));
    expect(html.indexOf("fengshui-answer")).toBeLessThan(
      html.indexOf("fengshui-formula-heading"),
    );
  });
});

describe("末尾の注記「このページの位置づけ」の流派", () => {
  const text = (node: React.ReactElement) =>
    new DOMParser().parseFromString(renderToStaticMarkup(node), "text/html")
      .body.textContent ?? "";

  it("/houi/fengshui では八宅風水・本命卦の言い方にする", () => {
    const page = doc().body.textContent ?? "";
    expect(page).toContain("八宅風水という古典的な考え方にもとづく");
    expect(page).toContain(
      "このページは生まれ年と性別から本命卦を引くためのもので",
    );
    expect(page).not.toContain("本命星だけで引ける早見表");
    expect(page).not.toContain("九星気学という古典的な考え方にもとづく");
  });

  it("既定（九星気学のページ）の文言は変えない", () => {
    const note = text(<ContentDisclaimer />);
    expect(note).toContain("九星気学という古典的な考え方にもとづく");
    expect(note).toContain(
      "このページは本命星だけで引ける早見表なので、実際に動く前にご自身の出発地を入れて確認してください。",
    );
    expect(note).not.toContain("八宅風水という古典的な考え方");
  });
});

describe("生まれ年・男女別の本命卦早見表の幅", () => {
  it("スマホで横にはみ出さないよう、最小幅を固定しない", () => {
    const table = doc().querySelector('[data-testid="honmei-gua-year-table"]');
    expect(table).not.toBeNull();
    expect(table?.className).not.toMatch(/min-w-/);
    expect(table?.className).toContain("w-full");
  });
});
