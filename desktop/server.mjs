#!/usr/bin/env node
/**
 * maimai B50 Video Studio — Lightweight Desktop Local Bridge Server
 *
 * Pure Node 22 ESM (zero extra runtime dependencies, ZERO GitHub dependency).
 * Bound strictly to 127.0.0.1. Serves built `editor/dist` static files and
 * exposes `/local-api/*` for:
 *   - Hardware encoder detection (`h264_nvenc`, `h264_videotoolbox`, `h264_qsv`, `h264_amf`, `libx264`)
 *   - Direct CORS-free domestic Prober & Cover fetching (水鱼 / 落雪 / Score Hub)
 *   - Local CPU/GPU multi-process B50 rendering with SSE progress streaming
 *   - Native folder reveal (Windows Explorer / macOS Finder / Linux xdg-open)
 */

import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readdir, readFile, stat, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { arch, cpus, homedir, platform } from "node:os";
import { dirname, extname, join, normalize, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const PORTABLE_APP_DIR = process.env.B50_PORTABLE_ROOT
  ? resolve(process.env.B50_PORTABLE_ROOT)
  : existsSync(join(__dirname, "bin", "render-clip-cli.cjs"))
    ? __dirname
    : null;
const IS_PORTABLE = Boolean(PORTABLE_APP_DIR);
const PROJECT_ROOT = PORTABLE_APP_DIR || resolve(__dirname, "..");
const VERSION = "0.2.1";

const MAX_JSON_BODY_BYTES = 30 * 1024 * 1024; // 30 MB (b50.json + optional 15MB skin zip base64)
const MAX_PROBER_BODY_BYTES = 64 * 1024; // 64 KB
const MAX_JOB_LOGS = 200;

function parseCliArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (!arg.startsWith("--")) continue;
    const eq = arg.indexOf("=");
    if (eq !== -1) {
      out[arg.slice(2, eq)] = arg.slice(eq + 1);
    } else if (i + 1 < argv.length && !argv[i + 1].startsWith("--")) {
      out[arg.slice(2)] = argv[++i];
    } else {
      out[arg.slice(2)] = "true";
    }
  }
  return out;
}

const cliArgs = parseCliArgs(process.argv.slice(2));
const HOST = cliArgs.host || process.env.B50_DESKTOP_HOST || "127.0.0.1";
const PORT =
  cliArgs.port !== undefined
    ? Number(cliArgs.port)
    : process.env.B50_DESKTOP_PORT !== undefined
      ? Number(process.env.B50_DESKTOP_PORT)
      : process.env.PORT !== undefined
        ? Number(process.env.PORT)
        : 9075;
const EDITOR_DIST_DIR = resolve(
  PROJECT_ROOT,
  cliArgs["editor-dist"] || process.env.B50_EDITOR_DIST || "editor/dist",
);
function resolveDefaultOutputDir() {
  const explicit = cliArgs["out-dir"] || process.env.B50_DEFAULT_OUT_DIR || process.env.B50_OUTPUT_DIR;
  if (explicit) return resolve(PROJECT_ROOT, explicit);
  const lowerRoot = PROJECT_ROOT.toLowerCase();
  if (
    IS_PORTABLE &&
    (lowerRoot.includes("\\programs\\") ||
      lowerRoot.includes("\\program files") ||
      existsSync(resolve(PROJECT_ROOT, "..", "..", "Uninstall.exe")))
  ) {
    return join(homedir(), "Videos", "maimai-b50-video-studio");
  }
  return resolve(PROJECT_ROOT, "out/desktop-renders");
}

const DEFAULT_OUTPUT_DIR = resolveDefaultOutputDir();
const READY_FILE = cliArgs["ready-file"] ? resolve(process.cwd(), cliArgs["ready-file"]) : "";
const SHOULD_OPEN_BROWSER = cliArgs.open === "true";
const CACHE_DIR = join(PROJECT_ROOT, ".cache");
const TSX_CLI_PATH = join(PROJECT_ROOT, "node_modules", "tsx", "dist", "cli.mjs");

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".otf": "font/otf",
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
  ".mp4": "video/mp4",
  ".wasm": "application/wasm",
  ".zip": "application/zip",
  ".txt": "text/plain; charset=utf-8",
};

const ENCODER_CATALOG = [
  { id: "h264_nvenc", label: "NVIDIA NVENC (GPU)", hardware: true, priority: 1 },
  { id: "h264_videotoolbox", label: "Apple VideoToolbox (GPU)", hardware: true, priority: 2 },
  { id: "h264_amf", label: "AMD AMF (GPU)", hardware: true, priority: 3 },
  { id: "h264_qsv", label: "Intel Quick Sync (GPU)", hardware: true, priority: 4 },
  { id: "h264_mf", label: "Windows MediaFoundation (GPU)", hardware: true, priority: 5 },
  { id: "libx264", label: "CPU Software (libx264)", hardware: false, priority: 99 },
];

// ---------------------------------------------------------------------------
// FFmpeg & Hardware Encoder Detection
// ---------------------------------------------------------------------------

function execCapture(cmd, args, timeoutMs = 5000) {
  return new Promise((resolvePromise) => {
    let stdout = "";
    let stderr = "";
    let finished = false;
    let proc;
    try {
      proc = spawn(cmd, args, {
        stdio: ["ignore", "pipe", "pipe"],
        windowsHide: true,
      });
    } catch (err) {
      resolvePromise({ code: -1, stdout: "", stderr: err.message });
      return;
    }

    const timer = setTimeout(() => {
      if (!finished) {
        finished = true;
        try {
          proc.kill("SIGKILL");
        } catch {
          // ignore
        }
        resolvePromise({ code: -2, stdout, stderr: `${stderr}\n[timeout after ${timeoutMs}ms]` });
      }
    }, timeoutMs);

    proc.stdout?.on("data", (chunk) => {
      stdout += chunk.toString("utf8");
    });
    proc.stderr?.on("data", (chunk) => {
      stderr += chunk.toString("utf8");
    });
    proc.on("error", (err) => {
      if (!finished) {
        finished = true;
        clearTimeout(timer);
        resolvePromise({ code: -1, stdout, stderr: err.message });
      }
    });
    proc.on("close", (code) => {
      if (!finished) {
        finished = true;
        clearTimeout(timer);
        resolvePromise({ code: code ?? -1, stdout, stderr });
      }
    });
  });
}

async function probeEncoderUsable(encoderId) {
  // Actually encode a tiny 1-frame 256x256 black frame to null muxer so we
  // verify real GPU/driver support instead of trusting FFmpeg compile flags.
  // Hardware Windows MediaFoundation MFTs require `-hw_encoding 1` (to reject
  // slow software MFT fallback) and `-pix_fmt nv12` for format negotiation.
  const isMf = encoderId === "h264_mf";
  const needsNv12 = isMf || encoderId === "h264_qsv";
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
      needsNv12 ? "nv12" : "yuv420p",
      "-c:v",
      encoderId,
      ...(isMf ? ["-hw_encoding", "1"] : []),
      "-f",
      "null",
      "-",
    ],
    4500,
  );
  return res.code === 0;
}

let cachedSystemInfo = null;

async function detectSystemCapabilities(forceRefresh = false) {
  if (cachedSystemInfo && !forceRefresh) return cachedSystemInfo;

  const cpuCores = Math.max(1, cpus().length);
  const verRes = await execCapture("ffmpeg", ["-version"], 4000);
  const ffmpegAvailable = verRes.code === 0;
  let ffmpegVersion = null;
  if (ffmpegAvailable) {
    const firstLine = verRes.stdout.split(/\r?\n/)[0] || "";
    const m = firstLine.match(/ffmpeg version\s+([^\s]+)/i);
    ffmpegVersion = m ? m[1] : firstLine.trim();
  }

  let compiledEncoderSet = new Set();
  if (ffmpegAvailable) {
    const encRes = await execCapture("ffmpeg", ["-hide_banner", "-encoders"], 4000);
    if (encRes.code === 0) {
      for (const item of ENCODER_CATALOG) {
        const re = new RegExp(`\\b${item.id}\\b`);
        if (re.test(encRes.stdout)) {
          compiledEncoderSet.add(item.id);
        }
      }
    }
  }

  const encoderDetails = await Promise.all(
    ENCODER_CATALOG.map(async (item) => {
      const compiled = compiledEncoderSet.has(item.id);
      if (!compiled) {
        return {
          id: item.id,
          label: item.label,
          hardware: item.hardware,
          compiled: false,
          available: false,
        };
      }
      // Always verify hardware encoders with a 1-frame null encode; trust libx264 if compiled (or verify quickly too)
      const usable = await probeEncoderUsable(item.id);
      return {
        id: item.id,
        label: item.label,
        hardware: item.hardware,
        compiled: true,
        available: usable,
      };
    }),
  );

  const usableEncoders = encoderDetails.filter((e) => e.available).map((e) => e.id);
  const compiledEncoders = encoderDetails.filter((e) => e.compiled).map((e) => e.id);
  const recommendedEncoder = usableEncoders[0] || "libx264";
  const hasHardware = encoderDetails.some((e) => e.hardware && e.available);
  const recommendedConcurrency = hasHardware
    ? Math.min(4, Math.max(2, Math.floor(cpuCores / 2)))
    : Math.min(3, Math.max(cpuCores >= 4 ? 2 : 1, Math.floor(cpuCores / 2)));

  cachedSystemInfo = {
    platform: platform(),
    arch: arch(),
    cpuCores,
    recommendedConcurrency,
    ffmpegAvailable,
    ffmpegVersion,
    encoders: usableEncoders,
    compiledEncoders,
    encoderDetails,
    recommendedEncoder,
    defaultOutputDir: DEFAULT_OUTPUT_DIR,
  };
  return cachedSystemInfo;
}

// ---------------------------------------------------------------------------
// HTTP Utilities
// ---------------------------------------------------------------------------

function setLocalCorsHeaders(res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, X-User-Token, Authorization");
  res.setHeader("Access-Control-Allow-Private-Network", "true");
}

function sendJson(res, statusCode, payload) {
  setLocalCorsHeaders(res);
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(body),
    "Cache-Control": "no-store",
  });
  res.end(body);
}

function readRequestBody(req, maxBytes) {
  return new Promise((resolvePromise, reject) => {
    const chunks = [];
    let total = 0;
    let rejected = false;

    req.on("data", (chunk) => {
      if (rejected) return;
      total += chunk.length;
      if (total > maxBytes) {
        rejected = true;
        reject(Object.assign(new Error(`Request body exceeds limit (${maxBytes} bytes)`), { statusCode: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      if (!rejected) resolvePromise(Buffer.concat(chunks));
    });
    req.on("error", (err) => {
      if (!rejected) reject(err);
    });
  });
}

async function readJsonBody(req, maxBytes = MAX_JSON_BODY_BYTES) {
  const buf = await readRequestBody(req, maxBytes);
  if (buf.length === 0) return {};
  try {
    return JSON.parse(buf.toString("utf8"));
  } catch {
    throw Object.assign(new Error("Invalid JSON request body"), { statusCode: 400 });
  }
}

function detectImageMime(buf) {
  if (buf.length >= 4 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    return "image/png";
  }
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return "image/jpeg";
  }
  if (
    buf.length >= 12 &&
    buf.subarray(0, 4).toString("ascii") === "RIFF" &&
    buf.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return "image/webp";
  }
  return "image/png";
}

// ---------------------------------------------------------------------------
// Direct Domestic Prober & Cover Proxy (Zero CORS, Zero GitHub)
// ---------------------------------------------------------------------------

async function handleDivingFishProxy(req, res) {
  const body = await readJsonBody(req, MAX_PROBER_BODY_BYTES);
  const payload = { b50: true, ...body };
  if (!payload.username && !payload.qq) {
    return sendJson(res, 400, { error: "Missing username or qq" });
  }
  try {
    const upstream = await fetch("https://www.diving-fish.com/api/maimaidxprober/query/player", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "User-Agent": "maimai-b50-desktop-studio/1.0",
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(20_000),
    });
    const text = await upstream.text();
    setLocalCorsHeaders(res);
    res.writeHead(upstream.status, {
      "Content-Type": upstream.headers.get("content-type") || "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    });
    res.end(text);
  } catch (err) {
    sendJson(res, 502, {
      error: "Failed to reach Diving-Fish API",
      detail: err instanceof Error ? err.message : String(err),
    });
  }
}

async function handleLxnsBestsProxy(req, res, urlObj) {
  const userToken = req.headers["x-user-token"];
  const authHeader = req.headers["authorization"];
  const friendCode = urlObj.searchParams.get("friendCode")?.trim() || "";

  let targetUrl = "https://maimai.lxns.net/api/v0/user/maimai/player/bests";
  const headers = {
    "User-Agent": "maimai-b50-desktop-studio/1.0",
    Accept: "application/json",
  };

  if (typeof userToken === "string" && userToken.trim()) {
    headers["X-User-Token"] = userToken.trim();
  } else if (typeof authHeader === "string" && authHeader.trim() && friendCode) {
    targetUrl = `https://maimai.lxns.net/api/v0/maimai/player/${encodeURIComponent(friendCode)}/bests`;
    headers["Authorization"] = authHeader.trim();
  } else {
    return sendJson(res, 400, {
      error: "Missing X-User-Token header (or Authorization + ?friendCode=...)",
    });
  }

  try {
    const upstream = await fetch(targetUrl, {
      method: "GET",
      headers,
      signal: AbortSignal.timeout(20_000),
    });
    const text = await upstream.text();
    setLocalCorsHeaders(res);
    res.writeHead(upstream.status, {
      "Content-Type": upstream.headers.get("content-type") || "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    });
    res.end(text);
  } catch (err) {
    sendJson(res, 502, {
      error: "Failed to reach Lxns API",
      detail: err instanceof Error ? err.message : String(err),
    });
  }
}

async function handleLxnsSongsProxy(_req, res) {
  const cachePath = join(CACHE_DIR, "lxns-songs-cache.json");
  try {
    const s = await stat(cachePath);
    if (Date.now() - s.mtimeMs < 6 * 3600 * 1000 && s.size > 1024) {
      const cached = await readFile(cachePath);
      setLocalCorsHeaders(res);
      res.writeHead(200, {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "public, max-age=3600",
        "X-Cache": "HIT",
      });
      res.end(cached);
      return;
    }
  } catch {
    // cache miss
  }

  try {
    const upstream = await fetch("https://maimai.lxns.net/api/v0/maimai/song/list", {
      headers: { "User-Agent": "maimai-b50-desktop-studio/1.0" },
      signal: AbortSignal.timeout(25_000),
    });
    const buf = Buffer.from(await upstream.arrayBuffer());
    if (upstream.ok && buf.length > 1024) {
      await mkdir(CACHE_DIR, { recursive: true });
      await writeFile(cachePath, buf).catch(() => {});
    }
    setLocalCorsHeaders(res);
    res.writeHead(upstream.status, {
      "Content-Type": upstream.headers.get("content-type") || "application/json; charset=utf-8",
      "Cache-Control": "public, max-age=3600",
      "X-Cache": "MISS",
    });
    res.end(buf);
  } catch (err) {
    sendJson(res, 502, {
      error: "Failed to fetch Lxns song list",
      detail: err instanceof Error ? err.message : String(err),
    });
  }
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

async function handleCoverProxy(_req, res, rawMusicId) {
  const musicId = rawMusicId.replace(/\.(png|jpg|jpeg|webp)$/i, "").trim();
  if (!/^\d{1,6}$/.test(musicId)) {
    return sendJson(res, 400, { error: "Invalid musicId" });
  }

  const coversDir = join(CACHE_DIR, "covers");
  const numericId = Number(musicId);
  const lxnsId = numericId >= 10000 && numericId < 100000 ? numericId % 10000 : numericId;
  const cachePath = join(coversDir, `${lxnsId}.img`);

  try {
    const s = await stat(cachePath);
    if (s.size > 500) {
      const buf = await readFile(cachePath);
      setLocalCorsHeaders(res);
      res.writeHead(200, {
        "Content-Type": detectImageMime(buf),
        "Content-Length": buf.length,
        "Cache-Control": "public, max-age=86400",
        "X-Cache": "HIT",
      });
      res.end(buf);
      return;
    }
  } catch {
    // cache miss
  }

  const padded = musicId.padStart(5, "0");
  const candidates = [
    ...(isB50CdnHealthy()
      ? [{ url: `${B50_CDN_BASE}/jacket/${lxnsId}.png`, isPrimaryCdn: true, timeoutMs: 8_000 }]
      : []),
    { url: `https://assets2.lxns.net/maimai/jacket/${lxnsId}.png`, isPrimaryCdn: false, timeoutMs: 15_000 },
    { url: `https://assets.lxns.net/maimai/jacket/${lxnsId}.png`, isPrimaryCdn: false, timeoutMs: 15_000 },
    { url: `https://www.diving-fish.com/covers/${padded}.png`, isPrimaryCdn: false, timeoutMs: 15_000 },
    { url: `https://api.maiscorehub.bakapiano.com/api/v1/covers/${musicId}`, isPrimaryCdn: false, timeoutMs: 15_000 },
  ];

  for (const candidate of candidates) {
    try {
      const headers = {
        "User-Agent": "maimai-b50-desktop-studio/1.0",
        ...(candidate.isPrimaryCdn ? { Referer: B50_CDN_REFERER } : {}),
      };
      const upstream = await fetch(candidate.url, {
        headers,
        signal: AbortSignal.timeout(candidate.timeoutMs),
      });
      if (!upstream.ok) {
        if (candidate.isPrimaryCdn && upstream.status !== 404) {
          tripB50CdnCooldown();
        }
        continue;
      }
      const buf = Buffer.from(await upstream.arrayBuffer());
      if (buf.length <= 500) continue;

      if (candidate.isPrimaryCdn) {
        b50CdnCooldownUntil = 0;
      }

      await mkdir(coversDir, { recursive: true });
      await writeFile(cachePath, buf).catch(() => {});

      setLocalCorsHeaders(res);
      res.writeHead(200, {
        "Content-Type": detectImageMime(buf),
        "Content-Length": buf.length,
        "Cache-Control": "public, max-age=86400",
        "X-Cache": "MISS",
      });
      res.end(buf);
      return;
    } catch {
      if (candidate.isPrimaryCdn) {
        tripB50CdnCooldown();
      }
      // try next fallback
    }
  }

  sendJson(res, 404, { error: `Cover not found for musicId ${musicId}` });
}

async function handleListLocalSkins(_req, res) {
  const skinsRoot = join(PROJECT_ROOT, "skins");
  if (!existsSync(skinsRoot)) {
    return sendJson(res, 200, { skins: [] });
  }
  try {
    const entries = await readdir(skinsRoot, { withFileTypes: true });
    const skins = [];
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const manifestPath = join(skinsRoot, entry.name, "skin.json");
      if (!existsSync(manifestPath)) continue;
      try {
        const parsed = JSON.parse(await readFile(manifestPath, "utf8"));
        skins.push({
          id: parsed.id || entry.name,
          name: parsed.name || entry.name,
          author: parsed.author || "",
          localPath: join(skinsRoot, entry.name),
        });
      } catch {
        // skip invalid manifest
      }
    }
    sendJson(res, 200, { skins });
  } catch (err) {
    sendJson(res, 500, { error: err instanceof Error ? err.message : String(err) });
  }
}

// ---------------------------------------------------------------------------
// Local Render Job Manager (Zero GitHub Dependency)
// ---------------------------------------------------------------------------

/** @type {Map<string, any>} */
const renderJobs = new Map();

function buildPlaybackOrderLocal(b50) {
  const b35Ordered = [...(b50.b35 || [])].filter((e) => !e.hidden).sort((a, b) => b.rank - a.rank);
  const b15Ordered = [...(b50.b15 || [])].filter((e) => !e.hidden).sort((a, b) => b.rank - a.rank);
  const defaultSongs = [...b35Ordered, ...b15Ordered];

  let orderedSongs = defaultSongs;
  if (Array.isArray(b50.timeline)) {
    const byPrimary = new Map();
    const byLxns = new Map();
    for (const entry of defaultSongs) {
      byPrimary.set(`${entry.section}:${String(entry.musicId)}:${entry.chartIndex}`, entry);
      if (Number.isFinite(entry.lxnsMusicId)) {
        byLxns.set(`${entry.section}:${String(entry.lxnsMusicId)}:${entry.chartIndex}`, entry);
      }
    }
    const used = new Set();
    const picked = [];
    for (const ref of b50.timeline) {
      if (!ref || ref.type !== "song") continue;
      const key = `${ref.section}:${String(ref.musicId)}:${ref.chartIndex}`;
      const entry = byPrimary.get(key) || byLxns.get(key);
      if (entry && !used.has(entry)) {
        used.add(entry);
        picked.push(entry);
      }
    }
    for (const entry of defaultSongs) {
      if (!used.has(entry)) {
        used.add(entry);
        picked.push(entry);
      }
    }
    orderedSongs = picked;
  }

  return orderedSongs.map((entry, idx) => ({
    orderIndex: idx + 1,
    entry,
  }));
}

function serializeJobState(job) {
  const nowMs = job.finishedAtMs ?? Date.now();
  const elapsedSec = Number(((nowMs - job.startedAtMs) / 1000).toFixed(1));
  const percent =
    job.status === "completed"
      ? 100
      : job.totalSteps > 0
        ? Math.min(99, Math.round((job.completedSteps / job.totalSteps) * 100))
        : 0;
  return {
    jobId: job.jobId,
    status: job.status,
    phase: job.phase,
    completedSteps: job.completedSteps,
    totalSteps: job.totalSteps,
    percent,
    currentTask: job.currentTask,
    encoder: job.encoder,
    concurrency: job.concurrency,
    startedAt: job.startedAt,
    finishedAt: job.finishedAt,
    elapsedSec,
    outputDir: job.outputDir,
    outputPath: job.outputPath,
    outputSizeBytes: job.outputSizeBytes,
    error: job.error,
    logs: job.logs,
  };
}

function broadcastJobEvent(job, eventName) {
  const payload = JSON.stringify(serializeJobState(job));
  const frame = `event: ${eventName}\ndata: ${payload}\n\n`;
  for (const client of job.sseClients) {
    try {
      client.write(frame);
    } catch {
      job.sseClients.delete(client);
    }
  }
}

function appendJobLog(job, line) {
  const cleaned = line.trimEnd();
  if (!cleaned) return;
  job.logs.push(cleaned);
  if (job.logs.length > MAX_JOB_LOGS) {
    job.logs.splice(0, job.logs.length - MAX_JOB_LOGS);
  }
  broadcastJobEvent(job, "progress");
}

function killChildProcess(proc) {
  if (!proc || proc.killed || proc.exitCode !== null) return;
  try {
    if (platform() === "win32" && proc.pid) {
      spawn("taskkill", ["/PID", String(proc.pid), "/T", "/F"], {
        stdio: "ignore",
        windowsHide: true,
      });
    } else {
      proc.kill("SIGTERM");
      setTimeout(() => {
        if (proc.exitCode === null) {
          try {
            proc.kill("SIGKILL");
          } catch {
            // ignore
          }
        }
      }, 3000);
    }
  } catch {
    // ignore
  }
}

let renderPoolModulePromise = null;
function loadRenderPoolModule() {
  if (!renderPoolModulePromise) {
    const portablePath = join(__dirname, "render-pool.mjs");
    const repoPath = join(PROJECT_ROOT, "scripts", "render-pool.mjs");
    const target = existsSync(portablePath) ? portablePath : repoPath;
    renderPoolModulePromise = import(pathToFileURL(target).href);
  }
  return renderPoolModulePromise;
}

function resolveCliInvocation(cliName) {
  // Prefer pre-compiled esbuild bundles (portable bin/ or repo dist-cli/) with zero tsx overhead
  for (const rel of [`bin/${cliName}.cjs`, `bin/${cliName}.mjs`, `dist-cli/${cliName}.cjs`]) {
    const bundledPath = join(PROJECT_ROOT, rel);
    if (existsSync(bundledPath)) {
      return {
        execPath: process.execPath,
        baseArgs: [bundledPath],
      };
    }
  }

  // Dev repo fallback: run TypeScript source via tsx
  if (!existsSync(TSX_CLI_PATH)) {
    throw new Error(
      `Local renderer CLI not found (checked bin/${cliName}.cjs, dist-cli/${cliName}.cjs, and ${TSX_CLI_PATH}).`,
    );
  }
  return {
    execPath: process.execPath,
    baseArgs: [TSX_CLI_PATH, join(PROJECT_ROOT, "src", `${cliName}.ts`)],
  };
}

function runCliStep(job, label, cliName, extraArgs) {
  return new Promise((resolvePromise, reject) => {
    if (job.cancelled) {
      reject(new Error("Render job cancelled"));
      return;
    }

    let invocation;
    try {
      invocation = resolveCliInvocation(cliName);
    } catch (err) {
      reject(err);
      return;
    }

    const proc = spawn(invocation.execPath, [...invocation.baseArgs, ...extraArgs], {
      cwd: PROJECT_ROOT,
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true,
      env: {
        ...process.env,
        B50_VIDEO_ENCODER: job.encoder,
      },
    });
    job.children.add(proc);

    let lastStderr = "";
    const handleStream = (chunk, isErr) => {
      const text = chunk.toString("utf8");
      if (isErr) lastStderr = (lastStderr + text).slice(-1200);
      for (const line of text.split(/\r?\n/)) {
        if (line.trim()) {
          appendJobLog(job, `[${label}] ${line}`);
        }
      }
    };

    proc.stdout?.on("data", (c) => handleStream(c, false));
    proc.stderr?.on("data", (c) => handleStream(c, true));

    proc.on("error", (err) => {
      job.children.delete(proc);
      reject(err);
    });
    proc.on("close", (code) => {
      job.children.delete(proc);
      if (job.cancelled) {
        reject(new Error("Render job cancelled"));
      } else if (code === 0) {
        resolvePromise();
      } else {
        reject(new Error(`${label} exited with code ${code}${lastStderr ? `: ${lastStderr.trim()}` : ""}`));
      }
    });
  });
}

async function executeRenderJob(job, opts) {
  const { b50, skinZipBase64, preset } = opts;
  try {
    await mkdir(job.outputDir, { recursive: true });
    const clipsDir = join(job.outputDir, "clips");
    await mkdir(clipsDir, { recursive: true });

    const b50ToWrite = structuredClone(b50);

    // Optional custom skin .zip uploaded as base64 -> write locally (zero network / zero GitHub!)
    if (typeof skinZipBase64 === "string" && skinZipBase64.trim().length > 0) {
      const stripped = skinZipBase64.replace(/^data:[^;]+;base64,/, "").trim();
      const zipBuf = Buffer.from(stripped, "base64");
      if (zipBuf.length < 22) {
        throw new Error("Invalid skinZipBase64 payload (too small to be a valid zip archive)");
      }
      const skinZipPath = join(job.outputDir, "custom-skin.zip");
      await writeFile(skinZipPath, zipBuf);
      b50ToWrite.skin = {
        ...(b50ToWrite.skin || {}),
        localPath: skinZipPath,
      };
      appendJobLog(job, `[skin] Saved local custom skin archive (${(zipBuf.length / 1024).toFixed(1)} KB)`);
    }

    const b50JsonPath = join(job.outputDir, "b50.json");
    await writeFile(b50JsonPath, JSON.stringify(b50ToWrite, null, 2), "utf8");

    const items = buildPlaybackOrderLocal(b50ToWrite);
    const cpuCores = Math.max(1, cpus().length);
    const HW_ENCODER_ERR_RE =
      /nvenc|openencodesession|nv_enc_err|out of memory|too many concurrent sessions|cannot init cuda|incompatible client key|h264_amf|amf|h264_mf|mediafoundation|format negotiation|mfenc|h264_qsv|mfx|error while opening encoder|could not open encoder/i;
    const cpuFallbackConcurrency = Math.min(3, Math.max(cpuCores >= 4 ? 2 : 1, Math.floor(cpuCores / 2)));
    let activeEncoder = job.encoder || "libx264";
    const buildEncoderFlags = (enc) =>
      enc && enc !== "libx264" ? ["--encoder", enc, "--hwaccel", enc] : ["--encoder", "libx264"];

    // Step 1: OP & ED slides (with automatic libx264 fallback if HW driver fails)
    job.phase = "intro";
    job.currentTask = "Rendering OP / ED slides...";
    broadcastJobEvent(job, "progress");
    try {
      await runCliStep(job, "intro", "render-intro-cli", [
        "--input",
        b50JsonPath,
        "--out-dir",
        clipsDir,
        "--preset",
        preset,
        ...buildEncoderFlags(activeEncoder),
      ]);
    } catch (introErr) {
      if (job.cancelled) throw introErr;
      const msg = introErr instanceof Error ? introErr.message : String(introErr);
      if (activeEncoder === "libx264" || !HW_ENCODER_ERR_RE.test(msg)) {
        throw introErr;
      }
      appendJobLog(
        job,
        `[encoder] Hardware encoder ${activeEncoder} failed on OP/ED (${msg.slice(0, 120)}); falling back to libx264...`,
      );
      activeEncoder = "libx264";
      job.encoder = "libx264";
      job.concurrency = Math.min(job.concurrency, cpuFallbackConcurrency);
      job.currentTask = "Hardware encoder unavailable — falling back to CPU (libx264)...";
      broadcastJobEvent(job, "progress");
      await runCliStep(job, "intro", "render-intro-cli", [
        "--input",
        b50JsonPath,
        "--out-dir",
        clipsDir,
        "--preset",
        preset,
        "--encoder",
        "libx264",
      ]);
    }
    job.completedSteps += 1;
    broadcastJobEvent(job, "progress");

    // Step 2: Parallel song clips via persistent compiled worker pool
    // Includes automatic HW session-limit stepdown (4 -> 2 -> 1) and libx264 fallback
    // for NVENC / AMD AMF / Intel QSV / Windows MediaFoundation driver constraints.
    job.phase = "clips";
    const { runClipWorkerPool } = await loadRenderPoolModule();
    const itemByOrder = new Map(items.map((it) => [it.orderIndex, it]));
    const completedOrders = new Set();
    let activeConcurrency = job.concurrency;

    while (!job.cancelled) {
      const remainingOrders = items
        .map((it) => it.orderIndex)
        .filter((idx) => !completedOrders.has(idx));
      if (remainingOrders.length === 0) break;

      const activeFfmpegThreads = Math.max(1, Math.floor(cpuCores / activeConcurrency));
      try {
        await runClipWorkerPool({
          projectRoot: PROJECT_ROOT,
          b50Args: { input: b50JsonPath },
          outDir: clipsDir,
          orderIndices: remainingOrders,
          concurrency: activeConcurrency,
          preset,
          encoder: activeEncoder,
          ffmpegThreads: activeFfmpegThreads,
          env: { B50_VIDEO_ENCODER: activeEncoder },
          signal: job.abortController.signal,
          onLog: (workerIdx, line) => {
            appendJobLog(job, `[w${workerIdx + 1}] ${line}`);
          },
          onClipStart: (orderIndex) => {
            const it = itemByOrder.get(orderIndex);
            job.currentTask = `Rendering #${orderIndex}/${items.length}: ${it?.entry?.title || it?.entry?.musicId || orderIndex}`;
            broadcastJobEvent(job, "progress");
          },
          onClipDone: (orderIndex) => {
            if (!completedOrders.has(orderIndex)) {
              completedOrders.add(orderIndex);
              job.completedSteps += 1;
              broadcastJobEvent(job, "progress");
            }
          },
        });
        break;
      } catch (poolErr) {
        if (job.cancelled) throw poolErr;
        const msg = poolErr instanceof Error ? poolErr.message : String(poolErr);
        const isHwEncoderLimit = activeEncoder !== "libx264" && HW_ENCODER_ERR_RE.test(msg);
        if (!isHwEncoderLimit) {
          throw poolErr;
        }
        if (activeConcurrency > 1) {
          const nextConcurrency = activeConcurrency > 2 ? 2 : 1;
          appendJobLog(
            job,
            `[encoder] ${activeEncoder} session/driver limit at concurrency=${activeConcurrency}; retrying remaining clips at concurrency=${nextConcurrency}...`,
          );
          activeConcurrency = nextConcurrency;
          job.concurrency = nextConcurrency;
          job.currentTask = `${activeEncoder} session limit — retrying at concurrency=${nextConcurrency}...`;
          broadcastJobEvent(job, "progress");
        } else {
          appendJobLog(
            job,
            `[encoder] ${activeEncoder} failed at concurrency=1; falling back remaining clips to CPU (libx264, concurrency=${cpuFallbackConcurrency})...`,
          );
          activeEncoder = "libx264";
          job.encoder = "libx264";
          activeConcurrency = cpuFallbackConcurrency;
          job.concurrency = cpuFallbackConcurrency;
          job.currentTask = `Hardware encoder unavailable — falling back to CPU (libx264)...`;
          broadcastJobEvent(job, "progress");
        }
      }
    }

    if (job.cancelled) throw new Error("Render job cancelled");

    // Step 3: Lossless FFmpeg merge
    job.phase = "merge";
    job.currentTask = "Concatenating clips into final MP4...";
    broadcastJobEvent(job, "progress");
    await runCliStep(job, "merge", "merge", [
      "--input",
      b50JsonPath,
      "--clips-dir",
      clipsDir,
      "--output",
      job.outputPath,
    ]);

    const outStat = await stat(job.outputPath);
    job.outputSizeBytes = outStat.size;
    job.completedSteps = job.totalSteps;
    job.status = "completed";
    job.phase = "done";
    job.currentTask = `Done (${(outStat.size / (1024 * 1024)).toFixed(1)} MB)`;
    job.finishedAtMs = Date.now();
    job.finishedAt = new Date(job.finishedAtMs).toISOString();
    broadcastJobEvent(job, "done");
  } catch (err) {
    job.finishedAtMs = Date.now();
    job.finishedAt = new Date(job.finishedAtMs).toISOString();
    if (job.cancelled) {
      job.status = "cancelled";
      job.phase = "cancelled";
      job.currentTask = "Cancelled by user";
      job.error = "Render job cancelled";
    } else {
      job.status = "failed";
      job.phase = "error";
      job.error = err instanceof Error ? err.message : String(err);
      job.currentTask = `Failed: ${job.error.slice(0, 140)}`;
    }
    broadcastJobEvent(job, "error");
  } finally {
    for (const client of job.sseClients) {
      try {
        client.end();
      } catch {
        // ignore
      }
    }
    job.sseClients.clear();
  }
}

async function handleStartRender(req, res) {
  const sys = await detectSystemCapabilities();
  if (!sys.ffmpegAvailable) {
    return sendJson(res, 503, {
      error: "FFmpeg is not installed or not in PATH on this machine.",
    });
  }

  const body = await readJsonBody(req, MAX_JSON_BODY_BYTES);
  const b50 = body.b50;
  if (!b50 || typeof b50 !== "object" || !b50.user || !Array.isArray(b50.b15) || !Array.isArray(b50.b35)) {
    return sendJson(res, 400, { error: "Invalid b50 payload: missing user, b15, or b35" });
  }

  const items = buildPlaybackOrderLocal(b50);
  if (items.length === 0) {
    return sendJson(res, 400, { error: "No visible B50 songs to render (all entries hidden or empty)" });
  }

  const requestedEncoder = typeof body.encoder === "string" ? body.encoder.trim() : "auto";
  const resolvedEncoder =
    !requestedEncoder || requestedEncoder === "auto"
      ? sys.recommendedEncoder
      : sys.encoders.includes(requestedEncoder)
        ? requestedEncoder
        : sys.recommendedEncoder;

  const requestedConcurrency = Number(body.concurrency);
  const concurrency = Number.isFinite(requestedConcurrency)
    ? Math.max(1, Math.min(8, Math.floor(requestedConcurrency)))
    : sys.recommendedConcurrency;

  const preset = typeof body.preset === "string" && /^[a-z0-9_-]{1,24}$/i.test(body.preset)
    ? body.preset
    : "veryfast";

  const ts = new Date().toISOString().replace(/[-:T.Z]/g, "").slice(0, 14);
  const jobId = `render_${ts}_${randomBytes(3).toString("hex")}`;

  const baseOutDir =
    typeof body.outputDir === "string" && body.outputDir.trim()
      ? resolve(PROJECT_ROOT, body.outputDir.trim())
      : join(DEFAULT_OUTPUT_DIR, jobId);

  const safeFileName =
    typeof body.outputFileName === "string" && body.outputFileName.trim()
      ? body.outputFileName.trim().replace(/[<>:"/\\|?*\x00-\x1f]/g, "_")
      : "b50.mp4";
  const outputPath = join(baseOutDir, safeFileName.endsWith(".mp4") ? safeFileName : `${safeFileName}.mp4`);

  const nowMs = Date.now();
  const job = {
    jobId,
    status: "running",
    phase: "intro",
    completedSteps: 0,
    totalSteps: items.length + 2, // intro + N clips + merge
    currentTask: "Preparing local render workspace...",
    encoder: resolvedEncoder,
    concurrency,
    startedAtMs: nowMs,
    startedAt: new Date(nowMs).toISOString(),
    finishedAtMs: null,
    finishedAt: null,
    outputDir: baseOutDir,
    outputPath,
    outputSizeBytes: null,
    error: null,
    logs: [],
    cancelled: false,
    abortController: new AbortController(),
    children: new Set(),
    sseClients: new Set(),
  };

  renderJobs.set(jobId, job);

  // Fire-and-forget async render orchestration
  executeRenderJob(job, {
    b50,
    skinZipBase64: body.skinZipBase64,
    preset,
  });

  sendJson(res, 202, {
    jobId,
    status: job.status,
    totalSteps: job.totalSteps,
    outputDir: job.outputDir,
    outputPath: job.outputPath,
    encoder: job.encoder,
    concurrency: job.concurrency,
    eventsUrl: `/local-api/render/${jobId}/events`,
    statusUrl: `/local-api/render/${jobId}`,
  });
}

function handleGetRenderJob(_req, res, jobId) {
  const job = renderJobs.get(jobId);
  if (!job) {
    return sendJson(res, 404, { error: `Render job not found: ${jobId}` });
  }
  sendJson(res, 200, serializeJobState(job));
}

function handleRenderEvents(req, res, jobId) {
  const job = renderJobs.get(jobId);
  if (!job) {
    return sendJson(res, 404, { error: `Render job not found: ${jobId}` });
  }

  setLocalCorsHeaders(res);
  res.writeHead(200, {
    "Content-Type": "text/event-stream; charset=utf-8",
    "Cache-Control": "no-cache, no-transform",
    Connection: "keep-alive",
    "X-Accel-Buffering": "no",
  });

  const initialEvent =
    job.status === "completed" ? "done" : job.status === "failed" || job.status === "cancelled" ? "error" : "progress";
  res.write(`event: ${initialEvent}\ndata: ${JSON.stringify(serializeJobState(job))}\n\n`);

  if (job.status !== "running") {
    res.end();
    return;
  }

  job.sseClients.add(res);
  const keepalive = setInterval(() => {
    try {
      res.write(": ping\n\n");
    } catch {
      clearInterval(keepalive);
      job.sseClients.delete(res);
    }
  }, 15_000);

  req.on("close", () => {
    clearInterval(keepalive);
    job.sseClients.delete(res);
  });
}

function handleCancelRenderJob(_req, res, jobId) {
  const job = renderJobs.get(jobId);
  if (!job) {
    return sendJson(res, 404, { error: `Render job not found: ${jobId}` });
  }
  if (job.status === "running") {
    job.cancelled = true;
    job.abortController?.abort();
    for (const child of job.children) {
      killChildProcess(child);
    }
  }
  sendJson(res, 200, serializeJobState(job));
}

// ---------------------------------------------------------------------------
// Native OS Folder Reveal
// ---------------------------------------------------------------------------

async function handleOpenFolder(req, res) {
  const body = await readJsonBody(req, MAX_PROBER_BODY_BYTES);
  let targetPath =
    typeof body.path === "string" && body.path.trim()
      ? resolve(PROJECT_ROOT, body.path.trim())
      : DEFAULT_OUTPUT_DIR;

  let isFile = false;
  try {
    const info = await stat(targetPath);
    isFile = info.isFile();
  } catch {
    // If default output dir does not exist yet, create it; otherwise fall back to parent dir if it exists
    if (targetPath === DEFAULT_OUTPUT_DIR) {
      await mkdir(DEFAULT_OUTPUT_DIR, { recursive: true });
    } else if (existsSync(dirname(targetPath))) {
      targetPath = dirname(targetPath);
    } else {
      return sendJson(res, 404, { error: `Path does not exist: ${targetPath}` });
    }
  }

  const osPlatform = platform();
  try {
    let child;
    if (osPlatform === "win32") {
      const args = isFile ? [`/select,${targetPath}`] : [targetPath];
      child = spawn("explorer.exe", args, { detached: true, stdio: "ignore", windowsHide: false });
    } else if (osPlatform === "darwin") {
      const args = isFile ? ["-R", targetPath] : [targetPath];
      child = spawn("open", args, { detached: true, stdio: "ignore" });
    } else {
      const openDir = isFile ? dirname(targetPath) : targetPath;
      child = spawn("xdg-open", [openDir], { detached: true, stdio: "ignore" });
    }
    child.unref();
    sendJson(res, 200, { ok: true, openedPath: targetPath });
  } catch (err) {
    sendJson(res, 500, {
      error: "Failed to open folder",
      detail: err instanceof Error ? err.message : String(err),
    });
  }
}

// ---------------------------------------------------------------------------
// Static File Server for editor/dist (+ window.__B50_DESKTOP_API__ injection)
// ---------------------------------------------------------------------------

const DESKTOP_BOOTSTRAP_SNIPPET = `<script>window.__B50_DESKTOP_API__ = Object.freeze({ baseUrl: "/local-api", version: "${VERSION}", githubRequired: false });</script>`;

function injectDesktopBridge(html) {
  if (html.includes("__B50_DESKTOP_API__")) return html;
  if (html.includes("</head>")) {
    return html.replace("</head>", `  ${DESKTOP_BOOTSTRAP_SNIPPET}\n</head>`);
  }
  return `${DESKTOP_BOOTSTRAP_SNIPPET}\n${html}`;
}

function buildMissingDistHtml() {
  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>maimai B50 Video Studio — Desktop Bridge Ready</title>
  ${DESKTOP_BOOTSTRAP_SNIPPET}
  <style>
    body { margin: 0; font-family: system-ui, -apple-system, sans-serif; background: #0f172a; color: #e2e8f0; display: grid; place-items: center; min-height: 100vh; }
    .card { max-width: 640px; padding: 28px 32px; border-radius: 16px; background: #1e293b; border: 1px solid #334155; box-shadow: 0 20px 50px rgba(0,0,0,.4); }
    h1 { margin: 0 0 12px; font-size: 20px; color: #38bdf8; }
    p { line-height: 1.6; color: #cbd5e1; }
    pre { background: #0b1220; padding: 12px 14px; border-radius: 10px; overflow: auto; font-size: 13px; color: #a5f3fc; }
  </style>
</head>
<body>
  <div class="card">
    <h1>maimai B50 Video Studio — 桌面本地服务已启动</h1>
    <p>检测到前端构建产物 <code>editor/dist/index.html</code> 尚未生成。请在项目根目录执行以下命令后刷新本页：</p>
    <pre>cd editor &amp;&amp; npm install &amp;&amp; VITE_BASE=/ npm run build</pre>
    <p>本地硬件渲染与无 CORS 代理状态（<code>/local-api/status</code>）：</p>
    <pre id="status">Loading...</pre>
  </div>
  <script>
    fetch('/local-api/status').then(r => r.json()).then(d => {
      document.getElementById('status').textContent = JSON.stringify(d, null, 2);
    }).catch(e => {
      document.getElementById('status').textContent = String(e);
    });
  </script>
</body>
</html>`;
}

let uiHtmlRequests = 0;

// ---------------------------------------------------------------------------
// Desktop System-Browser OAuth Callback Relay (RFC 8252 Loopback)
// ---------------------------------------------------------------------------

const OAUTH_SESSION_TTL_MS = 10 * 60 * 1000; // 10 minutes
/** @type {Map<string, { status: "pending" | "ready"; createdAt: number; code?: string; state: string; error?: string; error_description?: string; installation_id?: string; setup_action?: string }>} */
const pendingDesktopOAuth = new Map();

function prunePendingOAuth() {
  const now = Date.now();
  for (const [k, v] of pendingDesktopOAuth.entries()) {
    if (now - v.createdAt > OAUTH_SESSION_TTL_MS) {
      pendingDesktopOAuth.delete(k);
    }
  }
}

function escapeHtmlText(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function buildOAuthCallbackHtml(isSuccess, message) {
  const title = isSuccess ? "授权成功" : "授权未完成";
  const accent = isSuccess ? "#10b981" : "#ef4444";
  const icon = isSuccess ? "✓" : "!";
  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>${title} - maimai B50 Video Studio</title>
  <style>
    * { box-sizing: border-box; }
    body { margin: 0; min-height: 100vh; display: flex; align-items: center; justify-content: center; background: #0b0e14; color: #f8fafc; font-family: system-ui, -apple-system, "Segoe UI", sans-serif; padding: 24px; }
    .card { width: 100%; max-width: 420px; background: #131823; border: 1px solid #263044; border-radius: 16px; padding: 28px 24px; text-align: center; box-shadow: 0 20px 50px rgba(0,0,0,.45); }
    .badge { width: 52px; height: 52px; border-radius: 999px; margin: 0 auto 16px; display: flex; align-items: center; justify-content: center; font-size: 26px; font-weight: 700; color: #fff; background: ${accent}; }
    h1 { margin: 0 0 10px; font-size: 19px; font-weight: 700; }
    p { margin: 0; font-size: 13px; line-height: 1.6; color: #94a3b8; }
    .hint { margin-top: 18px; font-size: 12px; color: #64748b; }
  </style>
</head>
<body>
  <div class="card">
    <div class="badge">${icon}</div>
    <h1>${title}</h1>
    <p>${escapeHtmlText(message)}</p>
    <p class="hint">您可以安全关闭此浏览器标签页，返回 maimai B50 Video Studio 桌面端。</p>
  </div>
  <script>
    setTimeout(function () { try { window.close(); } catch (e) {} }, 1800);
  </script>
</body>
</html>`;
}

async function handleOpenExternalUrl(req, res) {
  const body = await readJsonBody(req, 16 * 1024);
  const targetUrl = typeof body?.url === "string" ? body.url.trim() : "";
  if (!targetUrl || !/^https?:\/\//i.test(targetUrl)) {
    return sendJson(res, 400, { error: "仅支持打开 http:// 或 https:// 外部链接" });
  }
  console.log(`[DesktopBridge] Opening external URL in default browser: ${targetUrl.slice(0, 140)}`);
  await openUrlInDefaultBrowser(targetUrl);
  return sendJson(res, 200, { ok: true });
}

async function handleRegisterDesktopOAuth(req, res) {
  prunePendingOAuth();
  const body = await readJsonBody(req, 16 * 1024);
  const state = typeof body?.state === "string" ? body.state.trim() : "";
  if (!state || state.length > 256) {
    return sendJson(res, 400, { error: "Missing or invalid OAuth state" });
  }
  pendingDesktopOAuth.set(state, { status: "pending", createdAt: Date.now(), state });
  const addr = server.address();
  const actualPort = typeof addr === "object" && addr ? addr.port : PORT;
  return sendJson(res, 200, {
    ok: true,
    state,
    callbackUrl: `http://${HOST}:${actualPort}/local-api/oauth/callback`,
  });
}

function handleDesktopOAuthCallback(res, urlObj) {
  prunePendingOAuth();
  const state = urlObj.searchParams.get("state")?.trim() || "";
  const code = urlObj.searchParams.get("code")?.trim() || "";
  const error = urlObj.searchParams.get("error")?.trim() || "";
  const errorDescription = urlObj.searchParams.get("error_description")?.trim() || "";
  const installationId = urlObj.searchParams.get("installation_id")?.trim() || "";
  const setupAction = urlObj.searchParams.get("setup_action")?.trim() || "";

  if (state) {
    pendingDesktopOAuth.set(state, {
      status: "ready",
      createdAt: Date.now(),
      state,
      ...(code ? { code } : {}),
      ...(error ? { error } : {}),
      ...(errorDescription ? { error_description: errorDescription } : {}),
      ...(installationId ? { installation_id: installationId } : {}),
      ...(setupAction ? { setup_action: setupAction } : {}),
    });
  }

  const ok = Boolean(code && !error);
  const msg = ok
    ? "登录授权已同步回 maimai B50 Video Studio 桌面端。"
    : error === "access_denied"
      ? "您已取消登录授权。"
      : errorDescription || error || "未收到有效的授权回调参数。";
  const html = buildOAuthCallbackHtml(ok, msg);
  res.writeHead(200, {
    "Content-Type": "text/html; charset=utf-8",
    "Content-Length": Buffer.byteLength(html),
    "Cache-Control": "no-store",
  });
  res.end(html);
}

function handlePollDesktopOAuth(res, urlObj) {
  prunePendingOAuth();
  const state = urlObj.searchParams.get("state")?.trim() || "";
  if (!state) {
    return sendJson(res, 400, { error: "Missing state" });
  }
  const entry = pendingDesktopOAuth.get(state);
  if (!entry) {
    return sendJson(res, 200, { status: "not_found" });
  }
  if (entry.status === "ready") {
    pendingDesktopOAuth.delete(state);
    return sendJson(res, 200, {
      status: "ready",
      state: entry.state,
      code: entry.code || null,
      error: entry.error || null,
      error_description: entry.error_description || null,
      installation_id: entry.installation_id || null,
      setup_action: entry.setup_action || null,
    });
  }
  return sendJson(res, 200, { status: "pending" });
}

async function serveStaticEditor(req, res, pathname) {
  let relPath = decodeURIComponent(pathname);
  if (relPath === "/") relPath = "/index.html";

  const safeRel = normalize(relPath).replace(/^(\.\.[/\\])+/, "").replace(/^[/\\]+/, "");
  let fullPath = resolve(EDITOR_DIST_DIR, safeRel);
  if (!fullPath.startsWith(EDITOR_DIST_DIR)) {
    res.writeHead(403, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Forbidden");
    return;
  }

  let targetExists = false;
  try {
    const info = await stat(fullPath);
    if (info.isFile()) targetExists = true;
    else if (info.isDirectory()) {
      fullPath = join(fullPath, "index.html");
      targetExists = existsSync(fullPath);
    }
  } catch {
    targetExists = false;
  }

  // SPA fallback to index.html for non-asset routes
  if (!targetExists && !extname(safeRel)) {
    fullPath = join(EDITOR_DIST_DIR, "index.html");
    targetExists = existsSync(fullPath);
  }

  if (!targetExists) {
    if (pathname === "/" || !extname(safeRel)) {
      const fallbackHtml = buildMissingDistHtml();
      res.writeHead(200, {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store",
      });
      res.end(fallbackHtml);
      return;
    }
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Not Found");
    return;
  }

  const ext = extname(fullPath).toLowerCase();
  const mime = MIME_TYPES[ext] || "application/octet-stream";

  if (ext === ".html") {
    uiHtmlRequests += 1;
    const html = injectDesktopBridge(await readFile(fullPath, "utf8"));
    res.writeHead(200, {
      "Content-Type": mime,
      "Content-Length": Buffer.byteLength(html),
      "Cache-Control": "no-store, no-cache, must-revalidate",
    });
    res.end(html);
    return;
  }

  const data = await readFile(fullPath);
  const isHashedAsset = pathname.startsWith("/assets/");
  res.writeHead(200, {
    "Content-Type": mime,
    "Content-Length": data.length,
    "Cache-Control": isHashedAsset ? "public, max-age=31536000, immutable" : "public, max-age=300",
  });
  res.end(data);
}

// ---------------------------------------------------------------------------
// Main HTTP Router
// ---------------------------------------------------------------------------

async function handleRequest(req, res) {
  const method = (req.method || "GET").toUpperCase();
  const urlObj = new URL(req.url || "/", `http://${HOST}`);
  const pathname = urlObj.pathname;

  if (method === "OPTIONS" && pathname.startsWith("/local-api/")) {
    setLocalCorsHeaders(res);
    res.writeHead(204);
    res.end();
    return;
  }

  try {
    // 1. Status / Health
    if (method === "GET" && (pathname === "/local-api/status" || pathname === "/local-api/health")) {
      const refresh = urlObj.searchParams.get("refresh") === "1";
      const sys = await detectSystemCapabilities(refresh);
      const activeJobs = [...renderJobs.values()].filter((j) => j.status === "running").length;
      return sendJson(res, 200, {
        ok: true,
        mode: "desktop",
        portable: IS_PORTABLE,
        version: VERSION,
        githubRequired: false,
        ...sys,
        activeJobs,
        uiHtmlRequests,
      });
    }

    // 2. Direct Domestic Prober & Cover Proxies (zero browser CORS limits)
    if (method === "POST" && pathname === "/local-api/prober/diving-fish") {
      return await handleDivingFishProxy(req, res);
    }
    if (method === "GET" && pathname === "/local-api/prober/lxns/bests") {
      return await handleLxnsBestsProxy(req, res, urlObj);
    }
    if (method === "GET" && pathname === "/local-api/prober/lxns/songs") {
      return await handleLxnsSongsProxy(req, res);
    }
    const coverMatch = method === "GET" ? pathname.match(/^\/local-api\/cover\/([^/]+)$/) : null;
    if (coverMatch) {
      return await handleCoverProxy(req, res, decodeURIComponent(coverMatch[1]));
    }

    // 3. Built-in Local Skins Discovery
    if (method === "GET" && pathname === "/local-api/skins") {
      return await handleListLocalSkins(req, res);
    }

    // 4. Local Render Pipeline (Intro + Parallel Clips + Merge)
    if (method === "POST" && pathname === "/local-api/render") {
      return await handleStartRender(req, res);
    }
    const renderEventsMatch = method === "GET" ? pathname.match(/^\/local-api\/render\/([^/]+)\/events$/) : null;
    if (renderEventsMatch) {
      return handleRenderEvents(req, res, decodeURIComponent(renderEventsMatch[1]));
    }
    const renderCancelMatch = method === "POST" ? pathname.match(/^\/local-api\/render\/([^/]+)\/cancel$/) : null;
    if (renderCancelMatch) {
      return handleCancelRenderJob(req, res, decodeURIComponent(renderCancelMatch[1]));
    }
    const renderStatusMatch = method === "GET" ? pathname.match(/^\/local-api\/render\/([^/]+)$/) : null;
    if (renderStatusMatch) {
      return handleGetRenderJob(req, res, decodeURIComponent(renderStatusMatch[1]));
    }

    // 5. Native Open Folder & System Browser External URL / OAuth Relay
    if (method === "POST" && pathname === "/local-api/open-folder") {
      return await handleOpenFolder(req, res);
    }
    if (method === "POST" && pathname === "/local-api/open-external") {
      return await handleOpenExternalUrl(req, res);
    }
    if (method === "POST" && pathname === "/local-api/oauth/register") {
      return await handleRegisterDesktopOAuth(req, res);
    }
    if (method === "GET" && pathname === "/local-api/oauth/callback") {
      return handleDesktopOAuthCallback(res, urlObj);
    }
    if (method === "GET" && pathname === "/local-api/oauth/poll") {
      return handlePollDesktopOAuth(res, urlObj);
    }

    if (pathname.startsWith("/local-api/")) {
      return sendJson(res, 404, { error: `Unknown local API route: ${method} ${pathname}` });
    }

    // Intercept system-browser OAuth callback redirected to root `/` when state matches a pending desktop login
    if (
      method === "GET" &&
      (pathname === "/" || pathname === "/index.html") &&
      urlObj.searchParams.has("state") &&
      (urlObj.searchParams.has("code") || urlObj.searchParams.has("error"))
    ) {
      const cbState = urlObj.searchParams.get("state")?.trim() || "";
      if (cbState && pendingDesktopOAuth.has(cbState)) {
        return handleDesktopOAuthCallback(res, urlObj);
      }
    }

    // 6. Serve editor/dist static SPA
    if (method === "GET" || method === "HEAD") {
      return await serveStaticEditor(req, res, pathname);
    }

    res.writeHead(405, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Method Not Allowed");
  } catch (err) {
    const statusCode = typeof err?.statusCode === "number" ? err.statusCode : 500;
    if (!res.headersSent) {
      sendJson(res, statusCode, {
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }
}

// ---------------------------------------------------------------------------
// Server Lifecycle & Graceful Shutdown
// ---------------------------------------------------------------------------

const server = createServer((req, res) => {
  handleRequest(req, res);
});

let shuttingDown = false;
function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`[DesktopBridge] Received ${signal}, shutting down cleanly...`);

  for (const job of renderJobs.values()) {
    if (job.status === "running") {
      job.cancelled = true;
      job.abortController?.abort();
      for (const child of job.children) {
        killChildProcess(child);
      }
    }
    for (const client of job.sseClients) {
      try {
        client.end();
      } catch {
        // ignore
      }
    }
  }

  server.close(() => {
    process.exit(0);
  });
  setTimeout(() => process.exit(0), 3000).unref();
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));

function openUrlInDefaultBrowser(targetUrl) {
  return new Promise((resolvePromise, rejectPromise) => {
    try {
      let child;
      if (platform() === "win32") {
        // Use Win32 url.dll,FileProtocolHandler via rundll32.exe:
        // - Passes arbitrary-length OAuth URLs verbatim (no `&`/`%` cmd.exe mangling)
        // - Works reliably from CREATE_NO_WINDOW background Node processes (unlike hidden detached PowerShell)
        const systemRoot = process.env.SystemRoot || "C:\\Windows";
        const rundllPath = join(systemRoot, "System32", "rundll32.exe");
        const bin = existsSync(rundllPath) ? rundllPath : "rundll32.exe";
        child = spawn(bin, ["url.dll,FileProtocolHandler", targetUrl], {
          detached: true,
          stdio: "ignore",
          windowsHide: true,
        });
      } else if (platform() === "darwin") {
        child = spawn("open", [targetUrl], { detached: true, stdio: "ignore" });
      } else {
        child = spawn("xdg-open", [targetUrl], { detached: true, stdio: "ignore" });
      }
      child.once("error", (err) => {
        console.warn(`[DesktopBridge] Failed to open browser: ${err instanceof Error ? err.message : String(err)}`);
        rejectPromise(err);
      });
      child.unref();
      // Give spawn a tick to surface immediate ENOENT errors before resolving
      setTimeout(() => resolvePromise(), 60);
    } catch (err) {
      console.warn(`[DesktopBridge] Failed to open browser: ${err instanceof Error ? err.message : String(err)}`);
      rejectPromise(err);
    }
  });
}

async function start() {
  // Warm up FFmpeg hardware encoder detection before accepting first render
  const sys = await detectSystemCapabilities();
  await new Promise((resolvePromise, reject) => {
    server.once("error", reject);
    server.listen(PORT, HOST, () => {
      server.off("error", reject);
      resolvePromise();
    });
  });

  const addr = server.address();
  const actualPort = typeof addr === "object" && addr ? addr.port : PORT;
  const baseUrl = `http://${HOST}:${actualPort}`;

  const readyPayload = {
    url: baseUrl,
    port: actualPort,
    pid: process.pid,
    recommendedEncoder: sys.recommendedEncoder,
    encoders: sys.encoders,
    defaultOutputDir: sys.defaultOutputDir,
  };

  if (READY_FILE) {
    await mkdir(dirname(READY_FILE), { recursive: true });
    await writeFile(READY_FILE, JSON.stringify(readyPayload), "utf8");
  }

  console.log("");
  console.log("================================================================");
  console.log("  maimai B50 Video Studio — Local Mode (Zero GitHub Dependency)");
  console.log("================================================================");
  console.log(`  Local URL   : ${baseUrl}/`);
  console.log(`  Encoder     : ${sys.recommendedEncoder} (available: ${sys.encoders.join(", ") || "none"})`);
  console.log(`  Output Dir  : ${sys.defaultOutputDir}`);
  console.log("================================================================");
  console.log(`B50_DESKTOP_READY ${JSON.stringify(readyPayload)}`);

  if (SHOULD_OPEN_BROWSER) {
    openUrlInDefaultBrowser(`${baseUrl}/`);
  }
}

start().catch((err) => {
  console.error("[DesktopBridge] Fatal startup error:", err);
  process.exit(1);
});
