import { webkit } from "playwright";
import { mkdirSync } from "fs";

const outDir = process.argv[2] || "/workspace/weather-map";
const base = process.argv[3] || "https://cloud-palette.com/";
const prefix = process.argv[4] || "before";
mkdirSync(outDir, { recursive: true });

const shots = [
  { name: "desktop", width: 1280, height: 900 },
  { name: "mobile", width: 390, height: 844 },
];

const browser = await webkit.launch();
for (const theme of ["light", "dark"]) {
  for (const vp of shots) {
    const context = await browser.newContext({
      viewport: { width: vp.width, height: vp.height },
      deviceScaleFactor: 2,
      colorScheme: theme,
      locale: "ja-JP",
    });
    await context.addInitScript((t) => {
      try { localStorage.setItem("theme", t); } catch {}
    }, theme);
    const page = await context.newPage();
    await page.goto(base, { waitUntil: "networkidle", timeout: 90000 });
    const heading = page.locator("#today-overview-heading");
    await heading.waitFor({ timeout: 45000 });
    const section = heading.locator("xpath=ancestor::section[1]");
    await section.scrollIntoViewIfNeeded();
    // force theme in case storage didn't apply before the inline script
    await page.evaluate((t) => {
      const root = document.documentElement;
      root.classList.toggle("dark", t === "dark");
      root.style.colorScheme = t;
      root.dataset.theme = t;
    }, theme);
    await page.waitForTimeout(600);
    const path = `${outDir}/${prefix}-${vp.name}-${theme}.png`;
    await section.screenshot({ path, animations: "disabled" });
    console.log("wrote", path, "dark?", await page.evaluate(() => document.documentElement.classList.contains("dark")));
    await context.close();
  }
}
await browser.close();
