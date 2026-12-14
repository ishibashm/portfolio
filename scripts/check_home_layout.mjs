#!/usr/bin/env node
/**
 * ホームの表示崩れを機械で見る（2026-12-13）。
 *
 *   node scripts/check_home_layout.mjs [URL]   # 既定 http://localhost:3200/
 *
 * 幅 320 / 390 / 640 / 767 / 768 / 1024 / 1280 / 1366 / 1440 / 1700 / 1920 × 明暗で頁を開き、次を数える。
 * 1 つでも見つかれば終了コード 1。
 *
 * - 頁の横スクロール（scrollWidth > clientWidth）
 * - 縦書きになった要素（writing-mode が horizontal-tb 以外）
 * - 1 文字ずつ縦に並んだ要素：字が 3 字以上あるのに、幅が 1.6 字ぶん未満で
 *   高さが 3 行ぶんを超える（列幅が潰れたとき。2026-12-13 に 9 星の一覧の
 *   星名と「東に回座」がこうなった）
 * - 見張る区画（今日の要点・天気と方位・恋愛の目安）の枠からはみ出した要素
 *   （横に送る器・はみ出しを隠す器の中と、閉じた details の中は除く）
 * - 恋愛の目安の星図が帯になっていない（高さ 200px 超）
 * - 9 星の円盤の大きさがそろっていない（1 つだけ巨大になった）
 *
 * 加えて（2026-12-13、羅針盤コックピット／ミニ方位盤）
 *
 * - (a) 320・390 のミニ方位盤のマスで、字の省略（…）・はみ出し・途中の改行
 *   が無いこと（各行 [data-mini-line] が 1 行に収まる）
 * - (b) 右下のしるべの絵が、注記（[data-shirube-avoid] の中の文字）に
 *   重ならないこと
 * - (c) 起点の切り替え（東京 → 大阪、スマホは東京 → 福岡）で、中央の都市名・
 *   8 方位の最寄りの街・リンクの起点が実際に変わること
 * - (e) 2 列のとき、左右の列の最後のパネルの下端の差が 150px 以内である
 *   こと（起点が東京以外でも測る）。長い表をたたまずに左列へ置いたとき、
 *   右列の下が 1440px で約 1,200px 空いた（2026-12-14）。差は毎回印字する
 * - (f) たたんだ表が HTML に残り、キーボード（Enter）で開けること
 * - (g) 768px 未満で、見出し（h1）が細く折れていないこと（4 行以上、または
 *   札の幅の 8 割未満で折り返し）と、見出しと札の左右の余白がそろうこと。
 *   390px で 1 行 2 文字に折れていたのに、上の検査は素通りしていた
 * - (h) 指標の観測日・観測月が省略されていないこと（全幅）
 * - (i) 「今日の吉方位と時間」の札の中で右側が空いていないこと（2 列のとき）。
 *   折りたたみを全部開いても枠からはみ出さないこと
 * - (d) スマホ幅でマスを押すと、詳細カードと aria-pressed が切り替わること
 *
 * playwright（devDependencies）を使う。ブラウザは手元の Edge、無ければ Chrome。
 */
import { chromium } from "playwright";

const url = process.argv[2] ?? "http://localhost:3200/";
const WIDTHS = [320, 390, 640, 767, 768, 1024, 1280, 1366, 1440, 1700, 1920];
/** 左右の列の最後のパネルの下端の差（px）。既定表示でここまで。 */
const MAX_COLUMN_GAP = 150;
const SCHEMES = ["light", "dark"];
const WATCHED = [
  "#today-tiles",
  "#today-decisions",
  'section[aria-labelledby="today-overview-heading"]',
  'section[aria-labelledby="today-love-heading"]',
  'section[aria-labelledby="today-hours-heading"]',
];

async function launch() {
  for (const channel of ["msedge", "chrome", undefined]) {
    try {
      return await chromium.launch(channel ? { channel } : {});
    } catch {
      // 次の候補へ
    }
  }
  throw new Error("ブラウザを起動できませんでした");
}

function inspect(watched) {
  const de = document.documentElement;
  const problems = [];
  const describe = (e) =>
    `${e.tagName.toLowerCase()}「${(e.textContent ?? "").trim().slice(0, 16)}」`;

  // 横に送る器（.overflow-x-auto）や、はみ出しを隠す器（truncate など）の
  // 中は、画面では切れて見えないので数えない。
  const clipped = (e, root) => {
    for (let a = e.parentElement; a && a !== root; a = a.parentElement) {
      if (getComputedStyle(a).overflowX !== "visible") return true;
    }
    return false;
  };

  if (de.scrollWidth > de.clientWidth + 1)
    problems.push(
      `頁が横にスクロールする（${de.scrollWidth} > ${de.clientWidth}）`,
    );

  for (const selector of watched) {
    const root = document.querySelector(selector);
    if (!root) {
      problems.push(`区画が無い：${selector}`);
      continue;
    }
    const box = root.getBoundingClientRect();
    for (const e of root.querySelectorAll("*")) {
      if (e.closest("details:not([open]) > :not(summary)")) continue;
      // 当たり判定だけの透明な安全域は、見た目のはみ出しではない。
      if (e.getAttribute("aria-hidden") === "true") continue;
      const r = e.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      const cs = getComputedStyle(e);
      if (cs.writingMode !== "horizontal-tb")
        problems.push(`縦書き：${describe(e)}（${selector}）`);
      const text = (e.textContent ?? "").trim();
      const fontSize = parseFloat(cs.fontSize) || 12;
      const lineHeight = parseFloat(cs.lineHeight) || fontSize * 1.4;
      const ownText = [...e.childNodes].some(
        (n) => n.nodeType === 3 && (n.textContent ?? "").trim().length > 0,
      );
      if (
        ownText &&
        text.length >= 3 &&
        r.width < fontSize * 1.6 &&
        r.height > lineHeight * 3
      )
        problems.push(
          `1 文字ずつ縦に並んでいる：${describe(e)}（幅 ${Math.round(r.width)}px・高さ ${Math.round(r.height)}px）`,
        );
      if (clipped(e, root)) continue;
      if (r.right > box.right + 1 || r.left < box.left - 1)
        problems.push(`枠からはみ出し：${describe(e)}（${selector}）`);
    }
  }

  const love = document.querySelector(
    'section[aria-labelledby="today-love-heading"]',
  );
  if (love) {
    const img = love.querySelector("img");
    if (img && img.getBoundingClientRect().height > 200)
      problems.push(
        `星図が帯になっていない（高さ ${Math.round(img.getBoundingClientRect().height)}px）`,
      );
    const sizes = [
      ...love.querySelectorAll('svg[viewBox="-18 -18 36 36"]'),
    ].map((s) => Math.round(s.getBoundingClientRect().width));
    if (sizes.length && Math.max(...sizes) - Math.min(...sizes) > 1)
      problems.push(`円盤の大きさがそろっていない（${sizes.join("/")}px）`);
  }
  return [...new Set(problems)];
}

/** 独立列・スマホ順・8 指標・方位札の下の空白を測る。 */
function inspectDashboard() {
  const problems = [];
  const directionPanel = document.querySelector(
    '[data-home-panel="direction"]',
  );
  const directionBoard = document.querySelector(
    '[aria-labelledby="today-geo-heading"]',
  );
  const decisionPanel = document.querySelector('[data-home-panel="decision"]');
  if (!directionPanel || !decisionPanel) return ["左右のホームパネルが無い"];
  const twoColumns =
    directionPanel.getBoundingClientRect().right <=
    decisionPanel.getBoundingClientRect().left;
  if (innerWidth >= 1280 && !twoColumns) problems.push("2 列になっていない");
  if (twoColumns && directionBoard) {
    const panel = directionPanel.getBoundingClientRect();
    const board = directionBoard.getBoundingClientRect();
    const blank = Math.round(panel.bottom - board.bottom);
    if (blank > 80) problems.push(`方位リンク下の空白が大きい（${blank}px）`);
    const left = directionPanel.closest('[data-home-column="left"]');
    const right = decisionPanel.closest('[data-home-column="right"]');
    if (
      !left ||
      !right ||
      Math.abs(
        left.getBoundingClientRect().top - right.getBoundingClientRect().top,
      ) > 1
    )
      problems.push("PC の左右列の上端がそろっていない");
  }
  if (!twoColumns) {
    const selectors = [
      "#today-tiles",
      "#today-overview-heading",
      "#today-love-heading",
      "#today-decisions",
    ];
    const tops = selectors.map(
      (selector) =>
        document.querySelector(selector)?.getBoundingClientRect().top ?? -1,
    );
    if (
      tops.some((top) => top < 0) ||
      tops.some((top, i) => i > 0 && top <= tops[i - 1])
    )
      problems.push(
        `スマホ順が方位→天気→恋愛→指標ではない（${tops.join("/")}）`,
      );
  }
  const range = document.querySelector('[aria-label="一覧の表示期間"]');
  const indicatorCount =
    range?.parentElement?.nextElementSibling?.querySelectorAll(
      ":scope > button",
    ).length;
  if (indicatorCount !== 8)
    problems.push(`指標が 8 個ではない（${indicatorCount ?? 0}個）`);
  return problems;
}

/** (g) 狭い幅の見出しの折れ方と、左右の余白。 */
function inspectNarrowHeading() {
  if (innerWidth >= 768) return [];
  const problems = [];
  const h1 = document.querySelector("h1");
  const header = h1?.closest("header");
  if (!h1 || !header) return ["見出し（h1）が無い"];
  const range = document.createRange();
  range.selectNodeContents(h1);
  const lines = new Set(
    [...range.getClientRects()]
      .filter((r) => r.width > 0)
      .map((r) => Math.round(r.top)),
  ).size;
  const width = h1.getBoundingClientRect().width;
  const cs = getComputedStyle(header);
  const inner =
    header.clientWidth -
    parseFloat(cs.paddingLeft) -
    parseFloat(cs.paddingRight);
  if (lines > 3 || (lines > 1 && width < inner * 0.8))
    problems.push(
      `見出しが細く折れている（${lines} 行・幅 ${Math.round(width)}px／${Math.round(inner)}px）`,
    );
  for (const [name, e] of [
    ["見出し", header],
    ["札", document.querySelector("[data-home-column]")],
  ]) {
    const r = e.getBoundingClientRect();
    const right = document.documentElement.clientWidth - r.right;
    if (Math.abs(r.left - right) > 2)
      problems.push(
        `${name}の左右の余白がそろっていない（左 ${Math.round(r.left)}px・右 ${Math.round(right)}px）`,
      );
  }
  return problems;
}

/** (h) 指標の観測日・観測月の省略。 */
function inspectObserved() {
  const spans = [
    ...document.querySelectorAll("#today-decisions button span"),
  ].filter(
    (e) =>
      !e.children.length && /^観測[月 ]/.test((e.textContent ?? "").trim()),
  );
  if (!spans.length) return ["指標の観測日が見つからない"];
  // scrollWidth は整数に丸まり、1px 未満の差で「…」になるのを見落とす。
  // 文字そのものの幅と比べる。
  return spans.flatMap((e) => {
    const range = document.createRange();
    range.selectNodeContents(e);
    const text = range.getBoundingClientRect().width;
    const box = e.getBoundingClientRect();
    const cut = text > box.width + 0.05;
    const out =
      box.right > e.closest("button").getBoundingClientRect().right + 0.5;
    return cut || out
      ? [
          `観測日が省略されている：「${e.textContent.trim()}」（枠 ${box.width.toFixed(1)}px・字 ${text.toFixed(1)}px）`,
        ]
      : [];
  });
}

/** (i) 今の刻の札の中の右側の空き。たたんだ状態で、2 列のときに見る。 */
function inspectHoursFill() {
  const card = document.querySelector(
    'section[aria-labelledby="today-hours-heading"]',
  );
  const column = card?.closest("[data-home-column]");
  if (!card || !column) return ["今の刻の札が無い"];
  if (column.getBoundingClientRect().left < innerWidth / 2) return [];
  const cs = getComputedStyle(card);
  const box = card.getBoundingClientRect();
  const left = box.left + parseFloat(cs.paddingLeft);
  const right = box.right - parseFloat(cs.paddingRight);
  const board = card.querySelector('[role="img"]').getBoundingClientRect();
  const details = card.querySelector("details").getBoundingClientRect();
  const problems = [];
  if (right - board.right > 24)
    problems.push(
      `今の刻の札の右側が空いている（盤の右 ${Math.round(right - board.right)}px）`,
    );
  if (details.width < (right - left) * 0.95)
    problems.push("時間帯の折りたたみが札の横幅いっぱいでない");
  return problems;
}

/** (e) 左右の列の最後のパネルの下端の差（左 − 右）。1 列なら null。 */
function measureColumnGap() {
  const [left, right] = ["left", "right"].map((side) =>
    document.querySelector(`[data-home-column="${side}"]`),
  );
  if (!left || !right) return null;
  if (left.getBoundingClientRect().right > right.getBoundingClientRect().left)
    return null;
  // 列の器ではなくパネルそのものの下端を見る（器の引き伸ばしや余白で
  // そろえたことにしない）
  const bottom = (column) =>
    column.lastElementChild?.getBoundingClientRect().bottom ?? 0;
  return Math.round(bottom(left) - bottom(right));
}

const gapText = (gap) =>
  gap === null ? "1 列" : `左右の下端の差 ${gap > 0 ? "+" : ""}${gap}px`;

function gapProblems(gap) {
  return gap !== null && Math.abs(gap) > MAX_COLUMN_GAP
    ? [`${gap > 0 ? "右" : "左"}列の下が空いている（${Math.abs(gap)}px）`]
    : [];
}

/** (a) ミニ方位盤の各行が 1 行に収まり、省略もはみ出しも無いか。 */
function inspectMiniCells() {
  const problems = [];
  for (const line of document.querySelectorAll("[data-mini-line]")) {
    const r = line.getBoundingClientRect();
    if (r.width === 0) continue;
    const text = (line.textContent ?? "").trim();
    const cell = line.closest("[data-mini-cell]");
    const tag = `${cell?.getAttribute("data-mini-cell") ?? "?"}「${text}」`;
    if (text.includes("…") || text.includes("..."))
      problems.push(`ミニ方位盤の字が省略されている：${tag}`);
    if (line.scrollWidth > line.clientWidth + 1)
      problems.push(`ミニ方位盤の字がはみ出している：${tag}`);
    if (cell) {
      const c = cell.getBoundingClientRect();
      if (r.left < c.left - 0.5 || r.right > c.right + 0.5)
        problems.push(`ミニ方位盤の字がマスの外に出ている：${tag}`);
    }
    // 行の数：上下に重ならない矩形が出てきたら次の行（札のように上端が
    // ずれているだけの同じ行は数えない）
    const range = document.createRange();
    range.selectNodeContents(line);
    const rects = [...range.getClientRects()]
      .filter((x) => x.width > 0)
      .sort((x, y) => x.top - y.top);
    let lines = 0;
    let bottom = -Infinity;
    for (const x of rects) {
      if (x.top >= bottom - 1) {
        lines += 1;
        bottom = x.bottom;
      } else bottom = Math.max(bottom, x.bottom);
    }
    if (lines > 1) problems.push(`ミニ方位盤の字が途中で改行している：${tag}`);
  }
  return problems;
}

/** (a') スマホの詳細カードで、最後の行が 1 字だけになる改行（「円」だけ次の行など）。 */
function inspectOrphans() {
  const problems = [];
  const card = document.querySelector(
    'section[aria-labelledby="mobile-compass-detail"]',
  );
  if (!card) return problems;
  for (const el of card.querySelectorAll("*")) {
    const own = [...el.childNodes].filter(
      (n) => n.nodeType === 3 && (n.textContent ?? "").trim().length > 0,
    );
    if (!own.length) continue;
    const range = document.createRange();
    range.selectNodeContents(el);
    const rects = [...range.getClientRects()].filter((r) => r.width > 0);
    if (rects.length < 2) continue;
    const tops = [...new Set(rects.map((r) => Math.round(r.top)))];
    if (tops.length < 2) continue;
    const lastTop = Math.max(...tops);
    const lastWidth = rects
      .filter((r) => Math.round(r.top) === lastTop)
      .reduce((w, r) => w + r.width, 0);
    const fontSize = parseFloat(getComputedStyle(el).fontSize) || 12;
    if (lastWidth < fontSize * 1.6)
      problems.push(
        `詳細カードで 1 字だけ改行している：「${(el.textContent ?? "").trim().slice(0, 20)}」`,
      );
  }
  return problems;
}

/** (b) しるべの絵と、注記・要点の段落の重なり。 */
function inspectShirubeOverlap() {
  const sprites = [
    ...document.querySelectorAll(
      ".shirube-wander-stage img, .shirube-wander-stage svg",
    ),
  ]
    .filter((e) => {
      const stage = e.closest(".shirube-wander-stage");
      const actor = stage?.querySelector(".shirube-wander-actor");
      const cs = actor ? getComputedStyle(actor) : null;
      return cs?.visibility !== "hidden" && Number(cs?.opacity ?? 1) > 0.01;
    })
    .map((e) => e.getBoundingClientRect())
    .filter((r) => r.width > 4 && r.height > 4);
  // 文字を直接持つ要素だけを比べる（器の矩形は文字の無い余白も含むため）
  const roots = [...document.querySelectorAll("[data-shirube-avoid]")];
  const texts = [
    ...new Set(roots.flatMap((r) => [r, ...r.querySelectorAll("*")])),
  ].filter((e) =>
    [...e.childNodes].some(
      (n) => n.nodeType === 3 && (n.textContent ?? "").trim().length > 0,
    ),
  );
  const problems = [];
  for (const t of texts) {
    const a = t.getBoundingClientRect();
    if (a.width === 0 || a.bottom < 0 || a.top > innerHeight) continue;
    for (const b of sprites) {
      const overlapX = Math.min(a.right, b.right) - Math.max(a.left, b.left);
      const overlapY = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
      // 8px 未満のかすり（頭の上の余白）は数えない。床の計算（shirubePerch）と同じ基準
      if (overlapX > 2 && overlapY >= 8) {
        problems.push(
          `しるべが文字に重なっている：「${(t.textContent ?? "").trim().slice(0, 20)}」`,
        );
        break;
      }
    }
  }
  return problems;
}

function snapshotCompass() {
  const pc = [...document.querySelectorAll("[data-compass-cell]")];
  const mini = [...document.querySelectorAll("[data-mini-cell]")];
  return {
    center:
      document.querySelector("[data-center-name]")?.textContent?.trim() ?? "",
    miniCenter:
      document
        .querySelector('[data-mini-cell="CENTER"] [data-mini-line]')
        ?.textContent?.trim() ?? "",
    names: pc.map((e) => e.getAttribute("aria-label") ?? ""),
    miniNames: mini.map((e) => e.getAttribute("aria-label") ?? ""),
    hrefs: pc.map((e) => e.getAttribute("href") ?? ""),
  };
}

const browser = await launch();
let failed = 0;
for (const width of WIDTHS) {
  for (const colorScheme of SCHEMES) {
    const context = await browser.newContext({
      viewport: { width, height: 900 },
      colorScheme,
    });
    const page = await context.newPage();
    await page.goto(url, { waitUntil: "load", timeout: 120_000 });
    // 後から流れてくる札（Suspense）を待つ
    await page.waitForTimeout(2500);
    const problems = await page.evaluate(inspect, WATCHED);
    problems.push(...(await page.evaluate(inspectDashboard)));
    const gap = await page.evaluate(measureColumnGap);
    problems.push(...gapProblems(gap));
    problems.push(...(await page.evaluate(inspectNarrowHeading)));
    problems.push(...(await page.evaluate(inspectObserved)));
    problems.push(...(await page.evaluate(inspectHoursFill)));
    if (width <= 390) {
      problems.push(...(await page.evaluate(inspectMiniCells)));
      problems.push(...(await page.evaluate(inspectOrphans)));
    }
    // しるべは歩くので、少し待って 2 回見る
    problems.push(...(await page.evaluate(inspectShirubeOverlap)));
    await page.waitForTimeout(1500);
    problems.push(...(await page.evaluate(inspectShirubeOverlap)));
    const tag = `${width}px ${colorScheme === "dark" ? "暗" : "明"}`;
    if (problems.length) {
      failed += problems.length;
      console.log(`✗ ${tag}（${gapText(gap)}）：${problems.length} 件`);
      for (const p of problems.slice(0, 10)) console.log(`    ${p}`);
    } else {
      console.log(`✓ ${tag}（${gapText(gap)}）`);
    }
    await context.close();
  }
}
/** (c)(d) 起点の切り替えと、ミニ方位盤のタップ。 */
async function interactionChecks() {
  const problems = [];
  // PC：見出しの起点の選択欄で 東京 → 大阪
  {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
    });
    const page = await context.newPage();
    await page.goto(new URL("/?from=tokyo", url).href, {
      waitUntil: "load",
      timeout: 120_000,
    });
    await page.waitForTimeout(1500);
    const before = await page.evaluate(snapshotCompass);
    await Promise.all([
      page.waitForURL(/from=osaka/, { timeout: 120_000 }),
      page.selectOption("#origin-picker-header", "osaka"),
    ]);
    await page.waitForLoadState("load");
    await page.waitForTimeout(1500);
    const after = await page.evaluate(snapshotCompass);
    if (before.center === after.center || !after.center.includes("大阪"))
      problems.push(
        `起点を大阪にしても中央の都市名が変わらない（${before.center} → ${after.center}）`,
      );
    if (JSON.stringify(before.names) === JSON.stringify(after.names))
      problems.push("起点を大阪にしても 8 方位の街が変わらない");
    if (
      !after.hrefs.length ||
      !after.hrefs.every((h) => /baseLat=34\./.test(h))
    )
      problems.push("起点を大阪にしても街を探すリンクの起点が変わらない");
    await context.close();
  }
  // スマホ：要点の帯の起点で 東京 → 福岡、マスのタップ
  {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
    });
    const page = await context.newPage();
    await page.goto(new URL("/?from=tokyo", url).href, {
      waitUntil: "load",
      timeout: 120_000,
    });
    await page.waitForTimeout(1500);
    const before = await page.evaluate(snapshotCompass);
    const target = await page.evaluate(() => {
      const b = [...document.querySelectorAll("button[data-mini-cell]")].find(
        (e) => e.getAttribute("aria-pressed") !== "true",
      );
      return b?.getAttribute("data-mini-cell") ?? null;
    });
    if (!target) problems.push("ミニ方位盤に押せるマスが無い");
    else {
      await page.tap(`button[data-mini-cell="${target}"]`);
      const state = await page.evaluate((dir) => {
        const b = document.querySelector(`button[data-mini-cell="${dir}"]`);
        return {
          pressed: b?.getAttribute("aria-pressed"),
          heading:
            document.querySelector("#mobile-compass-detail")?.textContent ?? "",
          label: (b?.querySelector("[data-mini-line]")?.textContent ?? "")
            .replace(/[避吉]/g, "")
            .trim(),
        };
      }, target);
      if (state.pressed !== "true")
        problems.push(`マス ${target} を押しても aria-pressed が立たない`);
      if (!state.heading.includes(state.label))
        problems.push(
          `マス ${target} を押しても詳細カードが切り替わらない（${state.heading}）`,
        );
    }
    await Promise.all([
      page.waitForURL(/from=fukuoka/, { timeout: 120_000 }),
      page.selectOption("#origin-picker-tiles", "fukuoka"),
    ]);
    await page.waitForLoadState("load");
    await page.waitForTimeout(1500);
    const after = await page.evaluate(snapshotCompass);
    if (!after.miniCenter.includes("福岡"))
      problems.push(
        `スマホで起点を福岡にしても中央の都市名が変わらない（${before.miniCenter} → ${after.miniCenter}）`,
      );
    if (JSON.stringify(before.miniNames) === JSON.stringify(after.miniNames))
      problems.push("スマホで起点を福岡にしても 8 方位の街が変わらない");
    await context.close();
  }
  // PC：期間・指標切替、詳細展開、未登録表示でも空白が戻らない。
  {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      colorScheme: "dark",
    });
    const page = await context.newPage();
    await page.goto(new URL("/?from=tokyo", url).href, {
      waitUntil: "load",
      timeout: 120_000,
    });
    await page.waitForTimeout(2500);
    const rangeButtons = page.locator(
      '#today-decisions [aria-label="一覧の表示期間"] button',
    );
    await rangeButtons.nth(0).click();
    if ((await rangeButtons.nth(0).getAttribute("aria-pressed")) !== "true")
      problems.push("表示期間を切り替えても aria-pressed が変わらない");
    const indicatorButtons = page.locator(
      '#today-decisions div:has(> [aria-label="一覧の表示期間"]) + div > button',
    );
    await indicatorButtons.nth(1).click();
    if ((await indicatorButtons.nth(1).getAttribute("aria-pressed")) !== "true")
      problems.push("指標を切り替えても詳細が切り替わらない");
    await page
      .locator("summary", { hasText: "全国の天気の地図を開く" })
      .click();
    await page
      .locator("summary", {
        hasText: "本命星別の今の刻と、十二支の時間帯を見る",
      })
      .click();
    const expanded = await page.evaluate(() => {
      const panel = document
        .querySelector('[data-home-panel="direction"]')
        ?.getBoundingClientRect();
      const board = document
        .querySelector('[aria-labelledby="today-geo-heading"]')
        ?.getBoundingClientRect();
      return {
        blank: panel && board ? Math.round(panel.bottom - board.bottom) : 9999,
        overflow:
          document.documentElement.scrollWidth -
          document.documentElement.clientWidth,
        registrationLink: [...document.querySelectorAll("a")].some((a) =>
          a.textContent?.includes("生年月日を登録して吉方位を出す"),
        ),
      };
    });
    if (expanded.blank > 80)
      problems.push(`詳細展開後に方位下の空白が戻る（${expanded.blank}px）`);
    if (expanded.overflow > 1)
      problems.push(`詳細展開後に横スクロールする（${expanded.overflow}px）`);
    if (!expanded.registrationLink)
      problems.push("未登録時の生年月日登録リンクが見えない");
    await context.close();
  }
  return problems;
}

/** (e) 起点が東京以外のときの下端の差と、(f) たたんだ表をキーで開けること。 */
for (const slug of ["sapporo", "osaka", "naha"]) {
  for (const width of [1280, 1440, 1920]) {
    const page = await browser.newPage({ viewport: { width, height: 900 } });
    await page.goto(new URL(`/?from=${slug}`, url).href, {
      waitUntil: "load",
      timeout: 120_000,
    });
    await page.waitForTimeout(2500);
    const gap = await page.evaluate(measureColumnGap);
    const problems = gapProblems(gap);
    failed += problems.length;
    console.log(
      `${problems.length ? "✗" : "✓"} 起点 ${slug} ${width}px（${gapText(gap)}）`,
    );
    await page.close();
  }
}
for (const width of [390, 1440]) {
  const page = await browser.newPage({ viewport: { width, height: 900 } });
  await page.goto(url, { waitUntil: "load", timeout: 120_000 });
  await page.waitForTimeout(2500);
  for (const text of [
    "本命星別の今日の吉方位と天気を開く",
    "10都市の表を開く",
  ]) {
    const summary = page.locator("summary", { hasText: text });
    const details = summary.locator("xpath=..");
    const rows = await details.locator("tbody tr").count();
    await summary.focus();
    await page.keyboard.press("Enter");
    const open = await details.evaluate((e) => e.open);
    const overflow = await page.evaluate(
      () =>
        document.documentElement.scrollWidth -
        document.documentElement.clientWidth,
    );
    const ok = rows > 0 && open && overflow <= 1;
    if (!ok) failed += 1;
    console.log(
      `${ok ? "✓" : "✗"} ${width}px「${text}」をキーで開く（行 ${rows}・はみ出し ${overflow}px）`,
    );
  }
  await page.close();
}

/** (i) 今の刻の折りたたみを、中の星の表まで開いても崩れないこと。 */
for (const width of [320, 390, 768, 1280, 1440, 1920]) {
  const page = await browser.newPage({ viewport: { width, height: 900 } });
  await page.goto(url, { waitUntil: "load", timeout: 120_000 });
  await page.waitForTimeout(2500);
  const selector = 'section[aria-labelledby="today-hours-heading"]';
  await page.evaluate((sel) => {
    const card = document.querySelector(sel);
    card.querySelector("details").open = true;
    card.querySelector('details[name="home-honmei-hours"]').open = true;
  }, selector);
  const problems = await page.evaluate(inspect, [selector]);
  failed += problems.length;
  console.log(
    `${problems.length ? "✗" : "✓"} ${width}px 時間帯の折りたたみを開いた状態`,
  );
  for (const p of problems.slice(0, 10)) console.log(`    ${p}`);
  await page.close();
}

const interaction = await interactionChecks();
if (interaction.length) {
  failed += interaction.length;
  console.log(`✗ 起点の切り替え・マスのタップ：${interaction.length} 件`);
  for (const p of interaction) console.log(`    ${p}`);
} else {
  console.log("✓ 起点の切り替え（東京→大阪・東京→福岡）とマスのタップ");
}

await browser.close();
if (failed) {
  console.log(`崩れ ${failed} 件`);
  process.exit(1);
}
console.log("崩れは見つかりませんでした");
