#!/usr/bin/env node
/**
 * Build BOTH 100% self-contained Windows x64 distributions for
 * maimai B50 Video Studio Desktop (with slim static FFmpeg v3: NVENC + AMF + MF + libx264 + overlay/loop/xfade):
 *
 * Outputs (under desktop/dist-portable/):
 *   1. maimai-b50-video-studio-win64-portable.zip  (unzip & run portable folder)
 *   2. maimai-b50-video-studio-win64-setup.exe     (standard per-user NSIS wizard installer)
 *
 * Zero Node, zero FFmpeg, zero Git, zero repo files, and zero GitHub login
 * required on the target Windows 10/11 machine!
 */

import { execFileSync, spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readdirSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const DESKTOP_DIR = resolve(__dirname, "..");
const REPO_ROOT = resolve(DESKTOP_DIR, "..");

const APP_VERSION = "0.2.1";
const FFMPEG_SLIM_REPO = "bakapiano/maimai-b50-video-template";
const FFMPEG_SLIM_RELEASE_TAG = "ffmpeg-slim-v3";
const FFMPEG_SLIM_ASSET_NAME = "ffmpeg-slim-win64.exe";
const FFMPEG_SLIM_CACHE_FILE = "ffmpeg-slim-v3-win64.exe";
const DIST_BASE = join(DESKTOP_DIR, "dist-portable");
const PORTABLE_NAME = "maimai-b50-video-studio";
const STAGE_DIR = join(DIST_BASE, PORTABLE_NAME);
const ZIP_PATH = join(DIST_BASE, `${PORTABLE_NAME}-win64-portable.zip`);
const SETUP_EXE_PATH = join(DIST_BASE, `${PORTABLE_NAME}-win64-setup.exe`);

const RESOURCES_RUNTIME = join(STAGE_DIR, "resources", "runtime");
const RESOURCES_APP = join(STAGE_DIR, "resources", "app");
const RESOURCES_BIN = join(RESOURCES_APP, "bin");

const args = new Set(process.argv.slice(2));
const skipTauriBuild = args.has("--skip-tauri-build");
const skipInstaller = args.has("--skip-installer");

function log(msg) {
  console.log(`[PortableBuild] ${msg}`);
}

function formatMiB(bytes) {
  return `${(bytes / (1024 * 1024)).toFixed(2)} MiB`;
}

function resolveWindowsBinary(cmdName) {
  const res = spawnSync("where.exe", [cmdName], { encoding: "utf8", windowsHide: true });
  if (res.status !== 0 || !res.stdout) {
    throw new Error(`Could not locate "${cmdName}" via where.exe`);
  }
  const candidates = res.stdout
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  for (const candidate of candidates) {
    if (!existsSync(candidate)) continue;
    const real = realpathSync(candidate);
    const st = statSync(real);
    if (st.isFile() && st.size > 0) {
      return real;
    }
  }
  throw new Error(`Resolved candidates for "${cmdName}" were empty/0-byte: ${candidates.join(", ")}`);
}

async function downloadSlimFfmpeg(destPath) {
  const cacheDir = dirname(destPath);
  mkdirSync(cacheDir, { recursive: true });
  const tmpPath = `${destPath}.tmp`;
  rmSync(tmpPath, { force: true });

  const url = `https://github.com/${FFMPEG_SLIM_REPO}/releases/download/${FFMPEG_SLIM_RELEASE_TAG}/${FFMPEG_SLIM_ASSET_NAME}`;
  log(`Downloading ${FFMPEG_SLIM_RELEASE_TAG} (${FFMPEG_SLIM_ASSET_NAME}) -> ${destPath} ...`);
  try {
    const res = await fetch(url, { redirect: "follow", signal: AbortSignal.timeout(120_000) });
    if (!res.ok) throw new Error(`HTTP ${res.status} from ${url}`);
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length < 1_000_000) {
      throw new Error(`Downloaded ${FFMPEG_SLIM_ASSET_NAME} too small (${buf.length} bytes)`);
    }
    writeFileSync(tmpPath, buf);
    renameSync(tmpPath, destPath);
    log(`Cached ${FFMPEG_SLIM_CACHE_FILE} (${formatMiB(buf.length)})`);
    return destPath;
  } catch (fetchErr) {
    rmSync(tmpPath, { force: true });
    log(`Direct download failed (${fetchErr instanceof Error ? fetchErr.message : String(fetchErr)}), trying gh release download...`);
    const ghRes = spawnSync(
      "gh",
      [
        "release",
        "download",
        FFMPEG_SLIM_RELEASE_TAG,
        "-R",
        FFMPEG_SLIM_REPO,
        "-p",
        FFMPEG_SLIM_ASSET_NAME,
        "-O",
        tmpPath,
        "--clobber",
      ],
      { stdio: "inherit", windowsHide: true },
    );
    if (ghRes.status === 0 && existsSync(tmpPath) && statSync(tmpPath).size > 1_000_000) {
      renameSync(tmpPath, destPath);
      log(`Cached ${FFMPEG_SLIM_CACHE_FILE} via gh (${formatMiB(statSync(destPath).size)})`);
      return destPath;
    }
    rmSync(tmpPath, { force: true });
    throw new Error(
      `Failed to fetch ${FFMPEG_SLIM_RELEASE_TAG}/${FFMPEG_SLIM_ASSET_NAME} via HTTPS or gh CLI.`,
    );
  }
}

async function resolveFfmpegBinary() {
  // 1. Explicit env override
  if (process.env.B50_FFMPEG_PATH && existsSync(process.env.B50_FFMPEG_PATH)) {
    return { path: realpathSync(process.env.B50_FFMPEG_PATH), source: "env:B50_FFMPEG_PATH" };
  }
  // 2. Versioned ultra-slim statically-linked FFmpeg v3 build (never reuses stale v1/v2 cache!)
  const slimCandidate = join(DESKTOP_DIR, ".cache", FFMPEG_SLIM_CACHE_FILE);
  if (existsSync(slimCandidate) && statSync(slimCandidate).size > 1_000_000) {
    return { path: realpathSync(slimCandidate), source: `desktop/.cache/${FFMPEG_SLIM_CACHE_FILE}` };
  }
  // 3. Auto-download ffmpeg-slim-v3 release asset into versioned cache
  try {
    const downloaded = await downloadSlimFfmpeg(slimCandidate);
    return { path: realpathSync(downloaded), source: `release:${FFMPEG_SLIM_RELEASE_TAG}` };
  } catch (err) {
    if (process.env.B50_ALLOW_SYSTEM_FFMPEG === "1") {
      log(`WARN: ${err instanceof Error ? err.message : String(err)} — falling back to system PATH (B50_ALLOW_SYSTEM_FFMPEG=1).`);
      return { path: resolveWindowsBinary("ffmpeg"), source: "system-PATH" };
    }
    throw err;
  }
}

function findMakeNsis() {
  const localAppData = process.env.LOCALAPPDATA || "";
  const candidates = [];

  if (localAppData) {
    const tauriDir = join(localAppData, "tauri");
    if (existsSync(tauriDir)) {
      for (const entry of readdirSync(tauriDir, { withFileTypes: true })) {
        if (entry.isDirectory() && /^NSIS/i.test(entry.name)) {
          candidates.push(join(tauriDir, entry.name, "makensis.exe"));
        }
      }
    }
  }
  candidates.push("C:\\Program Files (x86)\\NSIS\\makensis.exe", "C:\\Program Files\\NSIS\\makensis.exe");

  for (const c of candidates) {
    if (existsSync(c)) return c;
  }

  const res = spawnSync("where.exe", ["makensis"], { encoding: "utf8", windowsHide: true });
  if (res.status === 0 && res.stdout) {
    const first = res.stdout.split(/\r?\n/).map((s) => s.trim()).find(Boolean);
    if (first && existsSync(first)) return first;
  }
  return null;
}

function dirSizeBytes(dir) {
  let total = 0;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) total += dirSizeBytes(full);
    else total += statSync(full).size;
  }
  return total;
}

function buildStandardNsisInstaller() {
  const makensis = findMakeNsis();
  if (!makensis) {
    throw new Error("makensis.exe not found (expected under %LOCALAPPDATA%\\tauri\\NSIS* or PATH)");
  }
  const nsiScript = join(__dirname, "installer-win64.nsi");
  const iconPath = join(DESKTOP_DIR, "src-tauri", "icons", "icon.ico");
  rmSync(SETUP_EXE_PATH, { force: true });

  log(`Compiling standard NSIS installer (LZMA solid): ${SETUP_EXE_PATH} ...`);
  log(`  makensis: ${makensis}`);
  const t0 = Date.now();
  execFileSync(
    makensis,
    [
      "/INPUTCHARSET",
      "UTF8",
      "/V2",
      `/DAPP_VERSION=${APP_VERSION}`,
      `/DSTAGE_DIR=${STAGE_DIR}`,
      `/DICON_PATH=${iconPath}`,
      `/DOUT_EXE=${SETUP_EXE_PATH}`,
      nsiScript,
    ],
    { stdio: "inherit", windowsHide: true },
  );
  if (!existsSync(SETUP_EXE_PATH)) {
    throw new Error(`NSIS finished without producing ${SETUP_EXE_PATH}`);
  }
  const bytes = statSync(SETUP_EXE_PATH).size;
  log(`NSIS setup.exe built in ${((Date.now() - t0) / 1000).toFixed(1)}s (${formatMiB(bytes)}, ${bytes} bytes)`);
  return bytes;
}

async function main() {
  if (process.platform !== "win32") {
    throw new Error("build-portable-win64.mjs must be run on Windows x64.");
  }

  const t0 = Date.now();

  // 1. Dynamically load esbuild from desktop/node_modules
  let esbuild;
  try {
    esbuild = await import("esbuild");
  } catch (err) {
    throw new Error(`esbuild not installed in desktop/. Run "npm install" in desktop/ first. (${err.message})`);
  }

  // 2. Ensure Tauri release .exe is freshly built (includes latest lib.rs + editor/dist)
  const tauriExePath = join(DESKTOP_DIR, "src-tauri", "target", "release", "maimai-b50-video-studio.exe");
  if (!skipTauriBuild || !existsSync(tauriExePath)) {
    log("Building Tauri v2 release executable (--no-bundle)...");
    const npmCmd = process.platform === "win32" ? "npm.cmd" : "npm";
    const buildRes = spawnSync(npmCmd, ["run", "tauri:build", "--", "--no-bundle"], {
      cwd: DESKTOP_DIR,
      stdio: "inherit",
      shell: true,
    });
    if (buildRes.status !== 0) {
      throw new Error(`tauri:build failed with exit code ${buildRes.status}`);
    }
  } else {
    log(`Reusing existing Tauri .exe (--skip-tauri-build): ${tauriExePath}`);
  }
  if (!existsSync(tauriExePath)) {
    throw new Error(`Expected Tauri binary not found at ${tauriExePath}`);
  }

  // 3. Ensure editor/dist exists
  const editorDistSrc = join(REPO_ROOT, "editor", "dist");
  if (!existsSync(join(editorDistSrc, "index.html"))) {
    throw new Error(`editor/dist/index.html missing at ${editorDistSrc}. Build editor with VITE_BASE=/ first.`);
  }

  // 4. Clean staging directory
  log(`Preparing clean staging directory: ${STAGE_DIR}`);
  rmSync(STAGE_DIR, { recursive: true, force: true });
  rmSync(ZIP_PATH, { force: true });
  mkdirSync(RESOURCES_RUNTIME, { recursive: true });
  mkdirSync(RESOURCES_BIN, { recursive: true });

  // 5. Copy Tauri .exe
  const destExe = join(STAGE_DIR, "maimai-b50-video-studio.exe");
  cpSync(tauriExePath, destExe);
  log(`Copied Tauri .exe (${formatMiB(statSync(destExe).size)})`);

  // 6. Copy self-contained Node 22 runtime + FFmpeg runtime (+ any sibling DLLs)
  const realNodeExe = realpathSync(process.execPath);
  const destNodeExe = join(RESOURCES_RUNTIME, "node.exe");
  cpSync(realNodeExe, destNodeExe);
  log(`Copied node.exe from ${realNodeExe} (${formatMiB(statSync(destNodeExe).size)})`);

  const resolvedFfmpeg = await resolveFfmpegBinary();
  const realFfmpegExe = resolvedFfmpeg.path;
  const destFfmpegExe = join(RESOURCES_RUNTIME, "ffmpeg.exe");
  cpSync(realFfmpegExe, destFfmpegExe);
  log(`Copied ffmpeg.exe (${resolvedFfmpeg.source}) from ${realFfmpegExe} (${formatMiB(statSync(destFfmpegExe).size)})`);

  const ffmpegBinDir = dirname(realFfmpegExe);
  let dllCount = 0;
  for (const entry of readdirSync(ffmpegBinDir, { withFileTypes: true })) {
    if (entry.isFile() && extname(entry.name).toLowerCase() === ".dll") {
      cpSync(join(ffmpegBinDir, entry.name), join(RESOURCES_RUNTIME, entry.name));
      dllCount++;
    }
  }
  if (dllCount > 0) {
    log(`Copied ${dllCount} sibling DLL(s) from ${ffmpegBinDir}`);
  } else {
    log("FFmpeg is statically linked (0 sibling DLLs needed).");
  }

  // 7. Bundle CLI scripts via esbuild (keeping @napi-rs/canvas external)
  const cliEntries = [
    { src: join(REPO_ROOT, "src", "render-clip-worker.ts"), out: join(RESOURCES_BIN, "render-worker.cjs") },
    { src: join(REPO_ROOT, "src", "render-clip-cli.ts"), out: join(RESOURCES_BIN, "render-clip-cli.cjs") },
    { src: join(REPO_ROOT, "src", "render-intro-cli.ts"), out: join(RESOURCES_BIN, "render-intro-cli.cjs") },
    { src: join(REPO_ROOT, "src", "merge.ts"), out: join(RESOURCES_BIN, "merge.cjs") },
  ];

  for (const item of cliEntries) {
    log(`Bundling ${item.src} -> ${item.out}`);
    await esbuild.build({
      entryPoints: [item.src],
      outfile: item.out,
      bundle: true,
      platform: "node",
      format: "cjs",
      target: "node22",
      external: ["@napi-rs/canvas"],
      minify: false,
      sourcemap: false,
      logLevel: "warning",
    });
    log(`  Built ${item.out} (${formatMiB(statSync(item.out).size)})`);
  }

  // 8. Copy server.mjs & render-pool.mjs
  cpSync(join(DESKTOP_DIR, "server.mjs"), join(RESOURCES_APP, "server.mjs"));
  cpSync(join(REPO_ROOT, "scripts", "render-pool.mjs"), join(RESOURCES_APP, "render-pool.mjs"));

  // 9. Copy @napi-rs/canvas + @napi-rs/canvas-win32-x64-msvc native binding
  const rootNodeModules = join(REPO_ROOT, "node_modules");
  const canvasPkgSrc = join(rootNodeModules, "@napi-rs", "canvas");
  const canvasWinSrc = join(rootNodeModules, "@napi-rs", "canvas-win32-x64-msvc");
  if (!existsSync(canvasPkgSrc) || !existsSync(canvasWinSrc)) {
    throw new Error(`@napi-rs/canvas win32-x64-msvc packages not found under ${rootNodeModules}`);
  }
  const destCanvasRoot = join(RESOURCES_APP, "node_modules", "@napi-rs");
  mkdirSync(destCanvasRoot, { recursive: true });
  cpSync(canvasPkgSrc, join(destCanvasRoot, "canvas"), { recursive: true });
  cpSync(canvasWinSrc, join(destCanvasRoot, "canvas-win32-x64-msvc"), { recursive: true });
  log(`Copied @napi-rs/canvas + win32-x64-msvc (${formatMiB(dirSizeBytes(destCanvasRoot))})`);

  // 10. Copy chart assets, built-in skins, and editor/dist
  cpSync(join(REPO_ROOT, "assets", "chart"), join(RESOURCES_APP, "assets", "chart"), { recursive: true });
  cpSync(join(REPO_ROOT, "skins"), join(RESOURCES_APP, "skins"), { recursive: true });
  cpSync(editorDistSrc, join(RESOURCES_APP, "editor", "dist"), { recursive: true });
  log("Copied assets/chart, skins/, and editor/dist.");

  // 11. Write Chinese quickstart README
  const readmeContent = [
    "maimai B50 Video Studio — Windows x64 独立便携版（免安装 / 免 GitHub）",
    "==================================================================",
    "",
    "1. 请先右键 .zip 选择「全部解压缩」到任意目录，再双击 `maimai-b50-video-studio.exe` 启动。",
    "   （切勿在压缩包内直接双击预览，也不要把 .exe 单独拖出当前文件夹。）",
    "2. 已内置 Node.js 22、精简版静态 FFmpeg（支持 NVIDIA NVENC / CPU libx264）、",
    "   谱面引擎与全部官方旗舰皮肤，无需安装任何运行库，也无需登录 GitHub。",
    "3. 便携版导出视频默认保存在同目录 `output/`；安装版默认保存在 `视频\\maimai-b50-video-studio`。",
    "",
  ].join("\r\n");
  writeFileSync(join(STAGE_DIR, "README-使用说明.txt"), `\uFEFF${readmeContent}`, "utf8");

  const unpackedBytes = dirSizeBytes(STAGE_DIR);
  log(`Staged portable directory size: ${formatMiB(unpackedBytes)}`);

  // 12. Pack portable .zip using Windows built-in bsdtar
  log(`Packing ZIP archive: ${ZIP_PATH} ...`);
  execFileSync("tar.exe", ["-a", "-c", "-f", ZIP_PATH, "-C", DIST_BASE, PORTABLE_NAME], {
    stdio: "inherit",
    windowsHide: true,
  });
  const zipBytes = statSync(ZIP_PATH).size;

  // 13. Build standard per-user NSIS wizard installer (setup.exe)
  let setupBytes = null;
  if (!skipInstaller) {
    setupBytes = buildStandardNsisInstaller();
  }

  const elapsedSec = ((Date.now() - t0) / 1000).toFixed(1);
  log(`DONE in ${elapsedSec}s!`);
  log(`  Portable folder : ${STAGE_DIR} (${formatMiB(unpackedBytes)})`);
  log(`  Portable ZIP    : ${ZIP_PATH} (${formatMiB(zipBytes)}, ${zipBytes} bytes)`);
  if (setupBytes !== null) {
    log(`  NSIS Setup EXE  : ${SETUP_EXE_PATH} (${formatMiB(setupBytes)}, ${setupBytes} bytes)`);
  }
}

main().catch((err) => {
  console.error("[PortableBuild] FAILED:", err);
  process.exit(1);
});
