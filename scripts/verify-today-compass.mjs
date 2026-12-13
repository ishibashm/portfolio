import { chromium } from "playwright";
import { mkdir } from "node:fs/promises";
import path from "node:path";

const outputDir = path.resolve("artifacts/today-compass-b1");
await mkdir(outputDir, { recursive: true });
// 確認先と Chrome の場所は環境ごとに違うので、環境変数で差し替えられるようにする。
const baseUrl = process.env.TODAY_COMPASS_URL ?? "http://localhost:3000";
const browser = await chromium.launch({
  headless: true,
  ...(process.env.CHROME_PATH
    ? { executablePath: process.env.CHROME_PATH }
    : {}),
});
const cases = [
  {
    name: "final-mobile-320-light-bad",
    width: 320,
    height: 1600,
    dark: false,
    state: "bad",
  },
  {
    name: "final-mobile-390-dark-lucky",
    width: 390,
    height: 1600,
    dark: true,
    state: "lucky",
  },
  {
    name: "final-desktop-1440-light-next",
    width: 1440,
    height: 1200,
    dark: false,
    state: "next",
  },
];

const results = [];
for (const item of cases) {
  const page = await browser.newPage({
    viewport: { width: item.width, height: item.height },
    colorScheme: item.dark ? "dark" : "light",
  });
  const errors = [];
  const userConfigRequests = [];
  const userConfigInitiators = [];
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Network.enable");
  cdp.on("Network.requestWillBeSent", (event) => {
    if (!event.request.url.includes("/api/user-config")) return;
    userConfigInitiators.push(
      (event.initiator.stack?.callFrames ?? [])
        .map((frame) => frame.functionName)
        .filter(Boolean)
        .slice(0, 6),
    );
  });
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("request", (request) => {
    if (request.url().includes("/api/user-config")) {
      userConfigRequests.push(request.url());
    }
  });
  await page.goto(`${baseUrl}/houi/today?pref=13&birthYear=1985`, {
    waitUntil: "domcontentloaded",
    timeout: 60_000,
  });
  if (item.dark) {
    await page.evaluate(() => document.documentElement.classList.add("dark"));
  }
  await page.addStyleTag({
    content: "nextjs-portal { display: none !important; }",
  });
  const compass = page.locator(".today-compass");
  await compass.waitFor({ state: "visible", timeout: 60_000 });
  await compass.scrollIntoViewIfNeeded();
  if (item.state === "bad") {
    const bad = compass.locator('g[role="button"][aria-label$="、凶"]').first();
    if (await bad.count()) await bad.click();
  } else if (item.state === "lucky") {
    const lucky = compass
      .locator('g[role="button"][aria-label$="、吉"]')
      .first();
    if (await lucky.count()) {
      await lucky.focus();
      await page.keyboard.press("Enter");
    }
  } else {
    const next = page.getByRole("button", { name: "次の刻を選ぶ" });
    if (await next.isEnabled()) await next.click();
    const neutral = compass
      .locator('g[role="button"][aria-label$="、平"]')
      .first();
    if (await neutral.count()) await neutral.click();
  }
  const metrics = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
    hasCompass: Boolean(document.querySelector(".today-compass svg")),
    tableRows: document.querySelectorAll(
      'section[aria-labelledby="hours-overview-heading"] tbody tr',
    ).length,
    controlSingleLine: [
      ...document.querySelectorAll('[aria-label="刻を選ぶ"] button'),
    ].every((button) => button.scrollHeight <= button.clientHeight),
    devBadgeVisible: [...document.querySelectorAll("nextjs-portal")].some(
      (element) => getComputedStyle(element).display !== "none",
    ),
  }));
  const file = path.join(outputDir, `${item.name}.png`);
  await compass.screenshot({ path: file });
  results.push({
    ...item,
    ...metrics,
    userConfigRequestCount: userConfigRequests.length,
    userConfigInitiators,
    errors,
    file,
  });
  await page.close();
}
await browser.close();
process.stdout.write(`${JSON.stringify(results, null, 2)}\n`);
