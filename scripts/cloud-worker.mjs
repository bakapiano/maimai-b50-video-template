#!/usr/bin/env node
/**
 * maimai B50 Video Studio — Mac mini M4 Edge Cloud Rendering Worker
 *
 * Pure Node ESM (zero extra runtime dependencies).
 * Connects outbound via HTTPS to Server 5 (`b50-studio-bff`), claims 1 queued
 * video job at a time (strictly serial, internal concurrency=3 + h264_videotoolbox),
 * reuses persistent local SSD asset cache (`~/.cache` under worker root),
 * streams finished MP4 directly to Aliyun OSS (`exports/b50-video/<jobId>.mp4`),
 * and always cleans up `/tmp/b50-cloud-jobs/<jobId>`.
 */

import { spawn } from "node:child_process";
import { createHmac } from "node:crypto";
import { createReadStream, existsSync } from "node:fs";
import { mkdir, rename, rm, stat, writeFile } from "node:fs/promises";
import https from "node:https";
import { arch, cpus, hostname, platform } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { resolveCliBinary, runClipWorkerPool } from "./render-pool.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const WORKER_ROOT = resolve(__dirname, "..");

// ---------------------------------------------------------------------------
// Configuration
// ---------------------------------------------------------------------------

function requiredEnv(name) {
  const val = process.env[name]?.trim();
  if (!val) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return val;
}

const BFF_BASE_URL = requiredEnv("BFF_BASE_URL").replace(/\/+$/, "");
const CLOUD_WORKER_SECRET = requiredEnv("CLOUD_WORKER_SECRET");
const OSS_BUCKET = requiredEnv("OSS_BUCKET");
const OSS_ENDPOINT_HOST = requiredEnv("OSS_ENDPOINT")
  .replace(/^https?:\/\//i, "")
  .replace(/\/+$/, "");
const OSS_ACCESS_KEY_ID = requiredEnv("OSS_ACCESS_KEY_ID");
const OSS_ACCESS_KEY_SECRET = requiredEnv("OSS_ACCESS_KEY_SECRET");

const WORKER_ID = process.env.CLOUD_WORKER_ID?.trim() || `macmini-m4-${hostname()}`;
const CONCURRENCY = Math.max(1, Math.min(8, Number(process.env.CLOUD_WORKER_CONCURRENCY || 3)));
const REQUESTED_ENCODER = process.env.CLOUD_WORKER_ENCODER?.trim() || "auto";
const FFMPEG_PRESET = process.env.CLOUD_WORKER_PRESET?.trim() || "veryfast";
// Cloud VideoToolbox quality (-q:v 46 ≈ 5.0 Mbps @ 1080p60, ~377 MB for 50 songs)
const CLOUD_VT_QUALITY = (() => {
  const raw = Number(process.env.CLOUD_WORKER_VT_QUALITY || process.env.B50_VT_QUALITY || 46);
  return Number.isFinite(raw) && raw >= 1 && raw <= 100 ? String(Math.round(raw)) : "46";
})();
const POLL_MS = Math.max(1000, Number(process.env.CLOUD_WORKER_POLL_MS || 3000));
const AUDIO_POLL_MS = Math.max(2000, Number(process.env.CLOUD_WORKER_AUDIO_POLL_MS || 5000));
const AUDIO_FETCH_SPACING_MS = Math.max(2000, Number(process.env.CLOUD_WORKER_AUDIO_FETCH_SPACING_MS || 2000));
const HEARTBEAT_MS = Math.max(5000, Number(process.env.CLOUD_WORKER_HEARTBEAT_MS || 15000));
const PROGRESS_INTERVAL_MS = Math.max(1500, Number(process.env.CLOUD_WORKER_PROGRESS_MS || 3000));
const LEASE_MS = Math.max(30000, Number(process.env.CLOUD_WORKER_LEASE_MS || 90000));
const TMP_ROOT = process.env.CLOUD_WORKER_TMP_DIR?.trim() || "/tmp/b50-cloud-jobs";
const MAX_LOGS = 120;
const FFMPEG_BIN =
  platform() === "darwin" && existsSync("/opt/homebrew/bin/ffmpeg")
    ? "/opt/homebrew/bin/ffmpeg"
    : "ffmpeg";

let resolvedEncoder = "libx264";
let resolvedAudioCodec = "aac";
let shuttingDown = false;
let currentJobId = null;
let audioWorkerBusy = false;
let lastRemoteAudioFetchMs = 0;
/** @type {number[]} */
const postJobAudioQueue = [];
/** @type {Set<number>} */
const postJobAudioQueuedSet = new Set();
/** @type {AbortController | null} */
let activeJobAbortController = null;
/** @type {Set<import("node:child_process").ChildProcess>} */
const activeChildren = new Set();

function log(msg) {
  console.log(`[CloudWorker ${new Date().toISOString()}] ${msg}`);
}

function logWarn(msg) {
  console.warn(`[CloudWorker ${new Date().toISOString()}] WARN: ${msg}`);
}

function logErr(msg) {
  console.error(`[CloudWorker ${new Date().toISOString()}] ERROR: ${msg}`);
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

// ---------------------------------------------------------------------------
// FFmpeg & VideoToolbox Probe
// ---------------------------------------------------------------------------

function execCapture(cmd, args, timeoutMs = 6000) {
  return new Promise((resolvePromise) => {
    let stdout = "";
    let stderr = "";
    let done = false;
    let proc;
    try {
      proc = spawn(cmd, args, { stdio: ["ignore", "pipe", "pipe"] });
    } catch (err) {
      resolvePromise({ code: -1, stdout: "", stderr: String(err) });
      return;
    }

    const timer = setTimeout(() => {
      if (!done) {
        done = true;
        try {
          proc.kill("SIGKILL");
        } catch {
          // ignore
        }
        resolvePromise({ code: -2, stdout, stderr: `${stderr}\n[timeout]` });
      }
    }, timeoutMs);

    proc.stdout?.on("data", (d) => {
      stdout += d.toString("utf8");
    });
    proc.stderr?.on("data", (d) => {
      stderr += d.toString("utf8");
    });
    proc.on("error", (err) => {
      if (!done) {
        done = true;
        clearTimeout(timer);
        resolvePromise({ code: -1, stdout, stderr: err.message });
      }
    });
    proc.on("close", (code) => {
      if (!done) {
        done = true;
        clearTimeout(timer);
        resolvePromise({ code: code ?? -1, stdout, stderr });
      }
    });
  });
}

async function probeEncoderUsable(enc) {
  const res = await execCapture(
    "ffmpeg",
    [
      "-hide_banner",
      "-loglevel",
      "error",
      "-f",
      "lavfi",
      "-i",
      "color=c=black:s=256x256:d=0.05",
      "-frames:v",
      "1",
      "-pix_fmt",
      "yuv420p",
      "-c:v",
      enc,
      "-f",
      "null",
      "-",
    ],
    5000,
  );
  return res.code === 0;
}

async function detectEncoder() {
  const ver = await execCapture("ffmpeg", ["-version"], 5000);
  if (ver.code !== 0) {
    throw new Error(`ffmpeg not available in PATH: ${ver.stderr}`);
  }
  const firstLine = (ver.stdout.split(/\r?\n/)[0] || "").trim();
  log(`Detected ${firstLine}`);

  if (REQUESTED_ENCODER !== "auto") {
    const ok = await probeEncoderUsable(REQUESTED_ENCODER);
    if (!ok) {
      logWarn(`Requested encoder ${REQUESTED_ENCODER} probe failed, falling back to libx264`);
      return "libx264";
    }
    return REQUESTED_ENCODER;
  }

  const candidates =
    platform() === "darwin"
      ? ["h264_videotoolbox", "libx264"]
      : ["h264_nvenc", "h264_qsv", "libx264"];

  for (const enc of candidates) {
    if (await probeEncoderUsable(enc)) {
      return enc;
    }
  }
  return "libx264";
}

async function detectAudioCodec() {
  if (platform() === "darwin") {
    const res = await execCapture(FFMPEG_BIN, ["-hide_banner", "-encoders"], 5000);
    if (res.code === 0 && /\baac_at\b/.test(res.stdout)) {
      return "aac_at";
    }
  }
  return "aac";
}

// ---------------------------------------------------------------------------
// BFF Internal Worker HTTP Client
// ---------------------------------------------------------------------------

function resolveApiUrl(pathOrUrl) {
  if (/^https?:\/\//i.test(pathOrUrl)) return pathOrUrl;
  const baseOrigin = new URL(BFF_BASE_URL).origin;
  if (pathOrUrl.startsWith("/api/")) {
    return `${baseOrigin}${pathOrUrl}`;
  }
  return `${BFF_BASE_URL}/${pathOrUrl.replace(/^\/+/, "")}`;
}

async function workerFetch(pathOrUrl, options = {}, timeoutMs = 20_000) {
  const url = resolveApiUrl(pathOrUrl);
  const headers = {
    "X-Worker-Secret": CLOUD_WORKER_SECRET,
    "User-Agent": `b50-cloud-worker/${WORKER_ID}`,
    ...(options.headers || {}),
  };
  return fetch(url, {
    ...options,
    headers,
    signal: AbortSignal.timeout(timeoutMs),
  });
}

async function postWorkerJson(path, body, timeoutMs = 15_000) {
  const res = await workerFetch(
    path,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    },
    timeoutMs,
  );
  if (res.status === 204) return { status: 204, data: null };
  const text = await res.text();
  let data = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = { raw: text };
    }
  }
  if (!res.ok) {
    throw new Error(`BFF ${path} HTTP ${res.status}: ${text.slice(0, 300)}`);
  }
  return { status: res.status, data };
}

async function sendHeartbeat() {
  try {
    await postWorkerJson("/internal/worker/heartbeat", {
      workerId: WORKER_ID,
      hostname: hostname(),
      platform: platform(),
      arch: arch(),
      encoder: resolvedEncoder,
      concurrency: CONCURRENCY,
      status: currentJobId ? "busy" : "idle",
      currentJobId,
    });
  } catch (err) {
    logWarn(`Heartbeat failed: ${err instanceof Error ? err.message : String(err)}`);
  }
}

// ---------------------------------------------------------------------------
// Zero-Dependency Streaming Aliyun OSS PUT (HMAC-SHA1)
// ---------------------------------------------------------------------------

function sanitizeDownloadFilename(rawName) {
  const base = String(rawName || "b50")
    .replace(/\.mp4$/i, "")
    .replace(/[^A-Za-z0-9._-]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 48);
  const stem = base || "video";
  return stem.toLowerCase().startsWith("b50") ? `${stem}.mp4` : `b50-${stem}.mp4`;
}

function ossHeadObject(objectKey) {
  return new Promise((resolvePromise, reject) => {
    const cleanKey = objectKey.replace(/^\/+/, "");
    const dateStr = new Date().toUTCString();
    const canonicalResource = `/${OSS_BUCKET}/${cleanKey}`;
    const stringToSign = `HEAD\n\n\n${dateStr}\n${canonicalResource}`;
    const signature = createHmac("sha1", OSS_ACCESS_KEY_SECRET)
      .update(stringToSign, "utf8")
      .digest("base64");

    const encodedPath = `/${cleanKey
      .split("/")
      .map((seg) => encodeURIComponent(seg))
      .join("/")}`;

    const req = https.request(
      {
        hostname: `${OSS_BUCKET}.${OSS_ENDPOINT_HOST}`,
        port: 443,
        path: encodedPath,
        method: "HEAD",
        headers: {
          Date: dateStr,
          Authorization: `OSS ${OSS_ACCESS_KEY_ID}:${signature}`,
        },
        timeout: 15_000,
      },
      (res) => {
        res.resume();
        res.on("end", () => {
          if (res.statusCode === 200) {
            resolvePromise({
              exists: true,
              sizeBytes: Number(res.headers["content-length"] || 0),
            });
          } else if (res.statusCode === 404) {
            resolvePromise({ exists: false, sizeBytes: 0 });
          } else {
            reject(new Error(`OSS HEAD ${cleanKey} HTTP ${res.statusCode}`));
          }
        });
      },
    );
    req.on("timeout", () => req.destroy(new Error(`OSS HEAD ${cleanKey} timed out`)));
    req.on("error", reject);
    req.end();
  });
}

function uploadFileToOssOnce({ localPath, objectKey, downloadFilename, contentType = "video/mp4", cacheControl }) {
  return new Promise(async (resolvePromise, reject) => {
    try {
      const info = await stat(localPath);
      const dateStr = new Date().toUTCString();
      const canonicalResource = `/${OSS_BUCKET}/${objectKey.replace(/^\/+/, "")}`;
      const stringToSign = `PUT\n\n${contentType}\n${dateStr}\n${canonicalResource}`;
      const signature = createHmac("sha1", OSS_ACCESS_KEY_SECRET)
        .update(stringToSign, "utf8")
        .digest("base64");

      const encodedPath = `/${objectKey
        .replace(/^\/+/, "")
        .split("/")
        .map((seg) => encodeURIComponent(seg))
        .join("/")}`;

      const headers = {
        Date: dateStr,
        "Content-Type": contentType,
        "Content-Length": info.size,
        Authorization: `OSS ${OSS_ACCESS_KEY_ID}:${signature}`,
      };
      if (downloadFilename) {
        headers["Content-Disposition"] = `attachment; filename="${downloadFilename}"`;
      }
      if (cacheControl) {
        headers["Cache-Control"] = cacheControl;
      }

      const req = https.request(
        {
          hostname: `${OSS_BUCKET}.${OSS_ENDPOINT_HOST}`,
          port: 443,
          path: encodedPath,
          method: "PUT",
          headers,
          timeout: 180_000,
        },
        (res) => {
          const chunks = [];
          res.on("data", (d) => chunks.push(d));
          res.on("end", () => {
            if (res.statusCode && res.statusCode >= 200 && res.statusCode < 300) {
              resolvePromise({ sizeBytes: info.size, etag: res.headers.etag || "" });
            } else {
              const body = Buffer.concat(chunks).toString("utf8").slice(0, 400);
              reject(new Error(`OSS PUT HTTP ${res.statusCode}: ${body}`));
            }
          });
        },
      );

      req.on("timeout", () => {
        req.destroy(new Error("OSS PUT timed out after 180s"));
      });
      req.on("error", reject);

      const stream = createReadStream(localPath);
      stream.on("error", (err) => {
        req.destroy(err);
        reject(err);
      });
      stream.pipe(req);
    } catch (err) {
      reject(err);
    }
  });
}

async function uploadFileToOssWithRetry(opts, isCancelledFn) {
  let lastErr;
  for (let attempt = 1; attempt <= 3; attempt++) {
    if (isCancelledFn()) throw new Error("Job cancelled before OSS upload");
    try {
      return await uploadFileToOssOnce(opts);
    } catch (err) {
      lastErr = err;
      logWarn(`OSS upload attempt ${attempt}/3 failed: ${err instanceof Error ? err.message : String(err)}`);
      if (attempt < 3) await sleep(1500 * attempt);
    }
  }
  throw lastErr;
}

// ---------------------------------------------------------------------------
// Child Process Management & Render Orchestration
// ---------------------------------------------------------------------------

function killChild(proc) {
  if (!proc || proc.killed || proc.exitCode !== null) return;
  try {
    proc.kill("SIGTERM");
    setTimeout(() => {
      if (proc.exitCode === null) {
        try {
          proc.kill("SIGKILL");
        } catch {
          // ignore
        }
      }
    }, 3000).unref();
  } catch {
    // ignore
  }
}

function killAllActiveChildren() {
  for (const proc of activeChildren) {
    killChild(proc);
  }
}

function countVisibleSongs(b50) {
  const b35 = (b50.b35 || []).filter((e) => !e.hidden);
  const b15 = (b50.b15 || []).filter((e) => !e.hidden);
  return b35.length + b15.length;
}

const B50_CDN_BASE = "https://b50-cdn.bakapiano.com/maimai";
const B50_CDN_REFERER = "https://b50.bakapiano.com/";
const B50_CDN_COOLDOWN_MS = 60_000;
let b50CdnCooldownUntil = 0;

function isB50CdnHealthy() {
  return Date.now() >= b50CdnCooldownUntil;
}

function tripB50CdnCooldown() {
  b50CdnCooldownUntil = Date.now() + B50_CDN_COOLDOWN_MS;
}

/**
 * Pre-warms missing song covers into WORKER_ROOT/.cache/covers/<lxnsMusicId>.img
 * prioritizing b50-cdn.bakapiano.com (with 60s circuit-breaker cooldown) and
 * gracefully degrading to assets2.lxns.net -> assets.lxns.net -> diving-fish -> Score Hub.
 */
async function prewarmDomesticCovers(b50, ctx) {
  const entries = [...(b50.b35 || []), ...(b50.b15 || [])].filter((e) => !e.hidden);
  const coversDir = join(WORKER_ROOT, ".cache", "covers");
  await mkdir(coversDir, { recursive: true });

  const missing = [];
  const seenIds = new Set();
  for (const entry of entries) {
    const lxId = Number(entry.lxnsMusicId) || Number(entry.musicId) % 10000;
    if (!lxId || seenIds.has(lxId)) continue;
    seenIds.add(lxId);
    const cachePath = join(coversDir, `${lxId}.img`);
    try {
      const s = await stat(cachePath);
      if (s.size > 500) continue;
    } catch {
      // missing
    }
    missing.push({ lxId, musicId: String(entry.musicId || lxId), cachePath });
  }

  if (missing.length === 0) return;

  let fetched = 0;
  const queue = [...missing];
  const workers = Array.from({ length: Math.min(8, queue.length) }, async () => {
    while (queue.length > 0 && !ctx.cancelled) {
      const item = queue.shift();
      if (!item) break;
      const padded = item.musicId.padStart(5, "0");
      const candidates = [
        ...(isB50CdnHealthy()
          ? [{ url: `${B50_CDN_BASE}/jacket/${item.lxId}.png`, isPrimaryCdn: true, timeoutMs: 8_000 }]
          : []),
        { url: `https://assets2.lxns.net/maimai/jacket/${item.lxId}.png`, isPrimaryCdn: false, timeoutMs: 12_000 },
        { url: `https://assets.lxns.net/maimai/jacket/${item.lxId}.png`, isPrimaryCdn: false, timeoutMs: 12_000 },
        { url: `https://www.diving-fish.com/covers/${padded}.png`, isPrimaryCdn: false, timeoutMs: 12_000 },
        { url: `https://api.maiscorehub.bakapiano.com/api/v1/covers/${item.musicId}`, isPrimaryCdn: false, timeoutMs: 12_000 },
      ];
      for (const candidate of candidates) {
        try {
          const headers = {
            "User-Agent": "maimai-b50-video-studio/1.0",
            ...(candidate.isPrimaryCdn ? { Referer: B50_CDN_REFERER } : {}),
          };
          const res = await fetch(candidate.url, {
            headers,
            signal: AbortSignal.timeout(candidate.timeoutMs),
          });
          if (!res.ok) {
            if (candidate.isPrimaryCdn && res.status !== 404) {
              tripB50CdnCooldown();
            }
            continue;
          }
          const buf = Buffer.from(await res.arrayBuffer());
          if (buf.length > 500) {
            if (candidate.isPrimaryCdn) {
              b50CdnCooldownUntil = 0;
            }
            await writeFile(item.cachePath, buf);
            fetched += 1;
            break;
          }
        } catch {
          if (candidate.isPrimaryCdn) {
            tripB50CdnCooldown();
          }
          // try next domestic mirror
        }
      }
    }
  });
  await Promise.all(workers);
  ctx.logs.push(`[cache] Pre-warmed ${fetched}/${missing.length} domestic cover(s)`);
}

function applyResolutionAndFps(b50, jobMeta) {
  const settings = { ...(b50.settings || {}) };
  if (typeof jobMeta.resolution === "string") {
    if (jobMeta.resolution === "720p") {
      settings.width = 1280;
      settings.height = 720;
    } else if (jobMeta.resolution === "1080p") {
      settings.width = 1920;
      settings.height = 1080;
    }
  }
  if (Number.isFinite(Number(jobMeta.fps)) && Number(jobMeta.fps) > 0) {
    settings.fps = Number(jobMeta.fps);
  }
  b50.settings = settings;
}

function runCliStep(ctx, label, cliName, extraArgs) {
  return new Promise((resolvePromise, reject) => {
    if (ctx.cancelled || shuttingDown) {
      reject(new Error("Render job cancelled"));
      return;
    }

    let invocation;
    try {
      invocation = resolveCliBinary(WORKER_ROOT, cliName);
    } catch (err) {
      reject(err);
      return;
    }

    const proc = spawn(invocation.execPath, [...invocation.baseArgs, ...extraArgs], {
      cwd: WORKER_ROOT,
      stdio: ["ignore", "pipe", "pipe"],
      env: {
        ...process.env,
        B50_VIDEO_ENCODER: resolvedEncoder,
        B50_VT_QUALITY: CLOUD_VT_QUALITY,
      },
    });
    activeChildren.add(proc);

    let stderrTail = "";
    const pushLines = (chunk, isErr) => {
      const text = chunk.toString("utf8");
      if (isErr) stderrTail = (stderrTail + text).slice(-1200);
      for (const rawLine of text.split(/\r?\n/)) {
        const line = rawLine.trim();
        if (!line) continue;
        ctx.logs.push(`[${label}] ${line}`);
        if (ctx.logs.length > MAX_LOGS) {
          ctx.logs.splice(0, ctx.logs.length - MAX_LOGS);
        }
      }
    };

    proc.stdout?.on("data", (c) => pushLines(c, false));
    proc.stderr?.on("data", (c) => pushLines(c, true));

    proc.on("error", (err) => {
      activeChildren.delete(proc);
      reject(err);
    });
    proc.on("close", (code) => {
      activeChildren.delete(proc);
      if (ctx.cancelled) {
        reject(new Error("Render job cancelled"));
      } else if (code === 0) {
        resolvePromise();
      } else {
        reject(new Error(`${label} exited ${code}${stderrTail ? `: ${stderrTail.trim()}` : ""}`));
      }
    });
  });
}

async function processJob(claimPayload) {
  const job = claimPayload?.job;
  if (!job?.id) {
    logWarn(`Invalid claim payload: ${JSON.stringify(claimPayload).slice(0, 200)}`);
    return;
  }

  const jobId = job.id;
  currentJobId = jobId;
  const jobDir = join(TMP_ROOT, jobId);
  const clipsDir = join(jobDir, "clips");
  const t0 = Date.now();

  const jobAbortController = new AbortController();
  activeJobAbortController = jobAbortController;

  const ctx = {
    jobId,
    status: "running",
    phase: "intro",
    completedSteps: 0,
    totalSteps: Math.max(3, Number(job.totalSteps) || 52),
    currentTask: "正在下载渲染任务数据...",
    logs: [],
    cancelled: false,
  };

  let progressBusy = false;
  async function pushProgress(force = false) {
    if (progressBusy && !force) return;
    progressBusy = true;
    try {
      const { data } = await postWorkerJson(`/internal/worker/jobs/${encodeURIComponent(jobId)}/progress`, {
        workerId: WORKER_ID,
        status: ctx.status,
        phase: ctx.phase,
        completedSteps: ctx.completedSteps,
        totalSteps: ctx.totalSteps,
        currentTask: ctx.currentTask,
        logs: ctx.logs.slice(-40),
        leaseMs: LEASE_MS,
      });
      if (data?.cancelRequested && !ctx.cancelled) {
        log(`Job ${jobId} cancel requested by user — aborting active processes`);
        ctx.cancelled = true;
        jobAbortController.abort();
        killAllActiveChildren();
      }
    } catch (err) {
      logWarn(`Progress report failed for ${jobId}: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      progressBusy = false;
    }
  }

  const progressTimer = setInterval(() => {
    void pushProgress(false);
  }, PROGRESS_INTERVAL_MS);

  log(`Claimed job ${jobId} (user=${job.userDisplayName || job.userSub || "unknown"}, res=${job.resolution || "1080p"}, fps=${job.fps || 60})`);
  void sendHeartbeat();

  try {
    await mkdir(clipsDir, { recursive: true });
    await pushProgress(true);

    // 1. Download b50.json input
    const inputUrl = claimPayload.inputUrl || `/api/internal/worker/jobs/${encodeURIComponent(jobId)}/input`;
    const inputRes = await workerFetch(inputUrl, { method: "GET" }, 30_000);
    if (!inputRes.ok) {
      throw new Error(`Failed to fetch job input (${inputRes.status})`);
    }
    const b50 = await inputRes.json();
    if (!b50 || !b50.user || !Array.isArray(b50.b15) || !Array.isArray(b50.b35)) {
      throw new Error("Invalid job b50.json payload");
    }

    applyResolutionAndFps(b50, job);

    // Optional custom skin zip from worker skin endpoint
    const skinUrl =
      claimPayload.skinUrl ||
      (job.hasSkinZip ? `/api/internal/worker/jobs/${encodeURIComponent(jobId)}/skin` : null);
    if (skinUrl) {
      const skinRes = await workerFetch(skinUrl, { method: "GET" }, 60_000);
      if (skinRes.ok) {
        const skinBuf = Buffer.from(await skinRes.arrayBuffer());
        if (skinBuf.length >= 22) {
          const skinZipPath = join(jobDir, "custom-skin.zip");
          await writeFile(skinZipPath, skinBuf);
          b50.skin = { ...(b50.skin || {}), localPath: skinZipPath };
          ctx.logs.push(`[skin] Downloaded custom skin zip (${(skinBuf.length / 1024).toFixed(1)} KB)`);
        }
      }
    }

    const songCount = countVisibleSongs(b50);
    if (songCount <= 0) {
      throw new Error("No visible songs in b50.json");
    }
    ctx.totalSteps = songCount + 2; // intro/slides + N songs + merge

    const b50JsonPath = join(jobDir, "b50.json");
    await writeFile(b50JsonPath, JSON.stringify(b50), "utf8");

    // Pre-warm missing covers directly from domestic CN mirrors so clips never stall on blocked workers.dev
    ctx.currentTask = "正在预热曲绘缓存...";
    await pushProgress(true);
    await prewarmDomesticCovers(b50, ctx);
    if (ctx.cancelled) throw new Error("Render job cancelled");

    const cpuCores = Math.max(1, cpus().length);
    const ffmpegThreads = Math.max(1, Math.floor(cpuCores / CONCURRENCY));
    const encoderArgs = ["--encoder", resolvedEncoder];

    // 2. Render text slides (OP / ED / unified slides)
    ctx.phase = "intro";
    ctx.currentTask = "正在渲染片头/文字卡片...";
    await pushProgress(true);
    await runCliStep(ctx, "intro", "render-intro-cli", [
      "--input",
      b50JsonPath,
      "--out-dir",
      clipsDir,
      "--preset",
      FFMPEG_PRESET,
      ...encoderArgs,
    ]);
    ctx.completedSteps += 1;
    await pushProgress(true);

    // 3. Render song clips via persistent compiled worker pool (amortizes fonts, 11 WAVs & skin PNGs)
    ctx.phase = "clips";
    const orderIndices = Array.from({ length: songCount }, (_, idx) => idx + 1);
    await runClipWorkerPool({
      projectRoot: WORKER_ROOT,
      b50Args: { input: b50JsonPath },
      outDir: clipsDir,
      orderIndices,
      concurrency: CONCURRENCY,
      preset: FFMPEG_PRESET,
      encoder: resolvedEncoder,
      ffmpegThreads,
      env: {
        B50_VIDEO_ENCODER: resolvedEncoder,
        B50_VT_QUALITY: CLOUD_VT_QUALITY,
      },
      signal: jobAbortController.signal,
      onLog: (workerIdx, line) => {
        ctx.logs.push(`[w${workerIdx + 1}] ${line}`);
        if (ctx.logs.length > MAX_LOGS) {
          ctx.logs.splice(0, ctx.logs.length - MAX_LOGS);
        }
      },
      onClipStart: (orderIndex) => {
        ctx.currentTask = `正在渲染第 ${orderIndex}/${songCount} 首谱面片段 (${resolvedEncoder})...`;
      },
      onClipDone: () => {
        ctx.completedSteps += 1;
        void pushProgress(true);
      },
    });

    if (ctx.cancelled) throw new Error("Render job cancelled");

    // 4. Zero-drift single AAC merge
    ctx.phase = "merge";
    ctx.currentTask = "正在进行无损视频流 + 零漂移音频合成...";
    await pushProgress(true);
    const outputPath = join(jobDir, "b50.mp4");
    await runCliStep(ctx, "merge", "merge", [
      "--input",
      b50JsonPath,
      "--clips-dir",
      clipsDir,
      "--output",
      outputPath,
    ]);

    if (ctx.cancelled) throw new Error("Render job cancelled");

    // 5. Stream MP4 directly to Aliyun OSS (zero Server 5 proxy bandwidth)
    ctx.status = "uploading";
    ctx.phase = "uploading";
    ctx.currentTask = "正在上传成品 MP4 至阿里云 OSS...";
    await pushProgress(true);

    const objectKey = `exports/b50-video/${jobId}.mp4`;
    const downloadFilename = sanitizeDownloadFilename(
      job.outputFilename || b50.user?.username || b50.user?.displayName || jobId,
    );
    const uploadRes = await uploadFileToOssWithRetry(
      { localPath: outputPath, objectKey, downloadFilename },
      () => ctx.cancelled,
    );

    ctx.completedSteps = ctx.totalSteps;
    ctx.currentTask = `渲染完成 (${(uploadRes.sizeBytes / (1024 * 1024)).toFixed(1)} MB)`;
    ctx.logs.push(
      `[oss] Uploaded ${objectKey} (${(uploadRes.sizeBytes / (1024 * 1024)).toFixed(1)} MB) in ${((Date.now() - t0) / 1000).toFixed(1)}s total`,
    );

    await postWorkerJson(`/internal/worker/jobs/${encodeURIComponent(jobId)}/complete`, {
      workerId: WORKER_ID,
      outputObjectKey: objectKey,
      outputFilename: downloadFilename,
      outputSizeBytes: uploadRes.sizeBytes,
      logs: ctx.logs.slice(-60),
    });

    log(
      `Completed job ${jobId} -> oss://${OSS_BUCKET}/${objectKey} (${(uploadRes.sizeBytes / (1024 * 1024)).toFixed(1)} MB, ${((Date.now() - t0) / 1000).toFixed(1)}s)`,
    );

    // Bonus: enqueue cached songs from this job for idle preview-audio M4A backfill (0 remote fetches)
    enqueuePostJobCachedAudio(b50);
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : String(err);
    if (ctx.cancelled) {
      log(`Job ${jobId} aborted due to user cancellation.`);
    } else {
      logErr(`Job ${jobId} failed: ${errMsg}`);
    }
    try {
      await postWorkerJson(`/internal/worker/jobs/${encodeURIComponent(jobId)}/fail`, {
        workerId: WORKER_ID,
        error: errMsg.slice(0, 1500),
        cancelled: ctx.cancelled,
        logs: ctx.logs.slice(-60),
      });
    } catch (reportErr) {
      logErr(`Failed to report job failure for ${jobId}: ${reportErr instanceof Error ? reportErr.message : String(reportErr)}`);
    }
  } finally {
    clearInterval(progressTimer);
    jobAbortController.abort();
    if (activeJobAbortController === jobAbortController) {
      activeJobAbortController = null;
    }
    killAllActiveChildren();
    currentJobId = null;
    try {
      await rm(jobDir, { recursive: true, force: true });
    } catch (rmErr) {
      logWarn(`Failed to clean up ${jobDir}: ${rmErr instanceof Error ? rmErr.message : String(rmErr)}`);
    }
    void sendHeartbeat();
  }
}

// ---------------------------------------------------------------------------
// Background Lazy Preview-Audio M4A Transcoder (nice -n 15, strictly serial)
// ---------------------------------------------------------------------------

function enqueuePostJobCachedAudio(b50) {
  const entries = [...(b50.b35 || []), ...(b50.b15 || [])].filter((e) => !e.hidden);
  for (const entry of entries) {
    const id = Number(entry.lxnsMusicId) || Number(entry.musicId) % 10000;
    if (!Number.isInteger(id) || id <= 0 || id > 99999) continue;
    if (postJobAudioQueuedSet.has(id)) continue;
    postJobAudioQueuedSet.add(id);
    postJobAudioQueue.push(id);
  }
}

async function ensureCachedMusicMp3Polite(lxnsMusicId, allowRemoteFetch) {
  const musicDir = join(WORKER_ROOT, ".cache", "music");
  await mkdir(musicDir, { recursive: true });
  const cachePath = join(musicDir, `${lxnsMusicId}.mp3`);
  try {
    const info = await stat(cachePath);
    if (info.size > 1000) return { path: cachePath, fromCache: true };
  } catch {
    // not cached yet
  }

  if (!allowRemoteFetch) {
    return null;
  }

  // Enforce >= 2s spacing between remote MP3 fetches so upstream mirrors are never hammered
  const now = Date.now();
  const waitMs = lastRemoteAudioFetchMs + AUDIO_FETCH_SPACING_MS - now;
  if (waitMs > 0) {
    await sleep(waitMs);
  }
  if (shuttingDown) return null;
  lastRemoteAudioFetchMs = Date.now();

  const candidates = [
    ...(isB50CdnHealthy()
      ? [{ url: `${B50_CDN_BASE}/music/${lxnsMusicId}.mp3`, isPrimaryCdn: true, timeoutMs: 25_000 }]
      : []),
    { url: `https://assets2.lxns.net/maimai/music/${lxnsMusicId}.mp3`, isPrimaryCdn: false, timeoutMs: 35_000 },
  ];

  let lastStatus = "network_error";
  for (const candidate of candidates) {
    try {
      const headers = {
        "User-Agent": "maimai-b50-video-studio/1.0",
        ...(candidate.isPrimaryCdn ? { Referer: B50_CDN_REFERER } : {}),
      };
      const res = await fetch(candidate.url, {
        headers,
        signal: AbortSignal.timeout(candidate.timeoutMs),
      });
      if (!res.ok) {
        lastStatus = `HTTP ${res.status}`;
        if (candidate.isPrimaryCdn && res.status !== 404) {
          tripB50CdnCooldown();
        }
        continue;
      }
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length > 1000) {
        if (candidate.isPrimaryCdn) {
          b50CdnCooldownUntil = 0;
        }
        const tmpMp3 = `${cachePath}.tmp.${process.pid}.${Date.now()}`;
        await writeFile(tmpMp3, buf);
        await rename(tmpMp3, cachePath);
        return { path: cachePath, fromCache: false };
      }
    } catch (err) {
      lastStatus = err instanceof Error ? err.message : String(err);
      if (candidate.isPrimaryCdn) {
        tripB50CdnCooldown();
      }
    }
  }
  throw new Error(`Failed to fetch music/${lxnsMusicId}.mp3 (${lastStatus})`);
}

function transcodeMp3ToFaststartM4a(mp3Path, outM4aPath) {
  return new Promise((resolvePromise, reject) => {
    const ffArgs = [
      "-y",
      "-v",
      "error",
      "-i",
      mp3Path,
      "-vn",
      "-c:a",
      resolvedAudioCodec,
      "-b:a",
      "96k",
      "-movflags",
      "+faststart",
      outM4aPath,
    ];
    const useNice = platform() !== "win32";
    const cmd = useNice ? "nice" : FFMPEG_BIN;
    const args = useNice ? ["-n", "15", FFMPEG_BIN, ...ffArgs] : ffArgs;

    const proc = spawn(cmd, args, {
      stdio: ["ignore", "ignore", "pipe"],
      windowsHide: true,
    });
    activeChildren.add(proc);
    let stderr = "";
    proc.stderr?.on("data", (d) => {
      stderr = (stderr + d.toString("utf8")).slice(-800);
    });
    const timer = setTimeout(() => {
      killChild(proc);
      reject(new Error("Audio transcode timed out after 90s"));
    }, 90_000);
    timer.unref();
    proc.on("error", (err) => {
      clearTimeout(timer);
      activeChildren.delete(proc);
      reject(err);
    });
    proc.on("close", (code) => {
      clearTimeout(timer);
      activeChildren.delete(proc);
      if (code === 0) {
        resolvePromise();
      } else {
        reject(new Error(`ffmpeg ${resolvedAudioCodec} exited ${code}: ${stderr.trim()}`));
      }
    });
  });
}

async function ensurePreviewAudioOnOss(lxnsMusicId, { allowRemoteFetch }) {
  const objectKey = `preview-audio/${lxnsMusicId}.m4a`;
  const existing = await ossHeadObject(objectKey);
  if (existing.exists && existing.sizeBytes > 1000) {
    return { status: "already_exists", sizeBytes: existing.sizeBytes };
  }

  const mp3Info = await ensureCachedMusicMp3Polite(lxnsMusicId, allowRemoteFetch);
  if (!mp3Info) {
    return { status: "skipped_not_cached", sizeBytes: 0 };
  }

  const tmpM4a = join(TMP_ROOT, `preview-audio-${lxnsMusicId}-${Date.now()}.m4a`);
  try {
    await transcodeMp3ToFaststartM4a(mp3Info.path, tmpM4a);
    const uploadRes = await uploadFileToOssWithRetry(
      {
        localPath: tmpM4a,
        objectKey,
        contentType: "audio/mp4",
        cacheControl: "public, max-age=31536000, immutable",
      },
      () => shuttingDown,
    );
    return {
      status: "uploaded",
      sizeBytes: uploadRes.sizeBytes,
      fromCache: mp3Info.fromCache,
    };
  } finally {
    await rm(tmpM4a, { force: true }).catch(() => {});
  }
}

async function pollLazyAudioOnce() {
  if (shuttingDown || currentJobId || audioWorkerBusy) return;
  audioWorkerBusy = true;
  try {
    // 1. Prioritize explicit on-demand lazy transcode requests from BFF
    let claimedId = null;
    try {
      const { status, data } = await postWorkerJson("/internal/worker/claim-audio", {
        workerId: WORKER_ID,
      });
      if (status === 200) {
        const rawId = data?.lxnsMusicId ?? data?.job?.lxnsMusicId;
        if (Number.isInteger(Number(rawId)) && Number(rawId) > 0) {
          claimedId = Number(rawId);
        }
      }
    } catch (err) {
      logWarn(`Audio claim poll error: ${err instanceof Error ? err.message : String(err)}`);
    }

    if (claimedId !== null) {
      const t0 = Date.now();
      try {
        const res = await ensurePreviewAudioOnOss(claimedId, { allowRemoteFetch: true });
        await postWorkerJson("/internal/worker/complete-audio", {
          workerId: WORKER_ID,
          lxnsMusicId: claimedId,
          status: "ready",
          sizeBytes: res.sizeBytes,
        });
        log(
          `[PreviewAudio] #${claimedId} -> ready (${res.status}, ${(res.sizeBytes / 1024).toFixed(0)} KB, ${((Date.now() - t0) / 1000).toFixed(2)}s)`,
        );
      } catch (err) {
        const errMsg = err instanceof Error ? err.message : String(err);
        logWarn(`[PreviewAudio] #${claimedId} failed: ${errMsg}`);
        try {
          await postWorkerJson("/internal/worker/complete-audio", {
            workerId: WORKER_ID,
            lxnsMusicId: claimedId,
            status: "failed",
            error: errMsg.slice(0, 500),
          });
        } catch (reportErr) {
          logWarn(
            `[PreviewAudio] Failed to report failure for #${claimedId}: ${reportErr instanceof Error ? reportErr.message : String(reportErr)}`,
          );
        }
      }
      return;
    }

    // 2. When completely idle, opportunistically backfill locally-cached songs from recent video jobs (0 remote fetches)
    if (postJobAudioQueue.length > 0 && !currentJobId && !shuttingDown) {
      const nextId = postJobAudioQueue.shift();
      if (nextId !== undefined) {
        try {
          const res = await ensurePreviewAudioOnOss(nextId, { allowRemoteFetch: false });
          if (res.status === "uploaded") {
            log(
              `[PreviewAudio] Backfilled cached #${nextId} -> preview-audio/${nextId}.m4a (${(res.sizeBytes / 1024).toFixed(0)} KB)`,
            );
          }
        } catch (err) {
          logWarn(
            `[PreviewAudio] Backfill #${nextId} skipped: ${err instanceof Error ? err.message : String(err)}`,
          );
        }
      }
    }
  } finally {
    audioWorkerBusy = false;
  }
}

// ---------------------------------------------------------------------------
// Main Daemon Loop & Graceful Shutdown
// ---------------------------------------------------------------------------

function handleShutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  log(`Received ${signal} — stopping poll loop and cleaning up active child processes...`);
  activeJobAbortController?.abort();
  killAllActiveChildren();
  setTimeout(() => process.exit(0), 5000).unref();
}

process.on("SIGINT", () => handleShutdown("SIGINT"));
process.on("SIGTERM", () => handleShutdown("SIGTERM"));

async function main() {
  log(`Starting B50 Cloud Worker id=${WORKER_ID} root=${WORKER_ROOT} bff=${BFF_BASE_URL} oss=${OSS_BUCKET}.${OSS_ENDPOINT_HOST}`);
  await mkdir(TMP_ROOT, { recursive: true });
  resolvedEncoder = await detectEncoder();
  resolvedAudioCodec = await detectAudioCodec();
  log(`Hardware encoder ready: ${resolvedEncoder} (concurrency=${CONCURRENCY}, cpus=${cpus().length}, audioCodec=${resolvedAudioCodec}, vtQuality=${CLOUD_VT_QUALITY})`);

  await sendHeartbeat();
  const hbTimer = setInterval(() => {
    if (!shuttingDown) void sendHeartbeat();
  }, HEARTBEAT_MS);
  hbTimer.unref();

  const audioTimer = setInterval(() => {
    if (!shuttingDown && !currentJobId && !audioWorkerBusy) {
      void pollLazyAudioOnce();
    }
  }, AUDIO_POLL_MS);
  audioTimer.unref();

  while (!shuttingDown) {
    try {
      const { status, data } = await postWorkerJson("/internal/worker/claim", {
        workerId: WORKER_ID,
        encoder: resolvedEncoder,
        concurrency: CONCURRENCY,
        leaseMs: LEASE_MS,
      });
      if (status === 200 && data?.job?.id) {
        await processJob(data);
        continue;
      }
    } catch (err) {
      logWarn(`Claim poll error: ${err instanceof Error ? err.message : String(err)}`);
    }
    await sleep(POLL_MS);
  }

  clearInterval(hbTimer);
  clearInterval(audioTimer);
  log("Worker exited cleanly.");
}

main().catch((err) => {
  logErr(`Fatal startup error: ${err instanceof Error ? err.stack || err.message : String(err)}`);
  process.exit(1);
});
