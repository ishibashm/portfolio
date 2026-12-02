import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  GUIDE_MEMORY_MAX_PLANS,
  GUIDE_MEMORY_PLANS_CONSENT_VERSION,
  GuideMemoryPlanError,
  addIsoDays,
  buildMemoryPlan,
  computeMemoryExpiresAt,
  deletePlan,
  exportMemory,
  guideMemoryPayloadSchema,
  isIsoDate,
  memoryPlans,
  planSpanDays,
  purgeExpiredPlans,
  readMemory,
  saveMemory,
  savePlan,
  type GuideMemoryPlan,
  type GuideMemoryRow,
  type GuideMemoryStore,
} from "@/lib/guide/guideMemory";
import {
  formatPlanPeriod,
  isKnownCityCode,
  plannerHrefForPlan,
  judgeRememberedPlan,
  plannerPurposeForPlan,
  searchCityCodes,
} from "@/lib/guide/guidePlanJudgment";

const TEST_KEY_B64 = randomBytes(32).toString("base64");
const enabledEnv = {
  GUIDE_MEMORY_ENABLED: "true",
  GUIDE_MEMORY_KEY: TEST_KEY_B64,
};

function createInMemoryStore(): GuideMemoryStore & {
  rows: Map<string, GuideMemoryRow>;
} {
  const rows = new Map<string, GuideMemoryRow>();
  return {
    rows,
    async cleanup(now: Date) {
      let removed = 0;
      for (const [k, row] of rows.entries()) {
        if (row.expiresAt.getTime() <= now.getTime()) {
          rows.delete(k);
          removed++;
        }
      }
      return removed;
    },
    async get(idHash: string, now: Date) {
      const row = rows.get(idHash);
      if (!row || row.expiresAt.getTime() <= now.getTime()) return null;
      return row;
    },
    async upsert(row: GuideMemoryRow) {
      rows.set(row.idHash, row);
      return row;
    },
    async touch(idHash: string, now: Date, nextExpiresAt: Date) {
      const row = rows.get(idHash);
      if (!row) return null;
      const next = { ...row, lastUsedAt: now, expiresAt: nextExpiresAt };
      rows.set(idHash, next);
      return next;
    },
    async delete(idHash: string) {
      rows.delete(idHash);
    },
  };
}

const shibuya = "13113";
const shinjuku = "13104";

describe("guide memory plans", () => {
  it("iso 日付と期間の日数を正しく数える", () => {
    expect(isIsoDate("2026-12-02")).toBe(true);
    expect(isIsoDate("2026-02-29")).toBe(false);
    expect(isIsoDate("2024-02-29")).toBe(true);
    expect(isIsoDate("2026-13-01")).toBe(false);
    expect(planSpanDays("2026-12-02", "2026-12-02")).toBe(1);
    expect(planSpanDays("2026-12-02", "2027-01-01")).toBe(31);
    expect(planSpanDays("2026-12-02", "2027-01-02")).toBe(32);
  });

  it("過去の日付と31日を超える期間を拒否する", () => {
    expect(() =>
      buildMemoryPlan(
        {
          start: "2026-12-01",
          end: "2026-12-01",
          dest: shibuya,
          purpose: "move",
        },
        "2026-12-02",
      ),
    ).toThrow(GuideMemoryPlanError);

    expect(() =>
      buildMemoryPlan(
        {
          start: "2026-12-02",
          end: "2027-01-02",
          dest: shibuya,
          purpose: "travel",
        },
        "2026-12-02",
      ),
    ).toThrow(GuideMemoryPlanError);
  });

  it("過ぎた予定だけを消し、当日の予定は残す", () => {
    const plans: GuideMemoryPlan[] = [
      {
        id: "aaaaaaaaaaaa",
        start: "2026-11-01",
        end: "2026-11-30",
        dest: shibuya,
        purpose: "move",
      },
      {
        id: "bbbbbbbbbbbb",
        start: "2026-12-02",
        end: "2026-12-02",
        dest: shinjuku,
        purpose: "travel",
      },
    ];
    expect(purgeExpiredPlans(plans, "2026-12-02").map((p) => p.id)).toEqual([
      "bbbbbbbbbbbb",
    ]);
    expect(purgeExpiredPlans(plans, "2026-12-01").map((p) => p.id)).toEqual([
      "bbbbbbbbbbbb",
    ]);
  });

  it("古い payload（plans なし）をそのまま読める", () => {
    const parsed = guideMemoryPayloadSchema.safeParse({
      v: 1,
      star: 7,
      topics: ["kippou"],
      slugs: [],
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(memoryPlans(parsed.data)).toEqual([]);
      expect(parsed.data.plans).toBeUndefined();
    }
  });

  it("別同意なしでは予定を保存せず、同意すれば最大5件まで保存する", async () => {
    const store = createInMemoryStore();
    const now = new Date("2026-12-02T03:00:00.000Z");
    await expect(
      savePlan({
        consent: false,
        plan: {
          start: "2026-12-10",
          end: "2026-12-10",
          dest: shibuya,
          purpose: "move",
        },
        store,
        env: enabledEnv,
        now,
      }),
    ).rejects.toThrow("guide_memory_plans_consent_required");
    expect(store.rows.size).toBe(0);

    let cookie = "";
    for (let i = 0; i < GUIDE_MEMORY_MAX_PLANS; i++) {
      const day = addIsoDays("2026-12-10", i);
      const saved = await savePlan({
        cookieValue: cookie || undefined,
        consent: true,
        plan: {
          start: day,
          end: day,
          dest: shibuya,
          purpose: "travel",
          origin: shinjuku,
        },
        store,
        env: enabledEnv,
        now,
      });
      cookie = saved.cookieValue;
      expect(saved.memory.plansConsentVersion).toBe(
        GUIDE_MEMORY_PLANS_CONSENT_VERSION,
      );
      expect(memoryPlans(saved.memory)).toHaveLength(i + 1);
    }

    await expect(
      savePlan({
        cookieValue: cookie,
        consent: true,
        plan: {
          start: "2027-01-10",
          end: "2027-01-10",
          dest: shibuya,
          purpose: "other",
        },
        store,
        env: enabledEnv,
        now,
      }),
    ).rejects.toBeInstanceOf(GuideMemoryPlanError);

    const sixth = await savePlan({
      cookieValue: cookie,
      consent: true,
      plan: {
        start: "2027-01-10",
        end: "2027-01-10",
        dest: shibuya,
        purpose: "other",
      },
      store,
      env: enabledEnv,
      now,
    }).catch((e: unknown) => e);
    expect(sixth).toBeInstanceOf(GuideMemoryPlanError);
    expect((sixth as GuideMemoryPlanError).code).toBe("guide_memory_plan_full");
    expect(
      memoryPlans(
        (await readMemory(cookie, { store, env: enabledEnv, now })).status ===
          "ok"
          ? (
              (await readMemory(cookie, {
                store,
                env: enabledEnv,
                now,
              })) as Extract<
                Awaited<ReturnType<typeof readMemory>>,
                { status: "ok" }
              >
            ).memory
          : { v: 1, topics: [], slugs: [] },
      ),
    ).toHaveLength(5);
  });

  it("1件削除と、条件の記憶を残したまま予定だけ足せる", async () => {
    const store = createInMemoryStore();
    const now = new Date("2026-12-02T03:00:00.000Z");
    const conditions = await saveMemory({
      patch: { star: 7, pref: "13", topic: "move" },
      consent: true,
      store,
      env: enabledEnv,
      now,
    });
    const withPlan = await savePlan({
      cookieValue: conditions.cookieValue,
      consent: true,
      plan: {
        start: "2026-12-20",
        end: "2026-12-20",
        dest: shibuya,
        purpose: "move",
      },
      store,
      env: enabledEnv,
      now,
    });
    expect(withPlan.memory.star).toBe(7);
    expect(memoryPlans(withPlan.memory)).toHaveLength(1);
    const planId = memoryPlans(withPlan.memory)[0]!.id;

    const afterDelete = await deletePlan({
      cookieValue: withPlan.cookieValue,
      planId,
      store,
      env: enabledEnv,
      now,
    });
    expect("memory" in afterDelete && afterDelete.memory.star).toBe(7);
    if ("memory" in afterDelete) {
      expect(memoryPlans(afterDelete.memory)).toEqual([]);
    }
  });

  it("予定が残っている間は行の期限を予定の翌日まで延ばす", () => {
    const created = new Date("2026-12-02T00:00:00+09:00");
    const now = new Date("2026-12-02T12:00:00+09:00");
    const plan: GuideMemoryPlan = {
      id: "cccccccccccc",
      start: "2027-03-01",
      end: "2027-03-10",
      dest: shibuya,
      purpose: "move",
    };
    const expires = computeMemoryExpiresAt(created, now, [plan]);
    expect(expires.toISOString()).toBe(
      new Date("2027-03-11T00:00:00+09:00").toISOString(),
    );
  });

  it("読み出しのついでに過ぎた予定を payload から除く", async () => {
    const store = createInMemoryStore();
    const createNow = new Date("2026-12-02T03:00:00.000Z");
    const saved = await savePlan({
      consent: true,
      plan: {
        start: "2026-12-03",
        end: "2026-12-03",
        dest: shibuya,
        purpose: "travel",
      },
      store,
      env: enabledEnv,
      now: createNow,
    });
    const later = new Date("2026-12-04T03:00:00.000Z");
    const read = await readMemory(saved.cookieValue, {
      store,
      env: enabledEnv,
      now: later,
    });
    expect(read.status).toBe("ok");
    if (read.status === "ok") {
      expect(memoryPlans(read.memory)).toEqual([]);
    }
  });

  it("書き出しに予定が含まれ、生の Cookie は出ない。出発地はチェックしたときだけ入る", async () => {
    const store = createInMemoryStore();
    const now = new Date("2026-12-02T03:00:00.000Z");
    const saved = await savePlan({
      consent: true,
      plan: {
        start: "2026-12-15",
        end: "2026-12-20",
        dest: shibuya,
        purpose: "move",
        origin: shinjuku,
      },
      store,
      env: enabledEnv,
      now,
    });
    const exported = await exportMemory(saved.cookieValue, {
      store,
      env: enabledEnv,
      now,
    });
    expect(exported?.data.plans).toEqual([
      {
        id: expect.stringMatching(/^[a-f0-9]{12}$/),
        start: "2026-12-15",
        end: "2026-12-20",
        dest: shibuya,
        purpose: "move",
        origin: shinjuku,
      },
    ]);
    expect(JSON.stringify(exported)).not.toContain(saved.cookieValue);

    const noOrigin = await savePlan({
      cookieValue: saved.cookieValue,
      consent: true,
      plan: {
        start: "2026-12-22",
        end: "2026-12-22",
        dest: shinjuku,
        purpose: "other",
      },
      store,
      env: enabledEnv,
      now,
    });
    const plans = memoryPlans(noOrigin.memory);
    expect(plans[1]?.origin).toBeUndefined();
  });

  it("出発地や本命星が無いときは判定せず、揃っているときはプランナーと同じ関数で方位を出す", () => {
    const plan = {
      id: "ffffffffffff",
      start: "2026-12-10",
      end: "2026-12-10",
      dest: shibuya,
      purpose: "move" as const,
    };
    expect(judgeRememberedPlan({ plan, star: 7 }).status).toBe("need_origin");
    expect(
      judgeRememberedPlan({
        plan: { ...plan, origin: shinjuku },
      }).status,
    ).toBe("need_star");
    const judged = judgeRememberedPlan({
      plan: { ...plan, origin: "01101" },
      star: 7,
    });
    expect(judged.status).toBe("ok");
    if (judged.status === "ok") {
      expect(judged.directionLabel).toMatch(/./);
      expect(judged.plannerHref).toContain("/houi/planner?");
    }
  });

  it("市区町村コードの解決とプランナーへのリンクを作れる", () => {
    expect(isKnownCityCode(shibuya)).toBe(true);
    expect(isKnownCityCode("00000")).toBe(false);
    expect(searchCityCodes("渋谷区").some((c) => c.code === shibuya)).toBe(
      true,
    );
    const href = plannerHrefForPlan({
      plan: {
        id: "dddddddddddd",
        start: "2026-12-10",
        end: "2026-12-10",
        dest: shibuya,
        purpose: "move",
        origin: shinjuku,
      },
      star: 7,
    });
    expect(href).toContain("/houi/planner?");
    expect(href).toContain("star=7");
    expect(href).toContain("from=13104");
    expect(plannerPurposeForPlan("move")).toBe("long_stay");
    expect(
      formatPlanPeriod({
        id: "eeeeeeeeeeee",
        start: "2026-12-10",
        end: "2026-12-12",
        dest: shibuya,
        purpose: "travel",
      }),
    ).toBe("2026/12/10〜2026/12/12");
  });
});
