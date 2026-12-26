import crypto from "node:crypto";
import fs from "node:fs/promises";
import http, { type IncomingMessage, type ServerResponse } from "node:http";
import path from "node:path";
import { handleCloudAuthRequest } from "./cloud-auth.js";
import { CloudDb } from "./cloud-db.js";
import { CloudRouter } from "./cloud-routes.js";

const PORT = Number(process.env.PORT || 9070);
const HOST = process.env.HOST || "0.0.0.0";
const PUBLIC_BASE_URL = (process.env.PUBLIC_BASE_URL || "https://b50.bakapiano.com").replace(/\/+$/, "");
const DATA_DIR = path.resolve(process.env.DATA_DIR || "/data");

const SNAPSHOTS_DIR = path.join(DATA_DIR, "snapshots");
const SKINS_DIR = path.join(DATA_DIR, "skins");
const COVERS_DIR = path.join(DATA_DIR, "covers");
const CLOUD_INPUTS_DIR = path.join(DATA_DIR, "cloud-inputs");

const EPHEMERAL_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const COVER_CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
const CLEANUP_INTERVAL_MS = 10 * 60 * 1000; // 10 minutes
const LEASE_REAP_INTERVAL_MS = 15 * 1000; // 15 seconds
const QUEUE_SSE_TICK_INTERVAL_MS = 10 * 1000; // 10 seconds periodic ETA refresh for queued SSE clients
const BODY_READ_TIMEOUT_MS = 30_000; // explicit body read timeout (since server.requestTimeout = 0 for SSE)

const MAX_JSON_SMALL_BYTES = 16 * 1024; // 16 KB
const MAX_SNAPSHOT_BYTES = 512 * 1024; // 512 KB
const MAX_SKIN_ZIP_BYTES = 15 * 1024 * 1024; // 15 MB
const MAX_SKIN_BASE64_BODY_BYTES = 21 * 1024 * 1024; // ~15 MB base64 encoded + JSON overhead
const MAX_COVER_BYTES = 5 * 1024 * 1024; // 5 MB

const TOKEN_RE = /^[A-Za-z0-9_-]{16,64}$/;
const MUSIC_ID_RE = /^\d{1,6}$/;

const DEFAULT_ALLOWED_ORIGINS = [
  "https://b50.bakapiano.com",
  "https://bakapiano.github.io",
  "http://localhost:5173",
  "http://127.0.0.1:5173",
  "http://localhost:9075",
  "http://127.0.0.1:9075",
];

const ALLOWED_ORIGINS = new Set(
  (process.env.ALLOWED_ORIGINS || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
    .concat(DEFAULT_ALLOWED_ORIGINS),
);

const STARTED_AT = Date.now();

class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

const LOOPBACK_ORIGIN_RE = /^http:\/\/(127\.0\.0\.1|localhost)(:\d{1,5})?$/;

function isAllowedCorsOrigin(origin: string | undefined): origin is string {
  if (!origin) return false;
  return ALLOWED_ORIGINS.has(origin) || LOOPBACK_ORIGIN_RE.test(origin);
}

function applyCors(req: IncomingMessage, res: ServerResponse, allowWildcard = false): void {
  const origin = req.headers.origin;
  if (allowWildcard) {
    res.setHeader("Access-Control-Allow-Origin", "*");
  } else if (isAllowedCorsOrigin(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Access-Control-Allow-Credentials", "true");
    res.setHeader("Vary", "Origin");
  }
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization, X-User-Token");
  res.setHeader("Access-Control-Max-Age", "86400");
}

function sendJson(
  req: IncomingMessage,
  res: ServerResponse,
  status: number,
  payload: unknown,
  allowWildcard = false,
): void {
  applyCors(req, res, allowWildcard);
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(body),
    "Cache-Control": "no-store",
  });
  res.end(req.method?.toUpperCase() === "HEAD" ? undefined : body);
}

async function readBodyBuffer(
  req: IncomingMessage,
  maxBytes: number,
  timeoutMs = BODY_READ_TIMEOUT_MS,
): Promise<Buffer> {
  const contentLengthHeader = req.headers["content-length"];
  if (contentLengthHeader) {
    const declared = Number(contentLengthHeader);
    if (Number.isFinite(declared) && declared > maxBytes) {
      throw new HttpError(413, `Payload exceeds maximum size of ${maxBytes} bytes`);
    }
  }

  return await new Promise<Buffer>((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    let settled = false;

    const finish = (err: Error | null, result?: Buffer) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      req.off("data", onData);
      req.off("end", onEnd);
      req.off("error", onError);
      req.off("aborted", onAborted);
      if (err) reject(err);
      else resolve(result!);
    };

    const timer = setTimeout(() => {
      finish(new HttpError(408, "Request body read timed out"));
    }, timeoutMs);

    const onData = (chunk: Buffer | string) => {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      total += buf.length;
      if (total > maxBytes) {
        finish(new HttpError(413, `Payload exceeds maximum size of ${maxBytes} bytes`));
        return;
      }
      chunks.push(buf);
    };

    const onEnd = () => {
      finish(null, Buffer.concat(chunks, total));
    };

    const onError = (err: Error) => {
      finish(new HttpError(400, err.message || "Request stream error"));
    };

    const onAborted = () => {
      finish(new HttpError(400, "Client aborted request"));
    };

    req.on("data", onData);
    req.on("end", onEnd);
    req.on("error", onError);
    req.on("aborted", onAborted);
  });
}

async function readJsonBody<T = Record<string, unknown>>(
  req: IncomingMessage,
  maxBytes: number,
): Promise<T> {
  const buf = await readBodyBuffer(req, maxBytes);
  if (buf.length === 0) {
    throw new HttpError(400, "Empty request body");
  }
  try {
    return JSON.parse(buf.toString("utf8")) as T;
  } catch {
    throw new HttpError(400, "Invalid JSON payload");
  }
}

async function atomicWriteFile(filePath: string, data: Buffer | string): Promise<void> {
  const tmpPath = `${filePath}.tmp.${crypto.randomBytes(6).toString("hex")}`;
  await fs.writeFile(tmpPath, data);
  await fs.rename(tmpPath, filePath);
}

function isZipBuffer(buf: Buffer): boolean {
  if (buf.length < 4) return false;
  // Standard ZIP local file header (PK\x03\x04) or empty archive EOCD (PK\x05\x06)
  return (
    buf[0] === 0x50 &&
    buf[1] === 0x4b &&
    ((buf[2] === 0x03 && buf[3] === 0x04) || (buf[2] === 0x05 && buf[3] === 0x06))
  );
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit = {},
  timeoutMs = 15_000,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function handleHealth(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const oauthConfigured = Boolean(
    process.env.GITHUB_APP_CLIENT_ID?.trim() && process.env.GITHUB_APP_CLIENT_SECRET?.trim(),
  );
  sendJson(
    req,
    res,
    200,
    {
      ok: true,
      service: "b50-studio-bff",
      oauthConfigured,
      uptimeSec: Math.floor((Date.now() - STARTED_AT) / 1000),
      timestamp: new Date().toISOString(),
    },
    true,
  );
}

async function handleGithubOAuthExchange(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const clientId = process.env.GITHUB_APP_CLIENT_ID?.trim();
  const clientSecret = process.env.GITHUB_APP_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) {
    throw new HttpError(503, "GitHub OAuth is not configured on this server");
  }

  const body = await readJsonBody<{ code?: unknown; redirect_uri?: unknown }>(
    req,
    MAX_JSON_SMALL_BYTES,
  );
  const code = typeof body.code === "string" ? body.code.trim() : "";
  if (!code || code.length > 512) {
    throw new HttpError(400, "Missing or invalid OAuth authorization code");
  }

  const payload: Record<string, string> = {
    client_id: clientId,
    client_secret: clientSecret,
    code,
  };
  if (typeof body.redirect_uri === "string" && body.redirect_uri.trim()) {
    payload.redirect_uri = body.redirect_uri.trim();
  }

  let upstream: Response;
  try {
    upstream = await fetchWithTimeout(
      "https://github.com/login/oauth/access_token",
      {
        method: "POST",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
          "User-Agent": "maimai-b50-studio-bff/1.0",
        },
        body: JSON.stringify(payload),
      },
      15_000,
    );
  } catch {
    throw new HttpError(502, "Failed to reach GitHub OAuth endpoint");
  }

  const text = await upstream.text();
  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(text) as Record<string, unknown>;
  } catch {
    throw new HttpError(502, `Unexpected response from GitHub OAuth (HTTP ${upstream.status})`);
  }

  if (!upstream.ok || parsed.error) {
    sendJson(req, res, 400, {
      error: String(parsed.error || `http_${upstream.status}`),
      error_description: String(
        parsed.error_description || "GitHub OAuth token exchange failed",
      ),
    });
    return;
  }

  sendJson(req, res, 200, {
    access_token: parsed.access_token,
    token_type: parsed.token_type || "bearer",
    scope: parsed.scope || "",
    ...(parsed.expires_in != null ? { expires_in: parsed.expires_in } : {}),
    ...(parsed.refresh_token ? { refresh_token: parsed.refresh_token } : {}),
    ...(parsed.refresh_token_expires_in != null
      ? { refresh_token_expires_in: parsed.refresh_token_expires_in }
      : {}),
  });
}

async function handleCreateSnapshot(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const buf = await readBodyBuffer(req, MAX_SNAPSHOT_BYTES);
  if (buf.length === 0) {
    throw new HttpError(400, "Empty snapshot body");
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(buf.toString("utf8"));
  } catch {
    throw new HttpError(400, "Snapshot body must be valid JSON");
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new HttpError(400, "Snapshot body must be a JSON object");
  }

  const token = crypto.randomBytes(18).toString("base64url");
  const filePath = path.join(SNAPSHOTS_DIR, `${token}.json`);
  const normalized = Buffer.from(JSON.stringify(parsed), "utf8");
  if (normalized.length > MAX_SNAPSHOT_BYTES) {
    throw new HttpError(413, `Snapshot exceeds maximum size of ${MAX_SNAPSHOT_BYTES} bytes`);
  }

  await atomicWriteFile(filePath, normalized);
  const expiresAt = new Date(Date.now() + EPHEMERAL_TTL_MS).toISOString();

  sendJson(req, res, 201, {
    token,
    url: `${PUBLIC_BASE_URL}/api/snapshots/${token}`,
    expiresAt,
  });
}

async function handleGetSnapshot(
  req: IncomingMessage,
  res: ServerResponse,
  token: string,
): Promise<void> {
  if (!TOKEN_RE.test(token)) {
    throw new HttpError(400, "Invalid snapshot token");
  }

  const filePath = path.join(SNAPSHOTS_DIR, `${token}.json`);
  let stat: Awaited<ReturnType<typeof fs.stat>>;
  try {
    stat = await fs.stat(filePath);
  } catch {
    throw new HttpError(404, "Snapshot not found or expired");
  }

  if (Date.now() - stat.mtimeMs > EPHEMERAL_TTL_MS) {
    await fs.unlink(filePath).catch(() => {});
    throw new HttpError(404, "Snapshot not found or expired");
  }

  const content = await fs.readFile(filePath);
  applyCors(req, res, true);
  res.writeHead(200, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": content.length,
    "Cache-Control": "no-store",
  });
  res.end(req.method?.toUpperCase() === "HEAD" ? undefined : content);
}

async function handleUploadSkin(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const contentType = String(req.headers["content-type"] || "").toLowerCase();
  let zipBuf: Buffer;

  if (contentType.includes("application/json")) {
    const body = await readJsonBody<{ zipBase64?: unknown }>(req, MAX_SKIN_BASE64_BODY_BYTES);
    if (typeof body.zipBase64 !== "string" || !body.zipBase64.trim()) {
      throw new HttpError(400, "Missing zipBase64 string");
    }
    const cleanB64 = body.zipBase64.replace(/^data:[^;]+;base64,/, "").trim();
    zipBuf = Buffer.from(cleanB64, "base64");
  } else {
    zipBuf = await readBodyBuffer(req, MAX_SKIN_ZIP_BYTES);
  }

  if (zipBuf.length === 0) {
    throw new HttpError(400, "Empty skin archive");
  }
  if (zipBuf.length > MAX_SKIN_ZIP_BYTES) {
    throw new HttpError(413, `Skin archive exceeds maximum size of ${MAX_SKIN_ZIP_BYTES} bytes`);
  }
  if (!isZipBuffer(zipBuf)) {
    throw new HttpError(400, "Uploaded file is not a valid .zip archive");
  }

  const id = crypto.randomBytes(16).toString("base64url");
  const filePath = path.join(SKINS_DIR, `${id}.zip`);
  await atomicWriteFile(filePath, zipBuf);

  const expiresAt = new Date(Date.now() + EPHEMERAL_TTL_MS).toISOString();
  sendJson(req, res, 201, {
    id,
    url: `${PUBLIC_BASE_URL}/api/skins/${id}.zip`,
    expiresAt,
    sizeBytes: zipBuf.length,
  });
}

async function handleGetSkin(
  req: IncomingMessage,
  res: ServerResponse,
  id: string,
): Promise<void> {
  if (!TOKEN_RE.test(id)) {
    throw new HttpError(400, "Invalid skin id");
  }

  const filePath = path.join(SKINS_DIR, `${id}.zip`);
  let stat: Awaited<ReturnType<typeof fs.stat>>;
  try {
    stat = await fs.stat(filePath);
  } catch {
    throw new HttpError(404, "Skin archive not found or expired");
  }

  if (Date.now() - stat.mtimeMs > EPHEMERAL_TTL_MS) {
    await fs.unlink(filePath).catch(() => {});
    throw new HttpError(404, "Skin archive not found or expired");
  }

  const content = await fs.readFile(filePath);
  applyCors(req, res, true);
  res.writeHead(200, {
    "Content-Type": "application/zip",
    "Content-Disposition": `attachment; filename="${id}.zip"`,
    "Content-Length": content.length,
    "Cache-Control": "public, max-age=3600",
  });
  res.end(req.method?.toUpperCase() === "HEAD" ? undefined : content);
}

async function handleDivingFishProxy(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const body = await readJsonBody<Record<string, unknown>>(req, MAX_JSON_SMALL_BYTES);
  const forwardPayload: Record<string, unknown> = {
    b50: body.b50 !== false,
  };
  if (typeof body.qq === "string" && body.qq.trim()) {
    forwardPayload.qq = body.qq.trim();
  } else if (typeof body.username === "string" && body.username.trim()) {
    forwardPayload.username = body.username.trim();
  } else {
    throw new HttpError(400, "Missing username or qq");
  }

  let upstream: Response;
  try {
    upstream = await fetchWithTimeout(
      "https://www.diving-fish.com/api/maimaidxprober/query/player",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "User-Agent": "maimai-b50-studio-bff/1.0",
        },
        body: JSON.stringify(forwardPayload),
      },
      15_000,
    );
  } catch {
    throw new HttpError(502, "Failed to reach Diving-Fish API");
  }

  const buf = Buffer.from(await upstream.arrayBuffer());
  applyCors(req, res, false);
  res.writeHead(upstream.status, {
    "Content-Type": upstream.headers.get("content-type") || "application/json; charset=utf-8",
    "Content-Length": buf.length,
    "Cache-Control": "no-store",
  });
  res.end(buf);
}

async function handleLxnsProxy(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
): Promise<void> {
  const userToken = req.headers["x-user-token"];
  const authorization = req.headers.authorization;
  const friendCode = url.searchParams.get("friendCode")?.trim();

  const headers: Record<string, string> = {
    "User-Agent": "maimai-b50-studio-bff/1.0",
  };
  let targetUrl = "https://maimai.lxns.net/api/v0/user/maimai/player/bests";

  if (typeof userToken === "string" && userToken.trim()) {
    headers["X-User-Token"] = userToken.trim();
  } else if (typeof authorization === "string" && authorization.trim() && friendCode && /^\d{1,20}$/.test(friendCode)) {
    headers["Authorization"] = authorization.trim();
    targetUrl = `https://maimai.lxns.net/api/v0/maimai/player/${friendCode}/bests`;
  } else {
    throw new HttpError(400, "Missing X-User-Token header");
  }

  let upstream: Response;
  try {
    upstream = await fetchWithTimeout(targetUrl, { method: "GET", headers }, 15_000);
  } catch {
    throw new HttpError(502, "Failed to reach Lxns API");
  }

  const buf = Buffer.from(await upstream.arrayBuffer());
  applyCors(req, res, false);
  res.writeHead(upstream.status, {
    "Content-Type": upstream.headers.get("content-type") || "application/json; charset=utf-8",
    "Content-Length": buf.length,
    "Cache-Control": "no-store",
  });
  res.end(buf);
}

const COVER_CDN_BASE = "https://b50-cdn.bakapiano.com/maimai";
const COVER_CDN_REFERER = "https://b50.bakapiano.com/";
const COVER_CDN_COOLDOWN_MS = 60_000;
let coverCdnUnhealthyUntil = 0;

function isCoverCdnHealthy(): boolean {
  return Date.now() >= coverCdnUnhealthyUntil;
}

function markCoverCdnFailed(): void {
  coverCdnUnhealthyUntil = Date.now() + COVER_CDN_COOLDOWN_MS;
}

async function handleCoverProxy(
  req: IncomingMessage,
  res: ServerResponse,
  musicId: string,
): Promise<void> {
  if (!MUSIC_ID_RE.test(musicId)) {
    throw new HttpError(400, "Invalid musicId");
  }

  const cachePath = path.join(COVERS_DIR, `${musicId}.png`);
  try {
    const stat = await fs.stat(cachePath);
    if (Date.now() - stat.mtimeMs <= COVER_CACHE_TTL_MS && stat.size > 0) {
      const cached = await fs.readFile(cachePath);
      applyCors(req, res, true);
      res.writeHead(200, {
        "Content-Type": "image/png",
        "Content-Length": cached.length,
        "Cache-Control": "public, max-age=86400",
        "X-Cover-Cache": "HIT",
      });
      res.end(req.method?.toUpperCase() === "HEAD" ? undefined : cached);
      return;
    }
  } catch {
    // Cache miss
  }

  const numId = Number(musicId);
  const baseId = numId % 10000;
  const candidates: Array<{ url: string; headers?: Record<string, string>; isPrimaryCdn?: boolean }> = [];
  if (isCoverCdnHealthy()) {
    candidates.push({
      url: `${COVER_CDN_BASE}/jacket/${baseId}.png`,
      headers: { Referer: COVER_CDN_REFERER },
      isPrimaryCdn: true,
    });
  }
  candidates.push(
    { url: `https://assets2.lxns.net/maimai/jacket/${baseId}.png` },
    { url: `https://assets.lxns.net/maimai/jacket/${baseId}.png` },
    { url: `https://www.diving-fish.com/covers/${musicId.padStart(5, "0")}.png` },
  );
  if (baseId !== numId) {
    candidates.push({ url: `https://www.diving-fish.com/covers/${String(baseId).padStart(5, "0")}.png` });
  }
  candidates.push({ url: `https://api.maiscorehub.bakapiano.com/api/v1/covers/${musicId}` });

  for (const candidate of candidates) {
    try {
      const upstream = await fetchWithTimeout(
        candidate.url,
        {
          method: "GET",
          headers: {
            "User-Agent": "maimai-b50-studio-bff/1.0",
            ...(candidate.headers || {}),
          },
        },
        8_000,
      );
      if (!upstream.ok) {
        if (
          candidate.isPrimaryCdn &&
          (upstream.status === 403 || upstream.status === 429 || upstream.status >= 500)
        ) {
          markCoverCdnFailed();
        }
        continue;
      }
      const contentType = upstream.headers.get("content-type") || "image/png";
      if (!contentType.toLowerCase().startsWith("image/")) continue;
      const buf = Buffer.from(await upstream.arrayBuffer());
      if (buf.length === 0 || buf.length > MAX_COVER_BYTES) continue;

      if (contentType.toLowerCase().includes("png")) {
        atomicWriteFile(cachePath, buf).catch(() => {});
      }

      applyCors(req, res, true);
      res.writeHead(200, {
        "Content-Type": contentType,
        "Content-Length": buf.length,
        "Cache-Control": "public, max-age=86400",
        "X-Cover-Cache": "MISS",
      });
      res.end(req.method?.toUpperCase() === "HEAD" ? undefined : buf);
      return;
    } catch {
      if (candidate.isPrimaryCdn) {
        markCoverCdnFailed();
      }
      // Try next fallback
    }
  }

  throw new HttpError(404, `Cover not found for musicId ${musicId}`);
}

async function cleanupDir(dirPath: string, ttlMs: number): Promise<number> {
  let removed = 0;
  let entries: string[];
  try {
    entries = await fs.readdir(dirPath);
  } catch {
    return 0;
  }

  const now = Date.now();
  for (const name of entries) {
    const fullPath = path.join(dirPath, name);
    try {
      const stat = await fs.stat(fullPath);
      if (!stat.isFile()) continue;
      // Also reap stray .tmp files older than 1 hour
      const isTmp = name.includes(".tmp.");
      const maxAge = isTmp ? 60 * 60 * 1000 : ttlMs;
      if (now - stat.mtimeMs > maxAge) {
        await fs.unlink(fullPath);
        removed++;
      }
    } catch {
      // Ignore races
    }
  }
  return removed;
}

async function runCleanup(cloudDb?: CloudDb): Promise<void> {
  const [snapRemoved, skinRemoved, coverRemoved, cloudInputRemoved] = await Promise.all([
    cleanupDir(SNAPSHOTS_DIR, EPHEMERAL_TTL_MS),
    cleanupDir(SKINS_DIR, EPHEMERAL_TTL_MS),
    cleanupDir(COVERS_DIR, COVER_CACHE_TTL_MS),
    cleanupDir(CLOUD_INPUTS_DIR, EPHEMERAL_TTL_MS),
  ]);
  const expiredSessions = cloudDb ? cloudDb.cleanupExpiredSessions() : 0;
  if (snapRemoved + skinRemoved + coverRemoved + cloudInputRemoved + expiredSessions > 0) {
    console.log(
      `[cleanup] removed snapshots=${snapRemoved} skins=${skinRemoved} covers=${coverRemoved} cloudInputs=${cloudInputRemoved} expiredSessions=${expiredSessions}`,
    );
  }
}

async function handleRequest(
  req: IncomingMessage,
  res: ServerResponse,
  cloudDb: CloudDb,
  cloudRouter: CloudRouter,
): Promise<void> {
  const method = (req.method || "GET").toUpperCase();
  const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
  const pathname = url.pathname.replace(/\/+$/, "") || "/";

  if (method === "OPTIONS") {
    applyCors(req, res, pathname.startsWith("/api/cover/"));
    res.writeHead(204);
    res.end();
    return;
  }

  const isGetOrHead = method === "GET" || method === "HEAD";

  if (isGetOrHead && pathname === "/api/health") {
    await handleHealth(req, res);
    return;
  }

  if (method === "POST" && pathname === "/api/github/oauth/exchange") {
    await handleGithubOAuthExchange(req, res);
    return;
  }

  if (method === "POST" && pathname === "/api/snapshots") {
    await handleCreateSnapshot(req, res);
    return;
  }

  if (isGetOrHead && pathname.startsWith("/api/snapshots/")) {
    const token = pathname.slice("/api/snapshots/".length);
    await handleGetSnapshot(req, res, token);
    return;
  }

  if (method === "POST" && pathname === "/api/skins") {
    await handleUploadSkin(req, res);
    return;
  }

  if (isGetOrHead && pathname.startsWith("/api/skins/") && pathname.endsWith(".zip")) {
    const id = pathname.slice("/api/skins/".length, -".zip".length);
    await handleGetSkin(req, res, id);
    return;
  }

  if (method === "POST" && pathname === "/api/prober/diving-fish") {
    await handleDivingFishProxy(req, res);
    return;
  }

  if (isGetOrHead && pathname === "/api/prober/lxns/bests") {
    await handleLxnsProxy(req, res, url);
    return;
  }

  if (isGetOrHead && pathname.startsWith("/api/cover/")) {
    const musicId = pathname.slice("/api/cover/".length);
    await handleCoverProxy(req, res, musicId);
    return;
  }

  if (pathname.startsWith("/api/cloud-auth/")) {
    const handled = await handleCloudAuthRequest(req, res, method, pathname, {
      db: cloudDb,
      sendJson,
      readJsonBody,
      fetchWithTimeout,
      createHttpError: (status, message) => new HttpError(status, message),
      publicBaseUrl: PUBLIC_BASE_URL,
    });
    if (handled) return;
  }

  if (
    pathname === "/api/cloud/status" ||
    pathname === "/api/preview-audio/warm" ||
    pathname === "/api/draft" ||
    pathname.startsWith("/api/cloud-jobs") ||
    pathname.startsWith("/api/internal/worker/")
  ) {
    const handled = await cloudRouter.handleRequest(req, res, method, pathname, url);
    if (handled) return;
  }

  throw new HttpError(404, "Not found");
}

async function main(): Promise<void> {
  await Promise.all([
    fs.mkdir(SNAPSHOTS_DIR, { recursive: true }),
    fs.mkdir(SKINS_DIR, { recursive: true }),
    fs.mkdir(COVERS_DIR, { recursive: true }),
    fs.mkdir(CLOUD_INPUTS_DIR, { recursive: true }),
  ]);

  const cloudDb = new CloudDb({ dataDir: DATA_DIR });
  const cloudRouter = new CloudRouter({
    db: cloudDb,
    cloudInputsDir: CLOUD_INPUTS_DIR,
    publicBaseUrl: PUBLIC_BASE_URL,
    applyCors,
    sendJson,
    readJsonBody,
    atomicWriteFile,
    isZipBuffer,
    createHttpError: (status, message) => new HttpError(status, message),
  });

  await runCleanup(cloudDb);
  const cleanupTimer = setInterval(() => {
    runCleanup(cloudDb).catch((err) => console.error("[cleanup] error:", err));
  }, CLEANUP_INTERVAL_MS);
  cleanupTimer.unref();

  const leaseReapTimer = setInterval(() => {
    try {
      const reaped = cloudDb.reapExpiredLeases();
      for (const row of reaped) {
        cloudRouter.broadcastJob(row);
      }
      if (reaped.length > 0) {
        cloudRouter.broadcastQueuedJobs();
        console.log(
          `[cloud-reaper] processed ${reaped.length} expired lease(s): ${reaped.map((r) => `${r.id}->${r.status}`).join(", ")}`,
        );
      }
    } catch (err) {
      console.error("[cloud-reaper] error:", err);
    }
  }, LEASE_REAP_INTERVAL_MS);
  leaseReapTimer.unref();

  const queueSseTimer = setInterval(() => {
    try {
      cloudRouter.broadcastQueuedJobs();
    } catch (err) {
      console.error("[cloud-sse-tick] error:", err);
    }
  }, QUEUE_SSE_TICK_INTERVAL_MS);
  queueSseTimer.unref();

  const server = http.createServer((req, res) => {
    handleRequest(req, res, cloudDb, cloudRouter).catch((err: unknown) => {
      if (res.headersSent) {
        res.end();
        return;
      }
      if (err instanceof HttpError) {
        sendJson(req, res, err.status, { error: err.message }, false);
        return;
      }
      console.error("[bff] unhandled error:", err);
      sendJson(req, res, 500, { error: "Internal server error" }, false);
    });
  });

  // Disable requestTimeout so SSE streams (/api/cloud-jobs/:id/events) stay open indefinitely.
  // Normal JSON/body reads enforce BODY_READ_TIMEOUT_MS explicitly in readBodyBuffer().
  server.requestTimeout = 0;
  server.headersTimeout = 15_000;
  server.keepAliveTimeout = 65_000;

  server.listen(PORT, HOST, () => {
    console.log(
      `[b50-studio-bff] listening on http://${HOST}:${PORT} (public=${PUBLIC_BASE_URL}, data=${DATA_DIR})`,
    );
  });

  const shutdown = (signal: string) => {
    console.log(`[b50-studio-bff] received ${signal}, shutting down...`);
    clearInterval(cleanupTimer);
    clearInterval(leaseReapTimer);
    clearInterval(queueSseTimer);
    cloudRouter.closeAllSse();
    server.close(() => {
      try {
        cloudDb.close();
      } catch {
        // ignore
      }
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10_000).unref();
  };

  process.on("SIGINT", () => shutdown("SIGINT"));
  process.on("SIGTERM", () => shutdown("SIGTERM"));
}

main().catch((err) => {
  console.error("[b50-studio-bff] fatal startup error:", err);
  process.exit(1);
});
