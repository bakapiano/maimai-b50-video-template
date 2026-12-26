import { spawn } from "node:child_process";
import { mkdir, rm } from "node:fs/promises";
import { join, resolve } from "node:path";
import { chromium } from "playwright-core";

const PROJECT_ROOT = resolve(import.meta.dirname, "..");
const CAPTURES_OUT = join(PROJECT_ROOT, "public", "captures");
const RAW_DIR = join(PROJECT_ROOT, "work", "raw-captures");
const CHROME_PATH = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";

async function resolveTargetUrl() {
  for (const url of ["http://127.0.0.1:5173/", "https://b50.bakapiano.com/"]) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(3000) });
      if (res.ok) {
        console.log(`[Capture] Using live studio URL: ${url}`);
        return url;
      }
    } catch {
      // try next
    }
  }
  throw new Error("Neither local dev server nor https://b50.bakapiano.com/ is reachable");
}

function runFfmpeg(args) {
  return new Promise((resolvePromise, reject) => {
    const proc = spawn("ffmpeg", args, { stdio: ["ignore", "pipe", "pipe"] });
    let err = "";
    proc.stderr.on("data", (d) => (err += d.toString("utf8")));
    proc.on("close", (code) => {
      if (code === 0) resolvePromise();
      else reject(new Error(`ffmpeg exited ${code}: ${err.slice(-600)}`));
    });
  });
}

async function installFakeCursor(page) {
  await page.evaluate(() => {
    if (document.getElementById("__pv_cursor")) return;
    const el = document.createElement("div");
    el.id = "__pv_cursor";
    el.style.cssText = [
      "position:fixed",
      "left:-40px",
      "top:-40px",
      "width:22px",
      "height:22px",
      "border-radius:9999px",
      "background:rgba(15,23,42,0.72)",
      "border:2.5px solid rgba(255,255,255,0.95)",
      "box-shadow:0 4px 14px rgba(0,0,0,0.35)",
      "pointer-events:none",
      "z-index:999999",
      "transform:translate(-50%,-50%) scale(1)",
      "transition:transform 120ms ease",
    ].join(";");
    document.body.appendChild(el);
    window.__pvMoveCursor = (x, y) => {
      el.style.left = `${x}px`;
      el.style.top = `${y}px`;
    };
    window.__pvPulseCursor = () => {
      el.style.transform = "translate(-50%,-50%) scale(0.75)";
      setTimeout(() => {
        el.style.transform = "translate(-50%,-50%) scale(1)";
      }, 160);
    };
  });
}

async function smoothMove(page, from, to, steps = 20, stepDelayMs = 16) {
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const ease = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
    const x = from.x + (to.x - from.x) * ease;
    const y = from.y + (to.y - from.y) * ease;
    await page.mouse.move(x, y);
    await page.evaluate(([cx, cy]) => window.__pvMoveCursor?.(cx, cy), [x, y]);
    await page.waitForTimeout(stepDelayMs);
  }
}

async function smoothClick(page, cur, box) {
  const target = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  await smoothMove(page, cur, target, 18, 15);
  await page.evaluate(() => window.__pvPulseCursor?.());
  await page.mouse.click(target.x, target.y);
  await page.waitForTimeout(180);
  return target;
}

async function dismissOnboardingAndLoadDemo(page) {
  await page.waitForTimeout(1200);
  // Close onboarding modal if visible by choosing "离线使用" / "使用示例数据"
  const offlineBtn = page.getByRole("button", { name: /使用示例数据|离线使用/ }).first();
  if (await offlineBtn.isVisible().catch(() => false)) {
    await offlineBtn.click();
    await page.waitForTimeout(600);
  }
  const sampleBtn = page.getByRole("button", { name: /示例数据/ }).first();
  if (await sampleBtn.isVisible().catch(() => false)) {
    await sampleBtn.click();
    await page.waitForTimeout(600);
  }
  // Skip tour if visible
  const skipTour = page.getByRole("button", { name: /跳过/ }).first();
  if (await skipTour.isVisible().catch(() => false)) {
    await skipTour.click();
    await page.waitForTimeout(400);
  }
}

async function main() {
  const baseUrl = await resolveTargetUrl();
  await rm(RAW_DIR, { recursive: true, force: true });
  await mkdir(RAW_DIR, { recursive: true });
  await mkdir(CAPTURES_OUT, { recursive: true });

  const browser = await chromium.launch({
    executablePath: CHROME_PATH,
    headless: true,
    args: ["--autoplay-policy=no-user-gesture-required", "--disable-gpu-sandbox"],
  });

  try {
    // === 1. Clean Onboarding Screenshot (1440x900 @ 2x) ===
    {
      const ctx = await browser.newContext({
        viewport: { width: 1440, height: 900 },
        deviceScaleFactor: 2,
      });
      const page = await ctx.newPage();
      await page.goto(`${baseUrl}?onboarding=1`, { waitUntil: "networkidle" });
      await page.waitForTimeout(1500);
      await page.screenshot({ path: join(CAPTURES_OUT, "desktop-import.png") });
      console.log("[Capture] Saved desktop-import.png");
      await ctx.close();
    }

    // === 2. Export Page Screenshots (All 3 Tabs!) ===
    {
      const ctx = await browser.newContext({
        viewport: { width: 1440, height: 900 },
        deviceScaleFactor: 2,
      });
      const page = await ctx.newPage();
      await page.goto(baseUrl, { waitUntil: "networkidle" });
      await dismissOnboardingAndLoadDemo(page);
      await page.waitForTimeout(1800);

      // Save clean desktop editor screenshot (for Act 3 right-side synced state)
      await page.screenshot({ path: join(CAPTURES_OUT, "desktop-synced.png") });
      console.log("[Capture] Saved desktop-synced.png");

      // Open Export Page
      const exportBtn = page.getByRole("button", { name: /导出视频/ }).first();
      await exportBtn.click();
      await page.waitForTimeout(900);

      // Tab: Cloud Render
      const cloudTab = page.getByRole("tab", { name: /云端渲染/ }).first();
      if (await cloudTab.isVisible().catch(() => false)) {
        await cloudTab.click();
        await page.waitForTimeout(500);
      }
      await page.screenshot({ path: join(CAPTURES_OUT, "export-cloud.png") });
      console.log("[Capture] Saved export-cloud.png");

      // Tab: Desktop (.exe)
      const desktopTab = page.getByRole("tab", { name: /本地|桌面/ }).first();
      if (await desktopTab.isVisible().catch(() => false)) {
        await desktopTab.click();
        await page.waitForTimeout(500);
      }
      await page.screenshot({ path: join(CAPTURES_OUT, "export-desktop.png") });
      console.log("[Capture] Saved export-desktop.png");

      // Tab: GitHub Actions
      const ghTab = page.getByRole("tab", { name: /GitHub/i }).first();
      if (await ghTab.isVisible().catch(() => false)) {
        await ghTab.click();
        await page.waitForTimeout(500);
      }
      await page.screenshot({ path: join(CAPTURES_OUT, "export-github.png") });
      console.log("[Capture] Saved export-github.png");

      await ctx.close();
    }

    // === 3. Desktop Interactive Editor Video (1440x900) ===
    {
      const ctx = await browser.newContext({
        viewport: { width: 1440, height: 900 },
        deviceScaleFactor: 1,
        recordVideo: { dir: RAW_DIR, size: { width: 1440, height: 900 } },
      });
      const page = await ctx.newPage();
      await page.addInitScript(() => {
        try {
          localStorage.setItem("b50_studio_onboarding_seen_v1", "1");
          localStorage.setItem("b50_studio_tour_seen_v1", "1");
        } catch {}
      });
      await page.goto(baseUrl, { waitUntil: "networkidle" });
      await dismissOnboardingAndLoadDemo(page);
      await page.waitForTimeout(2200); // Wait for skin WebP + cover + chart to fully paint
      await installFakeCursor(page);

      let cur = { x: 720, y: 450 };

      // 3a. Click Play button on stage -> let 60fps chart run smoothly
      const playBtn = page.getByRole("button", { name: /播放/ }).first();
      const playBox = await playBtn.boundingBox();
      if (playBox) {
        cur = await smoothClick(page, cur, playBox);
      }
      await page.waitForTimeout(4200);

      // 3b. Drag / click waveform track to scrub highlight window
      const track = page.locator('[data-tour="clip-track"]').first();
      const trackBox = await track.boundingBox();
      if (trackBox) {
        const clickPt = { x: trackBox.x + trackBox.width * 0.52, y: trackBox.y + trackBox.height * 0.5 };
        await smoothMove(page, cur, clickPt, 20, 16);
        await page.evaluate(() => window.__pvPulseCursor?.());
        await page.mouse.down();
        await smoothMove(page, clickPt, { x: trackBox.x + trackBox.width * 0.64, y: clickPt.y }, 18, 20);
        await page.mouse.up();
        cur = { x: trackBox.x + trackBox.width * 0.64, y: clickPt.y };
        await page.waitForTimeout(2000);
      }

      // 3c. Edit comment textarea live so canvas comment updates immediately
      const textarea = page.locator("textarea").first();
      const taBox = await textarea.boundingBox();
      if (taBox) {
        cur = await smoothClick(page, cur, taBox);
        await textarea.fill("");
        await page.waitForTimeout(150);
        await textarea.type("副歌交互非常顺手，100.58% 推分留念！", { delay: 65 });
        await page.waitForTimeout(1500);
      }

      // 3d. Click OP text slide at top of timeline to show OP card & BGM controls
      const opItem = page.locator("text=片头").first();
      const opBox = await opItem.boundingBox().catch(() => null);
      if (opBox) {
        cur = await smoothClick(page, cur, opBox);
        await page.waitForTimeout(2200);
      }

      const rawVideoPath = await page.video().path();
      await ctx.close();

      // Transcode to crisp 60fps MP4 trimming the initial 2.2s cold-load warm-up
      await runFfmpeg([
        "-y",
        "-ss", "2.2",
        "-i", rawVideoPath,
        "-r", "60",
        "-c:v", "libx264",
        "-preset", "fast",
        "-crf", "16",
        "-pix_fmt", "yuv420p",
        "-movflags", "+faststart",
        "-an",
        join(CAPTURES_OUT, "desktop-editor.mp4"),
      ]);
      console.log("[Capture] Saved desktop-editor.mp4");
    }

    // === 4. Mobile Portrait Interactive Capture (390x844) ===
    {
      const ctx = await browser.newContext({
        viewport: { width: 390, height: 844 },
        deviceScaleFactor: 2,
        hasTouch: true,
        isMobile: true,
        recordVideo: { dir: RAW_DIR, size: { width: 780, height: 1688 } },
      });
      const page = await ctx.newPage();
      await page.addInitScript(() => {
        try {
          localStorage.setItem("b50_studio_onboarding_seen_v1", "1");
          localStorage.setItem("b50_studio_tour_seen_v1", "1");
        } catch {}
      });
      await page.goto(baseUrl, { waitUntil: "networkidle" });
      await dismissOnboardingAndLoadDemo(page);
      await page.waitForTimeout(2400);
      await installFakeCursor(page);

      let cur = { x: 195, y: 400 };

      // 4a. Play stage on mobile
      const playBtn = page.getByRole("button", { name: /播放/ }).first();
      const playBox = await playBtn.boundingBox();
      if (playBox) {
        cur = await smoothClick(page, cur, playBox);
      }
      await page.waitForTimeout(2200);

      // 4b. Tap +1 and +5 quick start stepper buttons
      const plus1 = page.getByRole("button", { name: "+1", exact: true }).first();
      const p1Box = await plus1.boundingBox().catch(() => null);
      if (p1Box) {
        cur = await smoothClick(page, cur, p1Box);
        await page.waitForTimeout(400);
        cur = await smoothClick(page, cur, p1Box);
        await page.waitForTimeout(700);
      }
      const plus5 = page.getByRole("button", { name: "+5", exact: true }).first();
      const p5Box = await plus5.boundingBox().catch(() => null);
      if (p5Box) {
        cur = await smoothClick(page, cur, p5Box);
        await page.waitForTimeout(900);
      }

      // 4c. Open mobile playlist drawer via bottom vinyl dock
      const listBtn = page.locator("button").filter({ hasText: /列表|曲目|B15|播放列表/ }).last();
      const lbBox = await listBtn.boundingBox().catch(() => null);
      if (lbBox) {
        cur = await smoothClick(page, cur, lbBox);
        await page.waitForTimeout(2400);
      } else {
        // Fallback: click bottom center dock area
        cur = await smoothClick(page, cur, { x: 140, y: 780, width: 110, height: 40 });
        await page.waitForTimeout(2400);
      }

      const rawMobilePath = await page.video().path();
      await ctx.close();

      await runFfmpeg([
        "-y",
        "-ss", "2.4",
        "-i", rawMobilePath,
        "-r", "60",
        "-c:v", "libx264",
        "-preset", "fast",
        "-crf", "16",
        "-pix_fmt", "yuv420p",
        "-movflags", "+faststart",
        "-an",
        join(CAPTURES_OUT, "mobile-editor.mp4"),
      ]);
      console.log("[Capture] Saved mobile-editor.mp4");
    }
  } finally {
    await browser.close();
  }

  console.log("[ALL UI CAPTURES READY]");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
