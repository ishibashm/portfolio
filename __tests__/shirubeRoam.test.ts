import {
  exceedsDragThreshold,
  getDefaultActorSize,
  getMobileShirubeRoamLeft,
  MOBILE_SHIRUBE_CONTENT_GUTTER_PX,
  placeDroppedShirube,
} from "@/components/guide/shirubeDrag";
import { describe, expect, it } from "vitest";
import {
  findPerches,
  pickPerchLandingX,
  type Perch,
  type PerchCandidate,
} from "@/components/guide/shirubePerch";
import {
  createInitialWanderState,
  createSeededRandom,
  evaluateHopPosition,
  getHomeRightMarginPx,
  getWanderBounds,
  getWanderConfig,
  isAtHome,
  planHopToPerch,
  reconcilePerch,
  returnShirubeHome,
  startPointingToward,
  stepWanderState,
  type RoamContext,
  type WanderState,
} from "@/components/guide/shirubeWanderLogic";
import {
  ALL_ROUTE_TIP_SETS,
  canShowAutoTip,
  createTipRateLimitState,
  DEFAULT_TIPS,
  getTipsForRoute,
  NOT_FOUND_TIPS,
  recordAutoTipShown,
  resolveTipTarget,
} from "@/components/guide/shirubeTips";

function makeCandidate(
  id: string,
  left: number,
  top: number,
  width: number,
  height = 80,
  extra: Partial<PerchCandidate> = {},
): PerchCandidate {
  return {
    id,
    left,
    right: left + width,
    top,
    bottom: top + height,
    width,
    height,
    visible: true,
    ...extra,
  };
}

describe("findPerches", () => {
  it("最下端の床を常に含み、サイズ・ビューポート・回避対象で候補を絞り込む", () => {
    const viewport = { width: 1200, height: 800 };
    const candidates: PerchCandidate[] = [
      // 有効な要素床
      makeCandidate("ok-card", 100, 320, 400),
      // 幅が小さすぎる（< 120px）
      makeCandidate("too-narrow", 100, 450, 90),
      // 上端に近すぎる（< actorHeight 120 + 16 = 136）
      makeCandidate("too-high", 100, 100, 300),
      // 非表示
      makeCandidate("hidden", 100, 500, 300, 60, { visible: false }),
      // ステージ自身・data-shirube-avoid・主要 CTA・フォーカス中入力
      makeCandidate("stage", 100, 520, 300, 60, { insideStage: true }),
      makeCandidate("avoid", 100, 540, 300, 60, { insideAvoid: true }),
      makeCandidate("cta", 100, 560, 300, 60, { isPrimaryCta: true }),
      makeCandidate("focused", 100, 580, 300, 60, { isFocusedInput: true }),
      // avoidRects と重なる位置にある候補
      makeCandidate("blocked", 700, 400, 260),
    ];

    const perches = findPerches(candidates, viewport, {
      actorHeight: 120,
      actorWidth: 59,
      bottomLiftPx: 40,
      avoidRects: [{ left: 720, right: 900, top: 320, bottom: 410 }],
    });

    expect(perches[0]).toMatchObject({
      id: "bottom",
      kind: "bottom",
      top: 760,
    });
    expect(perches.map((p) => p.id)).toEqual(["bottom", "ok-card"]);
  });

  it("PC は最大 12 か所、スマホ（< 640px）は幅 200px 以上のみ＆最大 4 か所に制限する", () => {
    const many = Array.from({ length: 20 }, (_, i) =>
      makeCandidate(`c-${i}`, 20, 160 + i * 28, i % 2 === 0 ? 160 : 280),
    );

    const desktop = findPerches(many, { width: 1280, height: 900 });
    expect(desktop.length).toBeLessThanOrEqual(12);
    expect(desktop[0].kind).toBe("bottom");

    const mobileCandidates = Array.from({ length: 10 }, (_, i) =>
      makeCandidate(`m-${i}`, 16, 100 + i * 50, i < 3 ? 160 : 260),
    );
    const mobile = findPerches(mobileCandidates, { width: 375, height: 700 });
    expect(mobile.length).toBeLessThanOrEqual(4);
    for (const p of mobile) {
      if (p.kind === "element") {
        expect(p.right - p.left).toBeGreaterThanOrEqual(200);
      }
    }
  });

  it("要素の床では本文を避けるため左右 20% の端寄りに着地先を選ぶ", () => {
    const elementPerch: Perch = {
      id: "card-1",
      left: 100,
      right: 600,
      top: 350,
      kind: "element",
    };
    const leftX = pickPerchLandingX(elementPerch, 59, () => 0.5, "left");
    const rightX = pickPerchLandingX(elementPerch, 59, () => 0.5, "right");
    expect(leftX).toBeLessThan(210);
    expect(rightX).toBeGreaterThan(440);
  });
});

describe("自由移動の状態遷移（ホップ・着地・床消失・指さし）", () => {
  const bottomPerch: Perch = {
    id: "bottom",
    left: 16,
    right: 984,
    top: 800,
    kind: "bottom",
  };
  const cardPerch: Perch = {
    id: "card-1",
    left: 120,
    right: 620,
    top: 420,
    kind: "element",
  };

  it("放物線ホップは 450〜700ms・頂点は高い床より 40〜90px 上を通り、着地後に遷移する", () => {
    const hop = planHopToPerch(700, 800, cardPerch, 160, 120);
    expect(hop.durationMs).toBeGreaterThanOrEqual(450);
    expect(hop.durationMs).toBeLessThanOrEqual(700);
    expect(hop.apexY).toBeLessThanOrEqual(420 - 40);
    expect(hop.apexY).toBeGreaterThanOrEqual(420 - 90);

    const mid = evaluateHopPosition({ ...hop, elapsedMs: hop.durationMs / 2 });
    expect(mid.y).toBeCloseTo(hop.apexY, 1);

    const bounds = getWanderBounds(1000, 59, 16);
    const config = getWanderConfig(1000);
    const roam: RoamContext = {
      perches: [bottomPerch, cardPerch],
      actorWidth: 59,
      actorHeight: 120,
      viewportHeight: 800,
    };

    let state: WanderState = {
      ...createInitialWanderState(bounds, config, createSeededRandom(1), 800),
      phase: "hopping",
      hop,
    };
    for (let i = 0; i < 30 && state.phase === "hopping"; i += 1) {
      state = stepWanderState(
        state,
        40,
        bounds,
        config,
        createSeededRandom(2),
        roam,
      );
    }

    expect(state.phase).toBe("paused");
    expect(state.perchId).toBe("card-1");
    expect(state.x).toBe(160);
    expect(state.y).toBe(420);
    expect(state.hop).toBeNull();
  });

  it("乗っていた床が消えると最寄りの可視床（最下端フォールバック）へ飛び降りる", () => {
    const bounds = getWanderBounds(1000, 59, 16);
    const config = getWanderConfig(1000);
    const standingOnCard = {
      ...createInitialWanderState(bounds, config, () => 0.3, 420),
      x: 200,
      y: 420,
      perchId: "card-1",
      phase: "paused" as const,
      remainingMs: 3000,
    };

    // card-1 がスクロールアウトし bottom だけが残った状態
    const roam: RoamContext = {
      perches: [bottomPerch],
      actorWidth: 59,
      actorHeight: 120,
      viewportHeight: 800,
    };
    let next = reconcilePerch(standingOnCard, roam, () => 0.5);
    expect(next.phase).toBe("hopping");
    expect(next.hop?.toPerchId).toBe("bottom");

    for (let i = 0; i < 30 && next.phase === "hopping"; i += 1) {
      next = stepWanderState(next, 40, bounds, config, () => 0.5, roam);
    }
    expect(next.perchId).toBe("bottom");
    expect(next.y).toBe(800);
  });

  it("要素の床に上限（maxPerchStayMs）を超えて留まり続けると別床へ移る", () => {
    const bounds = getWanderBounds(1000, 59, 16);
    const config = getWanderConfig(1000);
    const roam: RoamContext = {
      perches: [bottomPerch, cardPerch],
      actorWidth: 59,
      actorHeight: 120,
      viewportHeight: 800,
    };

    const longStay = {
      ...createInitialWanderState(bounds, config, () => 0.2, 420),
      x: 140,
      y: 420,
      perchId: "card-1",
      perchElapsedMs: config.maxPerchStayMs + 100,
      phase: "paused" as const,
      remainingMs: 2000,
    };

    const next = stepWanderState(
      longStay,
      200,
      bounds,
      config,
      () => 0.4,
      roam,
    );
    expect(next.phase).toBe("hopping");
    expect(next.hop?.toPerchId).toBe("bottom");
  });

  it("startPointingToward は対象近くの床へ移動してから pointing へ入る", () => {
    const bounds = getWanderBounds(1000, 59, 16);
    const config = getWanderConfig(1000);
    const roam: RoamContext = {
      perches: [bottomPerch, cardPerch],
      actorWidth: 59,
      actorHeight: 120,
      viewportHeight: 800,
    };

    let state = {
      ...createInitialWanderState(bounds, config, () => 0.3, 800),
      x: 300,
    };
    state = startPointingToward(
      state,
      { left: 260, right: 520, top: 340, bottom: 420 },
      roam,
      5000,
    );
    expect(state.phase).toBe("hopping");
    expect(state.hop?.afterPhase).toBe("pointing");

    for (let i = 0; i < 30 && state.phase === "hopping"; i += 1) {
      state = stepWanderState(state, 40, bounds, config, () => 0.5, roam);
    }
    expect(state.phase).toBe("pointing");
    expect(state.perchId).toBe("card-1");
  });

  it("同じ床で離れているときは跳ばずに、その場で対象の方を向いて指さす", () => {
    const bounds = getWanderBounds(1000, 59, 16);
    const config = getWanderConfig(1000);
    const roam: RoamContext = {
      perches: [bottomPerch],
      actorWidth: 59,
      actorHeight: 120,
      viewportHeight: 800,
    };
    const state = {
      ...createInitialWanderState(bounds, config, () => 0.3, 800),
      x: 900,
    };
    const next = startPointingToward(
      state,
      { left: 100, right: 300, top: 500, bottom: 600 },
      roam,
      5000,
    );
    expect(next.phase).toBe("pointing");
    expect(next.hop).toBeNull();
    expect(next.x).toBe(900);
    expect(next.facing).toBe("left");
  });
});

describe("shirubeTips（ルート一致・対象解決・頻度制限・文章ルール）", () => {
  it("pathname に応じて適切な案内セットを返す（/blog/[slug], 未知ルート, 404）", () => {
    const blogArticle = getTipsForRoute("/blog/moving-direction-basics");
    expect(blogArticle.some((t) => t.id === "blog-conclusion")).toBe(true);
    expect(blogArticle.some((t) => t.id === "video")).toBe(true);

    const blogList = getTipsForRoute("/blog");
    expect(blogList.some((t) => t.id === "blog-list-enter")).toBe(true);

    const today = getTipsForRoute("/houi/today");
    expect(today.some((t) => t.id === "today-lucky")).toBe(true);

    expect(getTipsForRoute("/unknown/route")).toBe(DEFAULT_TIPS);
    expect(getTipsForRoute("/anything", { is404: true })).toBe(NOT_FOUND_TIPS);
    expect(getTipsForRoute("/404")).toBe(NOT_FOUND_TIPS);
  });

  it("すべての案内文は 40 文字以内で禁止語「Cloud Paletteでは」を含まない", () => {
    for (const tips of Object.values(ALL_ROUTE_TIP_SETS)) {
      for (const tip of tips) {
        expect(tip.text.length).toBeLessThanOrEqual(40);
        expect(tip.text).not.toContain("Cloud Paletteでは");
      }
    }
  });

  it("resolveTipTarget は data-shirube-tip を最優先し、見出しテキスト・main h1 へフォールバックする", () => {
    document.body.innerHTML = `
      <main>
        <h1>ページの主見出し</h1>
        <h2 id="concl">先に結論：南東が吉</h2>
        <div id="explicit" data-shirube-tip="custom-id">明示ターゲット</div>
      </main>
    `;

    // 1. data-shirube-tip 最優先
    const explicit = resolveTipTarget(
      { tipId: "custom-id", headingText: "先に結論" },
      document,
    );
    expect(explicit?.id).toBe("explicit");

    // 2. 見出しテキスト一致フォールバック
    const byHeading = resolveTipTarget(
      {
        tipId: "missing-attr",
        selector: ".not-found",
        headingText: "先に結論",
      },
      document,
    );
    expect(byHeading?.id).toBe("concl");

    // 3. 見つからなければ main h1 へフォールバック
    const byH1 = resolveTipTarget(
      { selector: ".not-found", headingText: "存在しない見出し" },
      document,
    );
    expect(byH1?.tagName).toBe("H1");

    // 4. allowH1Fallback: false なら null
    const strictNull = resolveTipTarget(
      { selector: 'iframe[src*="youtube"]', allowH1Fallback: false },
      document,
    );
    expect(strictNull).toBeNull();

    document.body.innerHTML = "";
  });

  it("頻度制限: 45 秒間隔・1 ページ最大 6 回・入力フォーカス中は抑止・同一 ID 重複抑止", () => {
    let state = createTipRateLimitState();
    const cfg = { minIntervalMs: 45_000, maxPerPageView: 6 };

    // 入力フォーカス中は不可
    expect(
      canShowAutoTip(state, 10_000, cfg, { inputFocused: true, tipId: "a" }),
    ).toBe(false);
    // 通常は許可
    expect(canShowAutoTip(state, 10_000, cfg, { tipId: "a" })).toBe(true);
    state = recordAutoTipShown(state, 10_000, "a");

    // 45 秒未満は不可
    expect(canShowAutoTip(state, 54_999, cfg, { tipId: "b" })).toBe(false);
    // 45 秒経過で別 ID は許可、同一 ID は不可
    expect(canShowAutoTip(state, 55_000, cfg, { tipId: "a" })).toBe(false);
    expect(canShowAutoTip(state, 55_000, cfg, { tipId: "b" })).toBe(true);

    // 合計 6 回到達したら以降は不可
    let t = 55_000;
    for (const id of ["b", "c", "d", "e", "f"]) {
      state = recordAutoTipShown(state, t, id);
      t += 50_000;
    }
    expect(state.autoCount).toBe(6);
    expect(canShowAutoTip(state, t + 100_000, cfg, { tipId: "g" })).toBe(false);
  });
});

describe("気ままな飛び移りは近くの床だけ", () => {
  it("near を渡すと横に遠すぎる床は選ばない", async () => {
    const { pickHopTargetPerch } =
      await import("@/components/guide/shirubeWanderLogic");
    const perches = [
      { id: "bottom", left: 0, right: 1200, top: 800, kind: "bottom" as const },
      {
        id: "far",
        left: 1000,
        right: 1200,
        top: 500,
        kind: "element" as const,
      },
      { id: "near", left: 200, right: 500, top: 600, kind: "element" as const },
    ];
    for (const r of [0, 0.5, 0.99]) {
      expect(
        pickHopTargetPerch(perches, "bottom", null, () => r, { x: 300, y: 800 })
          ?.id,
      ).toBe("near");
    }
    expect(
      pickHopTargetPerch(perches.slice(0, 2), "bottom", null, () => 0.5, {
        x: 100,
        y: 800,
      }),
    ).toBeNull();
  });
});

describe("タップの案内は見えている所を優先", () => {
  it("isRelevant に合う案内を順番の中から選び、無ければ順番どおり", async () => {
    const { chooseTipForTap } = await import("@/components/guide/shirubeTips");
    const tips = [
      { id: "a", text: "A" },
      { id: "b", text: "B", target: "#b" },
      { id: "c", text: "C", target: "#c" },
    ];
    const r1 = chooseTipForTap(tips, 0, (t) => t.id === "c");
    expect(r1.tip.id).toBe("c");
    expect(r1.nextIndex).toBe(0);
    const r2 = chooseTipForTap(tips, 1, () => false);
    expect(r2.tip.id).toBe("b");
    expect(r2.nextIndex).toBe(2);
  });
});

describe("固定サイドバーの上には立たない", () => {
  it("contentLeftPx より左を床にしない", async () => {
    const { findPerches } = await import("@/components/guide/shirubePerch");
    const perches = findPerches(
      [
        {
          id: "card",
          left: 100,
          right: 700,
          top: 400,
          bottom: 600,
          width: 600,
          height: 200,
        },
      ],
      { width: 1280, height: 800 },
      { contentLeftPx: 256 },
    );
    for (const p of perches) expect(p.left).toBeGreaterThanOrEqual(256 + 16);
  });
});

describe("カードの上が空いている所だけに立つ", () => {
  it("freeSpans の区間だけを床にし、狭すぎる区間や空きの無いカードは使わない", async () => {
    const { findPerches } = await import("@/components/guide/shirubePerch");
    const base = { top: 400, bottom: 600, width: 600, height: 200 };
    const perches = findPerches(
      [
        {
          id: "a",
          left: 100,
          right: 700,
          ...base,
          freeSpans: [
            [100, 160],
            [500, 700],
          ],
        },
        { id: "b", left: 100, right: 700, ...base, top: 520, freeSpans: [] },
      ],
      { width: 1280, height: 800 },
      { actorWidth: 59, actorHeight: 120 },
    );
    const el = perches.filter((p) => p.kind === "element");
    expect(el).toHaveLength(1);
    expect(el[0].left).toBe(500);
    expect(el[0].right).toBe(700);
  });

  it("spansFromSamples は連続した空きを区間にまとめる", async () => {
    const { spansFromSamples } =
      await import("@/components/guide/shirubePerch");
    expect(
      spansFromSamples(
        [10, 24, 38, 52, 66],
        [true, true, false, true, true],
        14,
      ),
    ).toEqual([
      [3, 31],
      [45, 73],
    ]);
  });
});

describe("吹き出しはボタンやリンクに重ねない", () => {
  const anchor = {
    x: 200,
    y: 500,
    actorWidth: 30,
    actorHeight: 60,
    viewportWidth: 390,
    viewportHeight: 760,
  };
  it("上がボタンでふさがっていれば横か下に置く", async () => {
    const { chooseBubblePlacement } =
      await import("@/components/guide/shirubeBubblePlace");
    const size = { width: 180, height: 80 };
    const free = chooseBubblePlacement(anchor, size, []);
    expect(free.placement).toBe("above");
    expect(free.safe).toBe(true);
    const blocked = chooseBubblePlacement(anchor, size, [
      { left: 0, top: 300, right: 390, bottom: 440 },
    ]);
    expect(blocked.placement).not.toBe("above");
    expect(blocked.safe).toBe(true);
  });
  it("どこに置いても重なるときは safe: false（自動の案内は出さない）", async () => {
    const { chooseBubblePlacement } =
      await import("@/components/guide/shirubeBubblePlace");
    const r = chooseBubblePlacement(anchor, { width: 180, height: 80 }, [
      { left: 0, top: 0, right: 390, bottom: 760 },
    ]);
    expect(r.safe).toBe(false);
  });
});

describe("結果への反応は頻度の制限より優先", () => {
  it("直前に別の案内が出ていても結果の反応は出せる。ただし 10 秒は空ける", async () => {
    const { canShowAutoTip, recordAutoTipShown, createTipRateLimitState } =
      await import("@/components/guide/shirubeTips");
    const s = recordAutoTipShown(createTipRateLimitState(), 0, "enter-tip");
    expect(canShowAutoTip(s, 3_000, undefined, { tipId: "r" })).toBe(false);
    expect(
      canShowAutoTip(s, 3_000, undefined, { tipId: "r", priority: true }),
    ).toBe(false);
    expect(
      canShowAutoTip(s, 11_000, undefined, { tipId: "r", priority: true }),
    ).toBe(true);
    expect(canShowAutoTip(s, 11_000, undefined, { tipId: "r" })).toBe(false);
  });
});

describe("ムーンウォークしない・基本はその場で足踏み", () => {
  const perches = [
    { id: "bottom", left: 16, right: 1264, top: 800, kind: "bottom" as const },
    { id: "card-a", left: 300, right: 700, top: 420, kind: "element" as const },
    {
      id: "card-b",
      left: 640,
      right: 1000,
      top: 560,
      kind: "element" as const,
    },
  ];
  const roam = {
    perches,
    actorWidth: 59,
    actorHeight: 120,
    viewportHeight: 800,
  };

  async function simulate(seed: number, seconds: number, dtMs: number) {
    const L = await import("@/components/guide/shirubeWanderLogic");
    const random = L.createSeededRandom(seed);
    const bounds = L.getWanderBounds(1280, 59, 16);
    const config = L.getWanderConfig(1280);
    let s = L.startStepping(
      L.createInitialWanderState(bounds, config, random, 800),
      bounds,
      config,
      random,
    );
    const frames: { x: number; facing: string; phase: string }[] = [
      { x: s.x, facing: s.facing, phase: s.phase },
    ];
    for (let t = 0; t < seconds * 1000; t += dtMs) {
      s = L.stepWanderState(s, dtMs, bounds, config, random, roam);
      frames.push({ x: s.x, facing: s.facing, phase: s.phase });
    }
    return frames;
  }

  it("動いているコマでは、向きが必ず進む向きと一致する（歩き・足踏み・飛び移り）", async () => {
    for (const seed of [1, 7, 42, 99, 2026]) {
      for (const dt of [16, 50, 100]) {
        const f = await simulate(seed, 180, dt);
        for (let i = 1; i < f.length; i += 1) {
          const dx = f[i].x - f[i - 1].x;
          if (Math.abs(dx) < 0.01) continue;
          if (!["walking", "stepping", "hopping"].includes(f[i].phase))
            continue;
          const dir = dx > 0 ? "right" : "left";
          expect({
            seed,
            dt,
            i,
            phase: f[i].phase,
            facing: f[i].facing,
          }).toEqual({
            seed,
            dt,
            i,
            phase: f[i].phase,
            facing: dir,
          });
        }
      }
    }
  });

  it("ほとんどの時間はその場（足踏み・立ち止まり・正面）で、移動はときどき", async () => {
    for (const seed of [3, 11, 77]) {
      const f = await simulate(seed, 300, 50);
      const moving = f.filter(
        (x) => x.phase === "walking" || x.phase === "hopping",
      ).length;
      const stepping = f.filter((x) => x.phase === "stepping").length;
      expect(moving / f.length).toBeLessThan(0.3);
      expect(stepping / f.length).toBeGreaterThan(0.25);
      // 移動（歩き出し・飛び移り）の回数は 5 分で数回〜20 回程度
      let starts = 0;
      for (let i = 1; i < f.length; i += 1) {
        const m = (p: string) => p === "walking" || p === "hopping";
        if (m(f[i].phase) && !m(f[i - 1].phase)) starts += 1;
      }
      expect(starts).toBeGreaterThanOrEqual(3);
      expect(starts).toBeLessThanOrEqual(24);
    }
  });

  it("足踏み中のにじり寄りは数 px だけで、向いている側へだけ", async () => {
    const L = await import("@/components/guide/shirubeWanderLogic");
    const bounds = { minX: 16, maxX: 1200 };
    const config = L.getWanderConfig(1280);
    for (let k = 0; k < 50; k += 1) {
      const r = L.createSeededRandom(k);
      const base = L.createInitialWanderState(bounds, config, r, 800);
      const s = L.startStepping(base, bounds, config, r);
      const dx = s.targetX - s.x;
      expect(Math.abs(dx)).toBeLessThanOrEqual(config.maxStepDriftPx);
      if (dx !== 0) expect(dx > 0 ? "right" : "left").toBe(s.facing);
    }
  });
});

describe.each([1280, 390])("画面幅 %ipx の端での歩行", (width) => {
  const { width: actorWidth, height: actorHeight } = getDefaultActorSize(
    width < 640,
  );
  const bounds = getWanderBounds(
    width,
    actorWidth,
    16,
    getHomeRightMarginPx(width),
  );
  const config = getWanderConfig(width);
  const random = () => 0.99;
  const base = createInitialWanderState(bounds, config, random, 800);
  const roam: RoamContext = {
    perches: [
      {
        id: "bottom",
        kind: "bottom",
        left: bounds.minX,
        right: bounds.maxX + actorWidth,
        top: base.y,
      },
    ],
    actorWidth,
    actorHeight,
    viewportHeight: base.y,
  };

  it.each(["left", "right"] as const)(
    "%s へ歩くと端の手前で止まる",
    (facing) => {
      const edge = facing === "left" ? bounds.minX : bounds.maxX;
      const dir = facing === "left" ? -1 : 1;
      const stopX = edge - dir * config.walkEdgeInsetPx;
      const chooseDirection = facing === "left" ? () => 0.49 : random;
      let state = stepWanderState(
        {
          ...base,
          x: stopX - dir * config.minStridePx,
          facing,
          remainingMs: 0,
        },
        16,
        bounds,
        config,
        chooseDirection,
      );
      expect(state).toMatchObject({ phase: "walking", targetX: stopX, facing });
      for (let i = 0; i < 100 && state.phase === "walking"; i += 1) {
        const next = stepWanderState(state, 250, bounds, config, random);
        expect(dir * (next.x - state.x)).toBeGreaterThan(0);
        expect(dir * (edge - next.x)).toBeGreaterThan(0);
        state = next;
      }
      expect(state).toMatchObject({ phase: "paused", x: stopX });
    },
  );

  it.each(["left", "right"] as const)(
    "%s の端と歩行の停止位置からは内側へ向かう",
    (facing) => {
      const edge = facing === "left" ? bounds.minX : bounds.maxX;
      const dir = facing === "left" ? -1 : 1;
      for (const x of [edge, edge - dir * config.walkEdgeInsetPx]) {
        const next = stepWanderState(
          { ...base, x, facing, remainingMs: 0 },
          16,
          bounds,
          config,
          random,
        );
        expect(next).toMatchObject({ phase: "turning", x });
        expect(dir * (next.targetX - x)).toBeLessThan(0);
      }
    },
  );

  it("床が狭い場合や、床が縮んで進めなくなった場合は歩かない", () => {
    const narrow = { minX: bounds.minX, maxX: bounds.minX + 10 };
    const x = narrow.maxX;
    for (const phase of ["walking", "turning", "paused"] as const) {
      expect(
        stepWanderState(
          {
            ...base,
            x,
            targetX: bounds.maxX,
            facing: "right",
            phase,
            remainingMs: 0,
          },
          16,
          narrow,
          config,
          random,
        ),
      ).toMatchObject({ x, targetX: x, phase: "paused" });
    }
  });

  it("帰宅時は手前で正面に切り替わり、正面のまま定位置に収まる", () => {
    const stopX = bounds.maxX - config.walkEdgeInsetPx;
    let state = stepWanderState(
      {
        ...base,
        x: stopX - 40,
        facing: "left",
        remainingMs: 0,
        homeReturnInMs: 1,
      },
      16,
      bounds,
      config,
      random,
      roam,
    );
    expect(state).toMatchObject({
      phase: "turning",
      facing: "right",
      targetX: stopX,
    });
    state = stepWanderState(
      state,
      config.turnBeatMs,
      bounds,
      config,
      random,
      roam,
    );
    expect(state).toMatchObject({
      phase: "walking",
      facing: "right",
      targetX: stopX,
    });
    for (let i = 0; i < 30 && state.phase === "walking"; i += 1) {
      expect(state.x).toBeLessThan(stopX);
      state = stepWanderState(state, 250, bounds, config, random, roam);
    }
    expect(state).toMatchObject({ phase: "paused", x: stopX });
    for (let i = 0; i < 30 && state.x < bounds.maxX; i += 1) {
      const next = stepWanderState(state, 16, bounds, config, random, roam);
      expect(next.phase).toBe("paused");
      expect(next.x).toBeGreaterThan(state.x);
      expect(next.x).toBeLessThanOrEqual(bounds.maxX);
      state = next;
    }
    expect(state).toMatchObject({
      phase: "paused",
      x: bounds.maxX,
      homeReturnInMs: null,
    });
    expect(isAtHome(state, roam, config)).toBe(true);
  });

  it("すでに歩行の停止位置にいるときは正面のまま帰宅を始める", () => {
    const x = bounds.maxX - config.walkEdgeInsetPx;
    expect(returnShirubeHome({ ...base, x }, roam, config)).toMatchObject({
      phase: "paused",
      x,
      targetX: bounds.maxX,
    });
  });
});

describe("定位置は画面右下の端（離れても 10〜20 秒で戻る）", () => {
  const VW = 1280;
  const ACTOR_W = 59;

  it("下端の床は右端から 4px（スマホ 2px）までで、定位置はそこにぴったり寄る", async () => {
    const L = await import("@/components/guide/shirubeWanderLogic");
    for (const [vw, width, height, gap] of [
      [1280, 82, 168, 4],
      [390, 41, 84, 2],
    ] as const) {
      const { width: w, height: h } = getDefaultActorSize(vw < 640);
      expect({ width: w, height: h }).toEqual({ width, height });
      const perches = findPerches(
        [],
        { width: vw, height: 800 },
        {
          actorWidth: w,
          actorHeight: h,
          edgeMarginPx: 16,
          rightEdgeMarginPx: L.getHomeRightMarginPx(vw),
        },
      );
      const homeX = L.getHomeX({
        perches,
        actorWidth: w,
        actorHeight: h,
        viewportHeight: 800,
      });
      expect(homeX).not.toBeNull();
      // しるべの右端と画面右端のすき間
      expect(vw - (homeX! + w)).toBe(gap);
      // 初期位置も定位置
      const bounds = L.getWanderBounds(vw, w, 16, gap);
      const init = L.createInitialWanderState(
        bounds,
        L.getWanderConfig(vw),
        () => 0.5,
        800,
      );
      expect(init.x).toBe(homeX);
    }
  });

  it("スマホの定位置は本文カラムの右端から離れ、PC の定位置とサイズは従来どおり", async () => {
    const { readFileSync } = await import("node:fs");
    const css = readFileSync("src/app/globals.css", "utf8");
    expect(MOBILE_SHIRUBE_CONTENT_GUTTER_PX).toBeGreaterThanOrEqual(
      getDefaultActorSize(true).width + getHomeRightMarginPx(390) + 8,
    );
    expect(css).toContain(
      "padding-right: var(--shirube-mobile-content-gutter)",
    );

    const mobileSize = getDefaultActorSize(true);
    const mobileHomeLeft = 390 - getHomeRightMarginPx(390) - mobileSize.width;
    const mobileContentRight = 390 - MOBILE_SHIRUBE_CONTENT_GUTTER_PX;
    expect(mobileHomeLeft).toBeGreaterThan(mobileContentRight);
    expect(getMobileShirubeRoamLeft(390, 16) + 16).toBe(mobileContentRight);

    expect(getDefaultActorSize(false)).toEqual({ width: 82, height: 168 });
    expect(getHomeRightMarginPx(1280)).toBe(4);
  });

  async function simulateHome(seed: number, seconds: number, dtMs: number) {
    const L = await import("@/components/guide/shirubeWanderLogic");
    const perches: Perch[] = [
      { id: "bottom", left: 16, right: VW - 4, top: 800, kind: "bottom" },
      { id: "card-a", left: 300, right: 700, top: 420, kind: "element" },
      { id: "card-b", left: 640, right: 1000, top: 560, kind: "element" },
    ];
    const roam: RoamContext = {
      perches,
      actorWidth: ACTOR_W,
      actorHeight: 120,
      viewportHeight: 800,
    };
    const homeX = L.getHomeX(roam)!;
    const random = L.createSeededRandom(seed);
    const bounds = L.getWanderBounds(VW, ACTOR_W, 16, 4);
    const config = L.getWanderConfig(VW);
    let s = L.startStepping(
      L.createInitialWanderState(bounds, config, random, 800),
      bounds,
      config,
      random,
      homeX,
    );
    const frames: {
      x: number;
      perch: string;
      phase: string;
      facing: string;
    }[] = [];
    for (let t = 0; t < seconds * 1000; t += dtMs) {
      s = L.stepWanderState(s, dtMs, bounds, config, random, roam);
      frames.push({
        x: s.x,
        perch: s.perchId,
        phase: s.phase,
        facing: s.facing,
      });
    }
    return { frames, homeX, config };
  }

  it("ほとんどの時間は右端の定位置にいて、出かけても必ず戻ってくる", async () => {
    for (const seed of [1, 5, 42, 2026]) {
      const { frames, homeX, config } = await simulateHome(seed, 300, 50);
      const atHome = (f: (typeof frames)[number]) =>
        f.perch === "bottom" && f.x >= homeX - config.maxStepDriftPx - 2;
      const homeShare = frames.filter(atHome).length / frames.length;
      expect(homeShare).toBeGreaterThan(0.45);

      // 離れている時間は 1 回あたり（戻る時間＋その場の行動の終わり待ちを含めて）40 秒以内
      let awayRun = 0;
      let maxAway = 0;
      let trips = 0;
      for (let i = 0; i < frames.length; i += 1) {
        if (atHome(frames[i])) {
          if (awayRun > 0) trips += 1;
          awayRun = 0;
        } else {
          awayRun += 50;
          maxAway = Math.max(maxAway, awayRun);
        }
      }
      expect(maxAway).toBeLessThanOrEqual(40_000);
      // 5 分で何度か出かけて戻ってくる
      expect(trips).toBeGreaterThanOrEqual(2);
    }
  });

  it("定位置の足踏みは右端から homeStepDriftPx（PC 3px）より左へ離れず、右端を越えない", async () => {
    for (const seed of [3, 8, 64]) {
      const { frames, homeX, config } = await simulateHome(seed, 180, 50);
      for (const f of frames) {
        expect(f.x).toBeLessThanOrEqual(homeX + 0.001);
        if (
          f.phase === "stepping" &&
          f.perch === "bottom" &&
          f.x > homeX - 40
        ) {
          expect(f.x).toBeGreaterThanOrEqual(
            homeX - config.homeStepDriftPx - 0.001,
          );
        }
      }
    }
  });

  it("戻るときも向きは進む方向（ムーンウォークしない）", async () => {
    for (const seed of [2, 9, 31]) {
      for (const dt of [16, 100, 250]) {
        const { frames } = await simulateHome(seed, 180, dt);
        for (let i = 1; i < frames.length; i += 1) {
          const dx = frames[i].x - frames[i - 1].x;
          if (Math.abs(dx) < 0.01) continue;
          if (!["walking", "stepping", "hopping"].includes(frames[i].phase))
            continue;
          expect(frames[i].facing).toBe(dx > 0 ? "right" : "left");
        }
      }
    }
  });
});

describe("しるべのドラッグ", () => {
  it("ポインタが 6px 動いたときにドラッグと判定する", () => {
    expect(exceedsDragThreshold(3, 4)).toBe(false);
    expect(exceedsDragThreshold(-6, 0)).toBe(true);
    expect(exceedsDragThreshold(5, 5)).toBe(true);
  });

  it.each([390, 1280])(
    "%ipx では仮置きから右端の手前に着地し、正面のまま定位置に収まる",
    async (width) => {
      const L = await import("@/components/guide/shirubeWanderLogic");
      const viewport = { width, height: 844 };
      const { width: actorWidth, height: actorHeight } = getDefaultActorSize(
        width < 640,
      );
      const perches = findPerches([], viewport, {
        rightEdgeMarginPx: L.getHomeRightMarginPx(viewport.width),
      });
      const roam = {
        perches,
        actorWidth,
        actorHeight,
        viewportHeight: viewport.height,
      };
      const config = L.getWanderConfig(viewport.width);
      const bounds = L.getWanderBounds(
        width,
        actorWidth,
        16,
        L.getHomeRightMarginPx(width),
      );
      const home = L.createInitialWanderState(
        bounds,
        config,
        () => 0.5,
        viewport.height,
      );
      const dropped = { ...home, x: 80, y: 320, perchId: "drop" };
      expect(L.nextAwayDelay(config, () => 0)).toBe(10_000);
      expect(L.nextAwayDelay(config, () => 1)).toBe(20_000);
      let returning = L.returnShirubeHome(dropped, roam, config);
      const landingX = home.x - config.walkEdgeInsetPx;
      expect(returning).toMatchObject({
        x: dropped.x,
        y: dropped.y,
        phase: "hopping",
        hop: { toX: landingX, toY: viewport.height, toPerchId: "bottom" },
      });
      expect(L.getHomeX(roam)).toBe(home.x);
      for (let i = 0; i < 10 && returning.phase === "hopping"; i += 1) {
        returning = L.stepWanderState(
          returning,
          100,
          bounds,
          config,
          () => 0.5,
          roam,
        );
      }
      expect(returning).toMatchObject({
        phase: "paused",
        x: landingX,
        targetX: home.x,
        perchId: "bottom",
        hop: null,
      });
      for (let i = 0; i < 30 && returning.x < home.x; i += 1) {
        returning = L.stepWanderState(
          returning,
          16,
          bounds,
          config,
          () => 0.5,
          roam,
        );
        expect(returning.phase).toBe("paused");
        expect(returning.x).toBeLessThanOrEqual(home.x);
      }
      expect(returning).toMatchObject({ phase: "paused", x: home.x });
      expect(L.isAtHome(returning, roam, config)).toBe(true);
      expect(
        L.returnShirubeHome({ ...dropped, x: home.x }, roam, config),
      ).toMatchObject({
        phase: "hopping",
        facing: "left",
        hop: { toX: landingX },
      });
    },
  );

  it("ドロップを表示範囲内に収め、右下のボタンを避ける", () => {
    const size = getDefaultActorSize(true);
    const viewport = { left: 0, top: 0, right: 390, bottom: 844 };
    const point = { x: 450, top: 900 };
    const clamped = placeDroppedShirube(point, size, viewport, []);
    expect(clamped).toEqual({ x: 349, top: 760 });
    const button = { left: 310, top: 790, right: 390, bottom: 844 };
    expect(placeDroppedShirube(point, size, viewport, [button])).toEqual({
      x: 349,
      top: 706,
    });
  });
});
