import { spawn } from "node:child_process";
import { mkdir } from "node:fs/promises";
import { join, resolve } from "node:path";

const PROJECT_ROOT = resolve(import.meta.dirname, "..");
const OUT_DIR = join(PROJECT_ROOT, "out");
const OUT_MP4 = join(OUT_DIR, "promo-bilibili-v4.mp4");

function runCmd(cmd, args, cwd) {
  return new Promise((resolvePromise, reject) => {
    const proc = spawn(cmd, args, { cwd, stdio: "inherit", shell: true });
    proc.on("error", reject);
    proc.on("close", (code) => {
      if (code === 0) resolvePromise();
      else reject(new Error(`${cmd} ${args.join(" ")} exited ${code}`));
    });
  });
}

async function main() {
  await mkdir(OUT_DIR, { recursive: true });
  const t0 = Date.now();
  console.log(`[BuildPV] Rendering 1920x1080 @ 60fps Bilibili PV -> ${OUT_MP4}`);
  await runCmd(
    "npx",
    [
      "remotion",
      "render",
      "src/index.ts",
      "PromoBilibili",
      OUT_MP4,
      "--codec=h264",
      "--crf=17",
      "--pixel-format=yuv420p",
      "--concurrency=8",
      '--browser-executable="C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe"',
    ],
    PROJECT_ROOT,
  );
  console.log(`[BuildPV] Done in ${((Date.now() - t0) / 1000).toFixed(1)}s -> ${OUT_MP4}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
