import { join, resolve } from "node:path";
import { chromium } from "playwright-core";

const PROJECT_ROOT = resolve(import.meta.dirname, "..");
const CAPTURES_OUT = join(PROJECT_ROOT, "public", "captures");
const CHROME_PATH = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";

async function main() {
  const browser = await chromium.launch({
    executablePath: CHROME_PATH,
    headless: true,
  });
  try {
    // Use 1040x730 viewport @ 2x so the export card fills our Act 4 BrowserFrame crisply with zero void!
    const ctx = await browser.newContext({
      viewport: { width: 1040, height: 730 },
      deviceScaleFactor: 2,
    });
    const page = await ctx.newPage();
    await page.addInitScript(() => {
      try {
        localStorage.setItem("b50_studio_onboarding_seen_v1", "1");
        localStorage.setItem("b50_studio_tour_seen_v1", "1");
      } catch {}
    });
    // Use production web mode so local D:\ paths NEVER appear and Windows .exe download card shows!
    await page.goto("https://b50.bakapiano.com/", { waitUntil: "networkidle" });
    await page.waitForTimeout(1400);

    // Dismiss onboarding if shown
    const offlineBtn = page.getByRole("button", { name: /离线使用|使用示例数据/ }).first();
    if (await offlineBtn.isVisible().catch(() => false)) {
      await offlineBtn.click();
      await page.waitForTimeout(600);
    }
    const skipTour = page.getByRole("button", { name: /跳过/ }).first();
    if (await skipTour.isVisible().catch(() => false)) {
      await skipTour.click();
      await page.waitForTimeout(400);
    }

    // Click "导出视频"
    await page.getByRole("button", { name: /导出视频/ }).first().click();
    await page.waitForTimeout(800);

    // 1. GitHub tab
    await page.getByRole("button", { name: /^GitHub$/i }).first().click();
    await page.waitForTimeout(450);
    await page.screenshot({ path: join(CAPTURES_OUT, "export-github.png") });
    console.log("[ExportTabs] Saved export-github.png");

    // 2. Local / Desktop (.exe) tab
    await page.getByRole("button", { name: /本地渲染/ }).first().click();
    await page.waitForTimeout(450);
    await page.screenshot({ path: join(CAPTURES_OUT, "export-desktop.png") });
    console.log("[ExportTabs] Saved export-desktop.png");

    // 3. Cloud Render tab
    await page.getByRole("button", { name: /云端渲染/ }).first().click();
    await page.waitForTimeout(450);
    await page.screenshot({ path: join(CAPTURES_OUT, "export-cloud.png") });
    console.log("[ExportTabs] Saved export-cloud.png");

    await ctx.close();
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
