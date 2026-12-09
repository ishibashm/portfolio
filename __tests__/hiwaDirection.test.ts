import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { findGuidePage } from "@/lib/guideContent";
import { getYearDirections } from "@/lib/kigakuContent";
import {
  HIWA_EXPLANATION,
  HIWA_VERDICT_NOTE,
  getCompatibleStars,
  isHiwaPartner,
} from "@/utils/compatibleStars";
import {
  EIGHT_DIRECTIONS,
  calculateVectorCollision,
  generateBoard,
  type Direction,
  type StarFrequency,
} from "@/utils/ephemerisEngine";

/**
 * 比和を吉に数える。
 *
 * 以前の判定は相生（生気・退気）だけで、同じ五行は「平」だった。
 * 下の SOSEI_ONLY がその表。戻すと、組ごとの「吉」と
 * 「相生だけの表には無かった」が落ちる。
 *
 * 五黄の方位は比和の相手にしない（五黄殺が先）。同じ星は本命殺のまま。
 * 暗剣殺・歳破・的殺も比和より先。
 */

/** 比和を足す前の相生だけの表。 */
const SOSEI_ONLY: Record<number, number[]> = {
  1: [6, 7, 3, 4],
  2: [9, 6, 7],
  3: [1, 9],
  4: [1, 9],
  5: [9, 6, 7],
  6: [2, 5, 8, 1],
  7: [2, 5, 8, 1],
  8: [9, 6, 7],
  9: [3, 4, 2, 5, 8],
};

/** 本命星 → 比和の相手。五黄（5）は方位として入れない。 */
const HIWA_OF: Record<number, number[]> = {
  1: [],
  2: [8],
  3: [4],
  4: [3],
  5: [2, 8],
  6: [7],
  7: [6],
  8: [2],
  9: [],
};

const OPPOSITE: Record<string, Direction> = {
  N: "S",
  S: "N",
  E: "W",
  W: "E",
  NE: "SW",
  SW: "NE",
  NW: "SE",
  SE: "NW",
};

function board(center: number) {
  return generateBoard(center as StarFrequency);
}

function collision(
  personal: number,
  center: number,
  getsu?: number,
  intent: "DEFAULT" | "REST" | "BUSINESS" = "DEFAULT",
) {
  const layout = board(center);
  return calculateVectorCollision(
    personal as StarFrequency,
    layout,
    layout,
    layout,
    [],
    intent,
    undefined,
    139.6917,
    getsu as StarFrequency | undefined,
  );
}

describe("比和の相手", () => {
  it("相生の表に無かった相手だけを足す", () => {
    for (let star = 1; star <= 9; star++) {
      const added = getCompatibleStars(star).filter(
        (s) => !SOSEI_ONLY[star].includes(s),
      );
      expect(added, `星 ${star}`).toEqual(HIWA_OF[star]);
      expect(
        getCompatibleStars(star).slice(0, SOSEI_ONLY[star].length),
      ).toEqual(SOSEI_ONLY[star]);
    }
  });

  it("一白水星と九紫火星には比和の相手が無い", () => {
    expect(HIWA_OF[1]).toEqual([]);
    expect(HIWA_OF[9]).toEqual([]);
    expect(getCompatibleStars(1)).toEqual(SOSEI_ONLY[1]);
    expect(getCompatibleStars(9)).toEqual(SOSEI_ONLY[9]);
    for (let other = 1; other <= 9; other++) {
      expect(isHiwaPartner(1, other)).toBe(false);
      expect(isHiwaPartner(9, other)).toBe(false);
    }
  });

  it("五黄の方位と、自分と同じ星は比和の相手にしない", () => {
    for (let star = 1; star <= 9; star++) {
      expect(isHiwaPartner(star, 5), `星 ${star} から見た五黄`).toBe(false);
      expect(isHiwaPartner(star, star), `星 ${star} 自身`).toBe(false);
    }
  });
});

describe("盤の上では吉になり、凶が先", () => {
  it("八方位 × 中宮 × 本命星で、比和は凶が無いときだけ吉", () => {
    let hiwaGood = 0;
    for (let personal = 1; personal <= 9; personal++) {
      for (let center = 1; center <= 9; center++) {
        const layout = board(center);
        const col = collision(personal, center);
        for (const dir of EIGHT_DIRECTIONS) {
          const star = layout[dir];
          const status = col.yearLayer[dir];
          const opposite = layout[OPPOSITE[dir]];
          if (star === 5) {
            expect(status, `${personal} ${dir}`).toBe("NOISE_GOU");
          } else if (opposite === 5) {
            expect(status, `${personal} ${dir}`).toBe("NOISE_ANKEN");
          } else if (star === personal) {
            expect(status, `${personal} ${dir}`).toBe("NOISE_HONMEI");
          } else if (opposite === personal) {
            expect(status, `${personal} ${dir}`).toBe("NOISE_TEKI");
          } else if (
            isHiwaPartner(personal, star) ||
            SOSEI_ONLY[personal].includes(star)
          ) {
            expect(status, `${personal} 中宮${center} ${dir} 星${star}`).toBe(
              "OPTIMAL",
            );
            expect(col.finalVectors[dir]).toBe("OPTIMAL");
            if (isHiwaPartner(personal, star)) hiwaGood += 1;
          } else {
            expect(status, `${personal} 中宮${center} ${dir}`).toBe("SAFE");
          }
        }
      }
    }
    /* 比和で吉になったマスが実在する（空回りしない） */
    expect(hiwaGood).toBeGreaterThan(20);
  });

  it.each([
    [2, 8],
    [8, 2],
    [3, 4],
    [4, 3],
    [6, 7],
    [7, 6],
    [5, 2],
    [5, 8],
  ])("本命 %i の比和 %i は、凶でなければ吉", (personal, partner) => {
    expect(SOSEI_ONLY[personal]).not.toContain(partner);
    const found = EIGHT_DIRECTIONS.flatMap((dir) => {
      const hits: string[] = [];
      for (let center = 1; center <= 9; center++) {
        const layout = board(center);
        if (layout[dir] !== partner) continue;
        const status = collision(personal, center).yearLayer[dir];
        if (status === "OPTIMAL") hits.push(dir);
      }
      return hits;
    });
    expect(found.length).toBeGreaterThan(0);
  });

  it("2027 年の北東は四緑から見て比和だが、歳破が先", () => {
    const ne = getYearDirections(2027, 4).verdicts.find((v) => v.jp === "北東");
    expect(ne?.star).toBe(3);
    expect(isHiwaPartner(4, 3)).toBe(true);
    expect(ne?.label).toBe("歳破");
    expect(ne?.kind).toBe("bad");
  });

  it("2027 年の西は八白から見て比和で吉。東の相生は比和の文にしない", () => {
    const year = getYearDirections(2027, 8).verdicts;
    const west = year.find((v) => v.jp === "西");
    const east = year.find((v) => v.jp === "東");
    expect(west?.star).toBe(2);
    expect(west?.kind).toBe("good");
    expect(west?.note).toBe(HIWA_VERDICT_NOTE);
    expect(east?.kind).toBe("good");
    expect(isHiwaPartner(8, east?.star ?? 0)).toBe(false);
    expect(east?.note).not.toContain("比和");
  });

  it("月命星だけが比和でも吉にせず、本命と重なれば大吉", () => {
    /* 中宮 9 の西は二黒。八白の比和。一白とは相生でも比和でもない。 */
    const layout = board(9);
    expect(layout.W).toBe(2);
    const onlyGetsu = collision(1, 9, 8);
    expect(onlyGetsu.yearLayer.W).toBe("SAFE");
    const onlyHonmei = collision(8, 9, 1);
    expect(onlyHonmei.yearLayer.W).toBe("OPTIMAL_REGULAR");
    const both = collision(8, 9, 8);
    expect(both.yearLayer.W).toBe("OPTIMAL");
  });

  it("休養・事業で相生を絞っても、比和は残る", () => {
    /*
      中宮 5 は五黄が中央にいる。南東は四緑（三碧の比和）、北は一白。
      休養は相生を一白だけに、事業は九紫だけに絞る。比和の四緑はどちらでも残る。
      事業側では、絞り落とされた一白の北は吉に戻さない。
    */
    const layout = board(5);
    expect(layout.SE).toBe(4);
    expect(layout.N).toBe(1);
    expect(collision(3, 5, undefined, "REST").yearLayer.SE).toBe("OPTIMAL");
    expect(collision(3, 5, undefined, "BUSINESS").yearLayer.SE).toBe("OPTIMAL");
    expect(collision(3, 5, undefined, "BUSINESS").yearLayer.N).toBe("SAFE");
  });
});

describe("説明が頁に出る", () => {
  it("文言は比和の定義で、サイト名を主語にしない", () => {
    expect(HIWA_EXPLANATION).toContain("比和（ひわ）");
    expect(HIWA_EXPLANATION).toContain("一白水星と九紫火星");
    expect(HIWA_EXPLANATION).not.toMatch(/Cloud ?Palette/);
  });

  it("使い方ガイドの本命星と用語辞典に載る", () => {
    const honmei = findGuidePage("honmei");
    const bodies = honmei?.blocks.flatMap((b) =>
      b.k === "note" ? [b.body] : [],
    );
    expect(bodies).toContain(HIWA_EXPLANATION);
    const glossary = findGuidePage("glossary");
    const rows = glossary?.blocks.flatMap((b) =>
      b.k === "table" ? b.rows : [],
    );
    expect(rows?.some((row) => row[0] === "比和" && row[1] === "ひわ")).toBe(
      true,
    );
  });

  it("吉方位の調べ方・方位の理由・ホームの手順が同じ文を出す", () => {
    const root = join(__dirname, "..");
    for (const rel of [
      "src/app/houi/page.tsx",
      "src/components/houi/DirectionEffects.tsx",
      "src/components/home/ConsultPanel.tsx",
      "src/components/SolarTimeClock.tsx",
      "src/components/TacticalMagneticMap.tsx",
    ]) {
      const src = readFileSync(join(root, rel), "utf-8");
      expect(src, rel).toContain("HIWA_EXPLANATION");
    }
  });
});
