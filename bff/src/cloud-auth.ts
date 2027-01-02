import crypto from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { CloudDb, CloudSessionRow } from "./cloud-db.js";

export const CLOUD_SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
export const CLOUD_JWT_TTL_SEC = 30 * 24 * 60 * 60; // 30 days (2592000s)
export const SESSION_COOKIE_NAME = "b50_session";
const DEFAULT_MSH_USERINFO_URL = "https://maiscorehub.bakapiano.com/api/v1/oauth/userinfo";

let ephemeralFallbackJwtSecret: string | null = null;
let warnedFallbackSecret = false;

export interface CloudUserInfo {
  sub: string;
  username: string | null;
  displayName: string;
  avatarUrl: string | null;
  friendCode: string | null;
}

export interface BffJwtPayload {
  sub: string;
  name: string;
  username?: string | null;
  avatar?: string | null;
  fc?: string | null;
  iat: number;
  exp: number;
}

export interface CloudAuthDeps {
  db: CloudDb;
  sendJson: (
    req: IncomingMessage,
    res: ServerResponse,
    status: number,
    payload: unknown,
    allowWildcard?: boolean,
  ) => void;
  readJsonBody: <T = Record<string, unknown>>(req: IncomingMessage, maxBytes: number) => Promise<T>;
  fetchWithTimeout: (url: string, init?: RequestInit, timeoutMs?: number) => Promise<Response>;
  createHttpError: (status: number, message: string) => Error;
  mshUserInfoUrl?: string;
  jwtSecret?: string;
  publicBaseUrl?: string;
}

export function getBffJwtSecret(override?: string): string {
  const fromOverride = override?.trim();
  if (fromOverride) return fromOverride;
  const fromEnv = process.env.BFF_JWT_SECRET?.trim();
  if (fromEnv) return fromEnv;
  if (!ephemeralFallbackJwtSecret) {
    ephemeralFallbackJwtSecret = crypto.randomBytes(32).toString("hex");
    if (!warnedFallbackSecret) {
      warnedFallbackSecret = true;
      console.warn(
        "[cloud-auth] BFF_JWT_SECRET is not set; using ephemeral dev/test fallback secret",
      );
    }
  }
  return ephemeralFallbackJwtSecret;
}

function base64UrlEncode(input: Buffer | string): string {
  const buf = Buffer.isBuffer(input) ? input : Buffer.from(input, "utf8");
  return buf.toString("base64url");
}

function base64UrlDecodeToString(input: string): string {
  return Buffer.from(input, "base64url").toString("utf8");
}

export function signBffJwt(
  claims: {
    sub: string;
    name: string;
    username?: string | null;
    avatar?: string | null;
    fc?: string | null;
  },
  options: {
    secret?: string;
    nowSec?: number;
    ttlSec?: number;
    minIatSec?: number;
  } = {},
): { token: string; iat: number; exp: number } {
  const secret = getBffJwtSecret(options.secret);
  const baseNowSec = options.nowSec ?? Math.floor(Date.now() / 1000);
  const iat = Math.max(baseNowSec, options.minIatSec ?? 0);
  const ttlSec = Math.max(60, options.ttlSec ?? CLOUD_JWT_TTL_SEC);
  const exp = iat + ttlSec;

  const headerPart = base64UrlEncode(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const payloadObj: BffJwtPayload = {
    sub: claims.sub,
    name: claims.name,
    ...(claims.username ? { username: claims.username } : {}),
    ...(claims.avatar ? { avatar: claims.avatar } : {}),
    ...(claims.fc ? { fc: claims.fc } : {}),
    iat,
    exp,
  };
  const payloadPart = base64UrlEncode(JSON.stringify(payloadObj));
  const signingInput = `${headerPart}.${payloadPart}`;
  const sigPart = crypto
    .createHmac("sha256", secret)
    .update(signingInput, "utf8")
    .digest("base64url");

  return { token: `${signingInput}.${sigPart}`, iat, exp };
}

export function verifyBffJwt(
  token: string,
  options: { secret?: string; nowSec?: number } = {},
): BffJwtPayload | null {
  if (!token || token.length > 4096) return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [headerPart, payloadPart, sigPart] = parts;
  if (!headerPart || !payloadPart || !sigPart) return null;

  let header: Record<string, unknown>;
  try {
    header = JSON.parse(base64UrlDecodeToString(headerPart)) as Record<string, unknown>;
  } catch {
    return null;
  }
  if (header.alg !== "HS256") return null;

  const secret = getBffJwtSecret(options.secret);
  const expectedSig = crypto
    .createHmac("sha256", secret)
    .update(`${headerPart}.${payloadPart}`, "utf8")
    .digest();
  let providedSig: Buffer;
  try {
    providedSig = Buffer.from(sigPart, "base64url");
  } catch {
    return null;
  }
  if (providedSig.length !== expectedSig.length) return null;
  if (!crypto.timingSafeEqual(providedSig, expectedSig)) return null;

  let payload: Record<string, unknown>;
  try {
    payload = JSON.parse(base64UrlDecodeToString(payloadPart)) as Record<string, unknown>;
  } catch {
    return null;
  }

  const sub = typeof payload.sub === "string" ? payload.sub.trim() : "";
  const name = typeof payload.name === "string" ? payload.name.trim() : "";
  const iat = typeof payload.iat === "number" ? payload.iat : NaN;
  const exp = typeof payload.exp === "number" ? payload.exp : NaN;
  const nowSec = options.nowSec ?? Math.floor(Date.now() / 1000);

  if (!sub || !Number.isFinite(iat) || !Number.isFinite(exp) || exp <= nowSec) {
    return null;
  }

  return {
    sub,
    name: name || `Player-${sub.slice(-6)}`,
    username: typeof payload.username === "string" ? payload.username : null,
    avatar: typeof payload.avatar === "string" ? payload.avatar : null,
    fc: typeof payload.fc === "string" ? payload.fc : null,
    iat,
    exp,
  };
}

export function hashCloudSessionToken(token: string): string {
  return crypto.createHash("sha256").update(token, "utf8").digest("hex");
}

export function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(";")) {
    const idx = part.indexOf("=");
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      try {
        out[key] = decodeURIComponent(val);
      } catch {
        out[key] = val;
      }
    }
  }
  return out;
}

export function extractCloudSessionToken(
  req: IncomingMessage,
  url?: URL,
  allowQueryToken = false,
): string | null {
  const auth = req.headers.authorization;
  if (typeof auth === "string") {
    const m = auth.match(/^Bearer\s+(.+)$/i);
    if (m && m[1].trim()) {
      return m[1].trim();
    }
  }
  const cookies = parseCookies(req.headers.cookie);
  if (cookies[SESSION_COOKIE_NAME]) {
    return cookies[SESSION_COOKIE_NAME];
  }
  if (allowQueryToken && url) {
    const q = url.searchParams.get("token")?.trim();
    if (q) return q;
  }
  return null;
}

export function resolveSessionFromToken(
  token: string,
  db: CloudDb,
  options: { secret?: string; nowMs?: number } = {},
): CloudSessionRow | null {
  if (!token || token.length > 4096) return null;
  const nowMs = options.nowMs ?? Date.now();
  const nowSec = Math.floor(nowMs / 1000);

  // Backward-compatible legacy opaque session tokens (`b50_cs_...`)
  if (token.startsWith("b50_cs_")) {
    if (token.length > 160) return null;
    return db.getSessionByTokenHash(hashCloudSessionToken(token), nowMs);
  }

  // Independent B50 Studio HS256 JWT
  const payload = verifyBffJwt(token, { secret: options.secret, nowSec });
  if (!payload) return null;

  const validAfter = db.getTokenValidAfter(payload.sub);
  if (payload.iat < validAfter) {
    return null;
  }

  return {
    token_hash: "",
    user_sub: payload.sub,
    username: payload.username ?? null,
    display_name: payload.name,
    avatar_url: payload.avatar ?? null,
    friend_code: payload.fc ?? null,
    expires_at: payload.exp * 1000,
    created_at: payload.iat * 1000,
  };
}

export function authenticateCloudSession(
  req: IncomingMessage,
  db: CloudDb,
  url?: URL,
  allowQueryToken = false,
  secret?: string,
): CloudSessionRow | null {
  const token = extractCloudSessionToken(req, url, allowQueryToken);
  if (!token) return null;
  return resolveSessionFromToken(token, db, { secret });
}

export function sessionRowToUser(row: CloudSessionRow): CloudUserInfo {
  return {
    sub: row.user_sub,
    username: row.username,
    displayName: row.display_name,
    avatarUrl: row.avatar_url,
    friendCode: row.friend_code ?? null,
  };
}

function isRequestHttps(req: IncomingMessage, publicBaseUrl?: string): boolean {
  const xfp = String(req.headers["x-forwarded-proto"] || "").toLowerCase();
  if (xfp === "https") return true;
  if (xfp === "http") return false;
  const host = String(req.headers.host || "").toLowerCase();
  if (host.startsWith("127.0.0.1") || host.startsWith("localhost")) return false;
  return Boolean(publicBaseUrl && publicBaseUrl.startsWith("https://"));
}

function buildSessionCookieHeader(
  value: string,
  maxAgeSec: number,
  secure: boolean,
): string {
  const parts = [
    `${SESSION_COOKIE_NAME}=${value}`,
    "Path=/",
    "HttpOnly",
    ...(secure ? ["Secure"] : []),
    "SameSite=Lax",
    `Max-Age=${maxAgeSec}`,
  ];
  return parts.join("; ");
}

export const DEFAULT_DOWNLOAD_URL_TTL_SECONDS = 1800; // 30 minutes
export const MAX_DOWNLOAD_URL_TTL_SECONDS = 3600; // 60 minutes hard cap

export type InAppBrowserKind = "wechat" | "qq" | null;

/**
 * Detect WeChat / QQ / TIM / Qzone in-app WebViews from the HTTP User-Agent header.
 * These WebViews play MP4 attachment links inline instead of saving them.
 */
export function detectInAppBrowser(userAgent: string | string[] | undefined): InAppBrowserKind {
  const ua = Array.isArray(userAgent) ? userAgent.join(" ") : userAgent ?? "";
  if (!ua) return null;
  if (/MicroMessenger|wxwork|WeCom/i.test(ua)) return "wechat";
  if (/(?:\bQQ\/|\bTIM\/|\bQzone\/|\bV1_(?:IPH|AND)_SQ_)/i.test(ua)) return "qq";
  return null;
}

/**
 * Pure helper to generate Aliyun CDN EdgeScript IP-bound download URL (and optional Type-A aliauth).
 * EdgeScript checks: md5(uri + '-' + exp + '-' + clientIp + '-' + edgeSecret)
 * Type-A aliauth checks: auth_key = {ts}-{rand}-0-{md5(uri + '-' + ts + '-' + rand + '-0-' + aliauthKey)}
 */
export function signEdgeDownloadUrl(input: {
  baseUrl: string;
  objectKey: string;
  clientIp: string;
  edgeSecret: string;
  aliauthKey?: string;
  ttlSeconds?: number;
  aliauthDeltaSeconds?: number;
  nowMs?: number;
  randHex?: string;
}): { url: string; expiresAt: string; exp: number; sig: string } {
  const cleanBase = input.baseUrl.replace(/\/+$/, "");
  const cleanKey = input.objectKey.replace(/^\/+/, "");
  if (!cleanKey.startsWith("exports/b50-video/")) {
    throw new Error(`Refusing to sign download URL outside exports/b50-video/: ${cleanKey}`);
  }
  const pathname = `/${cleanKey}`;
  const nowSec = Math.floor((input.nowMs ?? Date.now()) / 1000);
  const ttl = Math.max(
    60,
    Math.min(
      MAX_DOWNLOAD_URL_TTL_SECONDS,
      input.ttlSeconds ?? DEFAULT_DOWNLOAD_URL_TTL_SECONDS,
    ),
  );
  const exp = nowSec + ttl;
  const sig = crypto
    .createHash("md5")
    .update(`${pathname}-${exp}-${input.clientIp}-${input.edgeSecret}`, "utf8")
    .digest("hex");

  const params = new URLSearchParams();
  params.set("exp", String(exp));
  params.set("sig", sig);

  const aliauthKey = input.aliauthKey?.trim();
  if (aliauthKey) {
    // Aliyun Type-A aliauth with ali_auth_delta=300 accepts requests until ts + delta.
    // Set ts = exp - delta so Type-A expires in sync with EdgeScript `exp`.
    const delta = Math.max(0, input.aliauthDeltaSeconds ?? 300);
    const ts = Math.max(nowSec, exp - delta);
    const rand = input.randHex || crypto.randomBytes(8).toString("hex");
    const uid = "0";
    const authHash = crypto
      .createHash("md5")
      .update(`${pathname}-${ts}-${rand}-${uid}-${aliauthKey}`, "utf8")
      .digest("hex");
    params.set("auth_key", `${ts}-${rand}-${uid}-${authHash}`);
  }

  return {
    url: `${cleanBase}${pathname}?${params.toString()}`,
    expiresAt: new Date(exp * 1000).toISOString(),
    exp,
    sig,
  };
}

export async function handleCloudAuthRequest(
  req: IncomingMessage,
  res: ServerResponse,
  method: string,
  pathname: string,
  deps: CloudAuthDeps,
): Promise<boolean> {
  const secureCookie = isRequestHttps(req, deps.publicBaseUrl);

  if (method === "POST" && pathname === "/api/cloud-auth/session") {
    const body = await deps.readJsonBody<{ accessToken?: unknown; access_token?: unknown }>(
      req,
      16 * 1024,
    );
    const rawToken =
      typeof body.accessToken === "string"
        ? body.accessToken.trim()
        : typeof body.access_token === "string"
          ? body.access_token.trim()
          : "";
    if (!rawToken || !rawToken.startsWith("msh_oa_") || rawToken.length > 512) {
      throw deps.createHttpError(400, "缺少有效的 maimai score hub OAuth accessToken");
    }

    const userInfoUrl =
      deps.mshUserInfoUrl ||
      process.env.MSH_OAUTH_USERINFO_URL?.trim() ||
      DEFAULT_MSH_USERINFO_URL;

    let upstream: Response;
    try {
      upstream = await deps.fetchWithTimeout(
        userInfoUrl,
        {
          method: "GET",
          headers: {
            Authorization: `Bearer ${rawToken}`,
            Accept: "application/json",
            "User-Agent": "maimai-b50-studio-bff/1.0",
          },
        },
        10_000,
      );
    } catch {
      throw deps.createHttpError(502, "无法连接到 maimai score hub 验证登录状态");
    }

    if (upstream.status === 401 || upstream.status === 403) {
      throw deps.createHttpError(401, "maimai score hub 登录凭证无效或已过期，请重新登录");
    }
    if (!upstream.ok) {
      throw deps.createHttpError(502, `maimai score hub 校验异常 (HTTP ${upstream.status})`);
    }

    let info: Record<string, unknown>;
    try {
      info = (await upstream.json()) as Record<string, unknown>;
    } catch {
      throw deps.createHttpError(502, "maimai score hub 返回格式异常");
    }

    const sub = typeof info.sub === "string" ? info.sub.trim() : "";
    if (!sub) {
      throw deps.createHttpError(502, "maimai score hub 未返回有效用户标识");
    }
    const username =
      typeof info.username === "string" && info.username.trim() ? info.username.trim() : null;
    const displayName =
      (typeof info.displayName === "string" && info.displayName.trim()) ||
      username ||
      `Player-${sub.slice(-6)}`;
    const avatarUrl =
      typeof info.avatarUrl === "string" && info.avatarUrl.trim() ? info.avatarUrl.trim() : null;
    const friendCode =
      typeof info.friendCode === "string" && info.friendCode.trim()
        ? info.friendCode.trim()
        : null;

    const minIatSec = deps.db.getTokenValidAfter(sub);
    const { token, exp } = signBffJwt(
      {
        sub,
        name: displayName,
        username,
        avatar: avatarUrl,
        fc: friendCode,
      },
      {
        secret: deps.jwtSecret,
        minIatSec,
        ttlSec: CLOUD_JWT_TTL_SEC,
      },
    );

    const quota = deps.db.getUserQuota(sub);
    const draftMeta = deps.db.getUserDraftMeta(sub);

    res.setHeader(
      "Set-Cookie",
      buildSessionCookieHeader(token, CLOUD_JWT_TTL_SEC, secureCookie),
    );

    deps.sendJson(req, res, 200, {
      ok: true,
      token,
      sessionToken: token,
      expiresAt: new Date(exp * 1000).toISOString(),
      user: {
        sub,
        username,
        displayName,
        avatarUrl,
        friendCode,
      },
      quota,
      hasDraft: draftMeta.hasDraft,
      draftUpdatedAt: draftMeta.draftUpdatedAt,
      draftVersion: draftMeta.draftVersion,
    });
    return true;
  }

  if ((method === "GET" || method === "HEAD") && pathname === "/api/cloud-auth/me") {
    const session = authenticateCloudSession(req, deps.db, undefined, false, deps.jwtSecret);
    if (!session) {
      throw deps.createHttpError(401, "未登录云端会话或会话已过期");
    }
    const quota = deps.db.getUserQuota(session.user_sub);
    const draftMeta = deps.db.getUserDraftMeta(session.user_sub);
    deps.sendJson(req, res, 200, {
      user: sessionRowToUser(session),
      expiresAt: new Date(session.expires_at).toISOString(),
      quota,
      hasDraft: draftMeta.hasDraft,
      draftUpdatedAt: draftMeta.draftUpdatedAt,
      draftVersion: draftMeta.draftVersion,
    });
    return true;
  }

  if (method === "POST" && pathname === "/api/cloud-auth/logout") {
    const rawToken = extractCloudSessionToken(req);
    if (rawToken) {
      if (rawToken.startsWith("b50_cs_")) {
        const legacy = deps.db.getSessionByTokenHash(hashCloudSessionToken(rawToken));
        deps.db.deleteSession(hashCloudSessionToken(rawToken));
        if (legacy) {
          deps.db.revokeUserTokensBefore(legacy.user_sub, Math.floor(Date.now() / 1000) + 1);
        }
      } else {
        const verified = verifyBffJwt(rawToken, { secret: deps.jwtSecret });
        if (verified) {
          deps.db.revokeUserTokensBefore(verified.sub, Math.floor(Date.now() / 1000) + 1);
        }
      }
    }
    res.setHeader("Set-Cookie", buildSessionCookieHeader("", 0, secureCookie));
    deps.sendJson(req, res, 200, { ok: true });
    return true;
  }

  return false;
}
