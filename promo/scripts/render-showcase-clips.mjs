import { spawn } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import { copyFile, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";

const PROJECT_ROOT = resolve(import.meta.dirname, "..");
const TEMPLATE_ROOT = existsSync(join(resolve(PROJECT_ROOT, ".."), "src", "render.ts")) ? resolve(PROJECT_ROOT, "..") : resolve(PROJECT_ROOT, "..", "maimai-b50-video-template");
const WORK_DIR = join(PROJECT_ROOT, "work");
const CLIPS_OUT = join(PROJECT_ROOT, "public", "clips");
const AUDIO_OUT = join(PROJECT_ROOT, "public", "audio");
const IMAGES_OUT = join(PROJECT_ROOT, "public", "images");
const SLIDES_ONLY = process.argv.includes("--slides-only");

function runCmd(cmd, args, cwd) {
  return new Promise((resolvePromise, reject) => {
    const proc = spawn(cmd, args, { cwd, stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    proc.stdout.on("data", (d) => {
      const s = d.toString("utf8");
      stdout += s;
      process.stdout.write(s);
    });
    proc.stderr.on("data", (d) => {
      const s = d.toString("utf8");
      stderr += s;
      process.stderr.write(s);
    });
    proc.on("error", reject);
    proc.on("close", (code) => {
      if (code === 0) resolvePromise({ stdout, stderr });
      else reject(new Error(`${cmd} ${args.join(" ")} exited ${code}\n${stderr.slice(-1000)}`));
    });
  });
}

async function main() {
  await mkdir(WORK_DIR, { recursive: true });
  await mkdir(CLIPS_OUT, { recursive: true });
  await mkdir(AUDIO_OUT, { recursive: true });
  await mkdir(IMAGES_OUT, { recursive: true });

  // 1. Copy audio & logo assets from template
  const audioCopies = [
    ["skins/maigen-circle/assets/audio/opening.m4a", "circle-opening.m4a"],
    ["skins/maigen-circle/assets/audio/ending.m4a", "circle-ending.m4a"],
    ["skins/maigen-prism/assets/audio/opening.m4a", "prism-opening.m4a"],
    ["skins/maigen-prism/assets/audio/ending.m4a", "prism-ending.m4a"],
  ];
  for (const [srcRel, dstName] of audioCopies) {
    const src = join(TEMPLATE_ROOT, srcRel);
    if (existsSync(src)) await copyFile(src, join(AUDIO_OUT, dstName));
  }
  for (const sfx of ["answer", "tap", "break"]) {
    const m4a = join(TEMPLATE_ROOT, "editor/public/assets/maimai/chart", `${sfx}.m4a`);
    const wav = join(TEMPLATE_ROOT, "assets/chart", `${sfx}.wav`);
    if (existsSync(m4a)) await copyFile(m4a, join(AUDIO_OUT, `${sfx}.m4a`));
    else if (existsSync(wav)) await copyFile(wav, join(AUDIO_OUT, `${sfx}.wav`));
  }
  const logoSrc = join(TEMPLATE_ROOT, "editor/public/favicon.webp");
  if (existsSync(logoSrc)) await copyFile(logoSrc, join(IMAGES_OUT, "logo.webp"));

  // 2. Build showcase B50 JSON using exact schema from data/b50.json (slides + timeline!)
  const baseB50 = JSON.parse(await readFile(join(TEMPLATE_ROOT, "data/b50.json"), "utf8"));
  const song1 = { ...baseB50.b15[0] }; // Zitronectar
  const slides = (baseB50.slides || []).map((s) => ({
    ...s,
    durationSec: s.id === "slide_intro" ? 4.0 : 3.5,
  }));

  const showcaseB50 = {
    schemaVersion: 1,
    generatedAt: baseB50.generatedAt,
    user: baseB50.user,
    settings: {
      width: 1920,
      height: 1080,
      fps: 60,
      clipDurationSec: 14,
      introDurationSec: 4,
      transitionDurationSec: 0.6,
      hiSpeed: 7,
      musicVolume: 0.82,
      sfxVolume: 0.44,
      audioFadeSec: 0.4,
    },
    b15: [song1],
    b35: [],
    slides,
    timeline: [
      { type: "slide", slideId: "slide_intro" },
      { type: "song", section: "b15", musicId: song1.musicId, chartIndex: song1.chartIndex },
      { type: "slide", slideId: "slide_outro" },
    ],
  };

  const b50Path = join(WORK_DIR, "showcase-b50.json");
  await writeFile(b50Path, JSON.stringify(showcaseB50, null, 2), "utf8");

  const clipCli = join(TEMPLATE_ROOT, "dist-cli/render-clip-cli.cjs");
  const introCli = join(TEMPLATE_ROOT, "dist-cli/render-intro-cli.cjs");
  const mergeCli = join(TEMPLATE_ROOT, "dist-cli/merge.cjs");

  const prismWork = join(WORK_DIR, "clips-prism");
  const circleWork = join(WORK_DIR, "clips-circle");
  const scorehubWork = join(WORK_DIR, "clips-scorehub");
  await mkdir(prismWork, { recursive: true });
  await mkdir(circleWork, { recursive: true });
  await mkdir(scorehubWork, { recursive: true });

  // 3. Render OP & ED slides for maigen-prism + merge OP -> 0.6s Crossfade -> Zitronectar -> 0.6s Crossfade -> ED
  console.log("\n=== [1/3] Rendering maigen-prism OP/ED + 0.6s Crossfade Merge ===");
  await runCmd(
    "node",
    [introCli, "--input", b50Path, "--skin", "maigen-prism", "--out-dir", prismWork, "--encoder", "h264_nvenc"],
    TEMPLATE_ROOT,
  );
  if (!SLIDES_ONLY) {
    await runCmd(
      "node",
      [clipCli, "--input", b50Path, "--skin", "maigen-prism", "--order", "1", "--out-dir", prismWork, "--encoder", "h264_nvenc"],
      TEMPLATE_ROOT,
    );
  }
  const songClipName = readdirSync(prismWork).find((f) => f.includes("b15") && f.endsWith(".mp4"));
  if (!songClipName) throw new Error(`Missing song clip in ${prismWork}`);
  await copyFile(join(prismWork, songClipName), join(CLIPS_OUT, "zitronectar-prism.mp4"));

  const mergedPath = join(CLIPS_OUT, "op-crossfade-demo.mp4");
  await runCmd(
    "node",
    [
      mergeCli,
      "--input", b50Path,
      "--skin", "maigen-prism",
      "--clips-dir", prismWork,
      "--output", mergedPath,
      "--transition", "0.6",
      "--encoder", "h264_nvenc",
    ],
    TEMPLATE_ROOT,
  );

  // 4. Render maigen-circle OP/ED (and song clip if not --slides-only)
  console.log("\n=== [2/3] Rendering maigen-circle ED slide ===");
  await runCmd(
    "node",
    [introCli, "--input", b50Path, "--skin", "maigen-circle", "--out-dir", circleWork, "--encoder", "h264_nvenc"],
    TEMPLATE_ROOT,
  );
  if (!SLIDES_ONLY) {
    await runCmd(
      "node",
      [clipCli, "--input", b50Path, "--skin", "maigen-circle", "--order", "1", "--out-dir", circleWork, "--encoder", "h264_nvenc"],
      TEMPLATE_ROOT,
    );
  }
  await copyFile(join(circleWork, songClipName), join(CLIPS_OUT, "zitronectar-circle.mp4"));
  const circleOutro = readdirSync(circleWork).find(
    (f) => (f.includes("slide_outro") || f.includes("outro")) && f.endsWith(".mp4"),
  );
  if (!circleOutro) {
    throw new Error(`Missing circle outro slide in ${circleWork}: ${readdirSync(circleWork).join(", ")}`);
  }
  await copyFile(join(circleWork, circleOutro), join(CLIPS_OUT, "ed-circle.mp4"));

  // 5. Render scorehub-card if not --slides-only
  if (!SLIDES_ONLY) {
    console.log("\n=== [3/3] Rendering scorehub-card ===");
    await runCmd(
      "node",
      [clipCli, "--input", b50Path, "--skin", "scorehub-card", "--order", "1", "--out-dir", scorehubWork, "--encoder", "h264_nvenc"],
      TEMPLATE_ROOT,
    );
  }
  await copyFile(join(scorehubWork, songClipName), join(CLIPS_OUT, "zitronectar-scorehub.mp4"));

  // Clean up accidental earlier out/b50.mp4 if any
  await rm(join(TEMPLATE_ROOT, "out/b50.mp4"), { force: true }).catch(() => {});

  console.log("\n[ALL SHOWCASE CLIPS + 0.6s CROSSFADE + ED READY]");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
