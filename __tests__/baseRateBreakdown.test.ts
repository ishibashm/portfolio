import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { scanBaseRate, shareOf } from "@/utils/baseRateBreakdown";
import {
  pickCandidates,
  relaxHint,
  satisficingFunnel,
  type Aspiration,
  type RealConstraints,
  type SatisficingDay,
} from "@/utils/satisficingFilter";
import { getHonmeiStar, getPersonalVoidZodiac } from "@/utils/ephemerisEngine";
import { forecastAnchorMs } from "@/utils/boardInstant";
import { parseJapanDateTime } from "@/utils/japanDate";
import {
  COMPASS_DIRECTIONS,
  type CompassDirection,
} from "@/utils/directionGeo";
import { TIER_ORDER, type DayTier } from "@/utils/dayTier";
import { LUCKY_TAGS } from "@/utils/auspiciousDayFilter";
import type { TenchusatsuMode } from "@/utils/tenchusatsuPolicy";

const ROOT = join(__dirname, "..");

const md = readFileSync(
  join(ROOT, "content/blog/why-bad-directions-feel-frightening.md"),
  "utf-8",
);

const FROM_YMD = "2026-10-01";
const TO_YMD = "2027-09-30";
const LON = 139.6917;

const BIRTHS = [
  "1990-01-02",
  "1985-07-20",
  "1972-11-11",
  "2000-03-15",
] as const;

const BIRTH_TIME: Record<string, string> = {
  "1990-01-02": "05:30",
  "1985-07-20": "12:00",
  "1972-11-11": "09:00",
  "2000-03-15": "18:00",
};

function rowFor(head: string, columns: number): string[] {
  const hit = md
    .split("\n")
    .filter((l) => l.startsWith(`| ${head} `))
    .map((l) =>
      l
        .split("|")
        .slice(1, -1)
        .map((c) => c.trim()),
    )
    .filter((r) => r.length === columns);
  expect(hit, `「${head}」の ${columns} 列の行が 1 本でない`).toHaveLength(1);
  return hit[0];
}

const num = (v: string) => Number(v.replace(/,/g, ""));

const articleDayCount =
  Math.floor(
    (forecastAnchorMs(new Date(`${TO_YMD}T12:00:00+09:00`)) -
      forecastAnchorMs(new Date(`${FROM_YMD}T12:00:00+09:00`))) /
      86_400_000,
  ) + 1;

describe("scanBaseRate: 公開記事の数字と一致する", () => {
  it.each(BIRTHS)("%s の内訳が記事の表と一致する", (birth) => {
    const d = parseJapanDateTime(`${birth}T${BIRTH_TIME[birth]}`);
    const { breakdown } = scanBaseRate(
      {
        honmeiStar: getHonmeiStar(d).classical,
        voidZodiacs: getPersonalVoidZodiac(d),
        lon: LON,
        tenchusatsuMode: "strict" as TenchusatsuMode,
      },
      FROM_YMD,
      articleDayCount,
    );

    const [, , x, uni, per, both] = rowFor(birth, 6);
    expect(breakdown.x).toBe(num(x));
    expect(breakdown.universalOnly).toBe(num(uni));
    expect(breakdown.personalOnly).toBe(num(per));
    expect(breakdown.both).toBe(num(both));
    expect(breakdown.neither).toBe(0);
  });

  it("shareOf は分母 0 で 0 を返し、小数第 1 位まで丸める", () => {
    expect(shareOf(5, 0)).toBe(0);
    expect(shareOf(1, 3)).toBe(33.3);
  });
});

function generateSyntheticDays(count: number): SatisficingDay[] {
  let seed = 123456789;
  const next = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 0x100000000;
  };

  const days: SatisficingDay[] = [];
  const startMs = Date.UTC(2026, 9, 1);

  for (let i = 0; i < count; i++) {
    const dt = new Date(startMs + i * 86_400_000);
    const y = dt.getUTCFullYear();
    const m = String(dt.getUTCMonth() + 1).padStart(2, "0");
    const d = String(dt.getUTCDate()).padStart(2, "0");
    const date = `${y}-${m}-${d}`;
    const weekday = dt.getUTCDay();

    const tiers = {} as Record<CompassDirection, DayTier>;
    for (const dir of COMPASS_DIRECTIONS) {
      const idx = Math.floor(next() * TIER_ORDER.length);
      tiers[dir] = TIER_ORDER[idx];
    }

    const tags: string[] = [];
    for (const tag of LUCKY_TAGS) {
      if (next() < 0.15) tags.push(tag);
    }

    days.push({
      date,
      weekday,
      tiers,
      tags,
      blockedByTenchusatsu: next() < 0.2,
    });
  }
  return days;
}

describe("satisficingFunnel / pickCandidates / relaxHint", () => {
  const synthetic = generateSyntheticDays(200);

  const combos: { c: RealConstraints; level: Aspiration; luckyToo: boolean }[] =
    [
      {
        c: { weekday: "all", direction: "all", hideBlocked: false },
        level: "C",
        luckyToo: false,
      },
      {
        c: {
          deadline: "2026-12-31",
          weekday: "weekend",
          direction: "N",
          hideBlocked: true,
        },
        level: "B",
        luckyToo: false,
      },
      {
        c: { weekday: "all", direction: "all", hideBlocked: false },
        level: "C",
        luckyToo: true,
      },
      {
        c: {
          deadline: "2027-02-01",
          weekday: "weekday",
          direction: "SE",
          hideBlocked: false,
        },
        level: "S",
        luckyToo: true,
      },
    ];

  it.each(combos)(
    "ファネルは単調非増加で、候補は最大 5 日かつ D/X を含まない (%#)",
    ({ c, level, luckyToo }) => {
      const funnel = satisficingFunnel(synthetic, c);
      for (let i = 1; i < funnel.length; i++) {
        expect(funnel[i].count).toBeLessThanOrEqual(funnel[i - 1].count);
      }

      const { candidates, total } = pickCandidates(
        synthetic,
        c,
        level,
        luckyToo,
      );
      expect(candidates.length).toBeLessThanOrEqual(5);

      // 縁起日を重ねるのはファネルでは S の次の段だけ。C・B に重ねたときは
      // その段より少ないことだけが言える。
      if (!luckyToo || level === "S") {
        const expectedStepKey = luckyToo ? "lucky" : level;
        const step = funnel.find((s) => s.key === expectedStepKey)!;
        expect(total).toBe(step.count);
      } else {
        expect(total).toBeLessThanOrEqual(
          funnel.find((s) => s.key === level)!.count,
        );
      }

      for (const cand of candidates) {
        expect(cand.directions.length).toBeGreaterThan(0);
        for (const d of cand.directions) {
          expect(d.tier).not.toBe("D");
          expect(d.tier).not.toBe("X");
        }
      }
    },
  );

  it("選んだ段階が 0 日のとき relaxHint は候補がある最も近い緩い段階を返す", () => {
    const noSDays: SatisficingDay[] = synthetic.map((d) => ({
      ...d,
      tiers: Object.fromEntries(
        COMPASS_DIRECTIONS.map((dir) => [
          dir,
          d.tiers[dir] === "S" ? "B" : d.tiers[dir],
        ]),
      ) as Record<CompassDirection, DayTier>,
    }));
    const c: RealConstraints = {
      weekday: "all",
      direction: "all",
      hideBlocked: false,
    };
    const funnel = satisficingFunnel(noSDays, c);
    expect(funnel.find((s) => s.key === "S")?.count).toBe(0);
    expect(relaxHint(funnel, "S", 0)).toBe("B");
    // 候補が 1 日でも残っていれば緩める案内は出さない
    expect(relaxHint(funnel, "C", 3)).toBeNull();
  });

  it("縁起日を重ねて 0 日でも同じ段階に日があれば、その段階を返す（縁起日を外す案内）", () => {
    const c: RealConstraints = {
      weekday: "all",
      direction: "all",
      hideBlocked: false,
    };
    const noLucky: SatisficingDay[] = synthetic.map((d) => ({
      ...d,
      tags: [],
    }));
    const funnel = satisficingFunnel(noLucky, c);
    const { total } = pickCandidates(noLucky, c, "C", true);
    expect(total).toBe(0);
    expect(funnel.find((s) => s.key === "C")!.count).toBeGreaterThan(0);
    expect(relaxHint(funnel, "C", total)).toBe("C");
  });
});

describe("ポリシー検査", () => {
  const uiFiles = [
    "src/components/houi/BaseRateExplainerCard.tsx",
    "src/components/houi/SatisficingFunnel.tsx",
    "src/app/houi/bad-direction-breakdown/page.tsx",
  ];

  const forbidden = [
    "use client",
    "emerald",
    "rose-",
    "red-",
    "green-",
    "theme-good",
    "theme-bad",
    "localStorage",
  ];

  it.each(uiFiles)("%s に禁止語が含まれない", (relPath) => {
    const src = readFileSync(join(ROOT, relPath), "utf-8");
    for (const token of forbidden) {
      expect(src, `${relPath} に ${token}`).not.toContain(token);
    }
  });

  it("satisficingFilter.ts は ephemerisEngine や auspiciousDays を import しない", () => {
    const src = readFileSync(
      join(ROOT, "src/utils/satisficingFilter.ts"),
      "utf-8",
    );
    expect(src).not.toContain("ephemerisEngine");
    expect(src).not.toContain("auspiciousDays");
  });
});
