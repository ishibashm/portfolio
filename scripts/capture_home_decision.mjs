#!/usr/bin/env node
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";

const baseUrl = process.argv[2] ?? "http://localhost:3200/";
const stage = process.argv[3] ?? "after";
const output = new URL("../docs/screenshots/home-layout/", import.meta.url);
await mkdir(output, { recursive: true });

async function launch() {
  for (const channel of ["msedge", "chrome", undefined]) {
    try {
      return await chromium.launch(channel ? { channel } : {});
    } catch {
      // 次のローカルブラウザを試す。
    }
  }
  throw new Error("ブラウザを起動できませんでした");
}

const browser = await launch();
for (const { width, height, colorScheme, name } of [
  { width: 320, height: 900, colorScheme: "light", name: "320-light" },
  { width: 390, height: 900, colorScheme: "dark", name: "390-dark" },
  { width: 768, height: 1000, colorScheme: "light", name: "768-light" },
  { width: 1440, height: 1000, colorScheme: "dark", name: "1440-dark" },
  { width: 1920, height: 1080, colorScheme: "light", name: "1920-light" },
]) {
  const context = await browser.newContext({
    viewport: { width, height },
    colorScheme,
    deviceScaleFactor: 1,
  });
  const page = await context.newPage();
  const started = Date.now();
  const response = await page.goto(baseUrl, {
    waitUntil: "load",
    timeout: 120_000,
  });
  await page.waitForSelector("[data-home-dashboard]", {
    timeout: 120_000,
  });
  await page.waitForTimeout(3000);
  // 修正前の同一行グリッドを、同じ DOM と幅で再構成して空白量を比較する。
  // PC だけで使う。実際の修正前画像は home-decision/ に保存済み。
  if (stage === "before-reconstructed" && width >= 1024) {
    await page.evaluate(() => {
      const dashboard = document.querySelector("[data-home-dashboard]");
      const directionPanel = document.querySelector(
        '[data-home-panel="direction"]',
      );
      const decisionPanel = document.querySelector(
        '[data-home-panel="decision"]',
      );
      const directionGrid = directionPanel?.querySelector(":scope > div.grid");
      const decisionContent = decisionPanel?.querySelector("#today-when");
      if (!dashboard || !directionPanel || !directionGrid || !decisionContent)
        return;
      directionGrid.append(decisionContent);
      directionGrid.style.gridTemplateColumns =
        "minmax(0, 58fr) minmax(0, 42fr)";
      dashboard.replaceChildren(directionPanel);
    });
  }
  const metrics = await page.evaluate(() => {
    const dashboard = document.querySelector("[data-home-dashboard]");
    const directionPanel = document.querySelector(
      '[data-home-panel="direction"]',
    );
    const directionBoard = document.querySelector(
      '[aria-labelledby="today-geo-heading"]',
    );
    const decisionPanel = document.querySelector(
      '[data-home-panel="decision"]',
    );
    const left = document.querySelector('[data-home-column="left"]');
    const right = document.querySelector('[data-home-column="right"]');
    const range = document.querySelector('[aria-label="一覧の表示期間"]');
    const grid = range?.parentElement?.nextElementSibling;
    const nav = performance.getEntriesByType("navigation")[0];
    const rect = (element) => element?.getBoundingClientRect();
    const panelRect = rect(directionPanel);
    const boardRect = rect(directionBoard);
    return {
      status: document.readyState,
      pageWidth: document.documentElement.clientWidth,
      scrollWidth: document.documentElement.scrollWidth,
      itemCount: grid?.querySelectorAll(":scope > button").length ?? 0,
      dashboardTop: Math.round(rect(dashboard)?.top ?? 0),
      leftHeight: Math.round(rect(left)?.height ?? 0),
      rightHeight: Math.round(rect(right)?.height ?? 0),
      directionPanelHeight: Math.round(panelRect?.height ?? 0),
      decisionPanelHeight: Math.round(rect(decisionPanel)?.height ?? 0),
      blankBelowDirection:
        panelRect && boardRect
          ? Math.round(panelRect.bottom - boardRect.bottom)
          : 0,
      headingOrder: [...dashboard.querySelectorAll("h2, h3")]
        .map((element) => element.textContent.trim())
        .filter(Boolean),
      domContentLoaded: nav ? Math.round(nav.domContentLoadedEventEnd) : null,
      load: nav ? Math.round(nav.loadEventEnd) : null,
    };
  });
  await page.locator("[data-home-dashboard]").screenshot({
    path: new URL(`${stage}-${name}.png`, output).pathname.slice(1),
  });
  console.log(
    JSON.stringify({
      name,
      http: response?.status() ?? null,
      wallMs: Date.now() - started,
      ...metrics,
    }),
  );
  await context.close();
}
await browser.close();
