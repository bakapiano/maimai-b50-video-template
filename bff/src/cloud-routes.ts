import crypto from "node:crypto";
import fs from "node:fs/promises";
import type { IncomingMessage, ServerResponse } from "node:http";
import path from "node:path";
import {
  authenticateCloudSession,
  DEFAULT_DOWNLOAD_URL_TTL_SECONDS,
  detectInAppBrowser,
  signEdgeDownloadUrl,
} from "./cloud-auth.js";
import {
  CloudDbError,
  type CloudDb,
  type CloudJobRow,
  type CloudJobView,
} from "./cloud-db.js";

const JOB_ID_RE = /^[A-Za-z0-9_-]{8,64}$/;
const MAX_CLOUD_JOB_BODY_BYTES = 22 * 1024 * 1024; // b50.json + optional base64 custom skin zip
const MAX_SNAPSHOT_JSON_BYTES = 512 * 1024;
const MAX_DRAFT_BODY_BYTES = 512 * 1024 + 4096;
const MAX_SKIN_ZIP_BYTES = 15 * 1024 * 1024;
const MAX_WORKER_JSON_BYTES = 256 * 1024;
const SSE_PING_INTERVAL_MS = 15_000;
const PREVIEW_AUDIO_WARM_WINDOW_MS = 60_000;
const PREVIEW_AUDIO_WARM_MAX_PER_IP = 30;

export interface CloudRoutesDeps {
  db: CloudDb;
  cloudInputsDir: string;
  publicBaseUrl: string;
  applyCors: (req: IncomingMessage, res: ServerResponse, allowWildcard?: boolean) => void;
  sendJson: (
    req: IncomingMessage,
    res: ServerResponse,
    status: number,
    payload: unknown,
    allowWildcard?: boolean,
  ) => void;
  readJsonBody: <T = Record<string, unknown>>(req: IncomingMessage, maxBytes: number) => Promise<T>;
  atomicWriteFile: (filePath: string, data: Buffer | string) => Promise<void>;
  isZipBuffer: (buf: Buffer) => boolean;
  createHttpError: (status: number, message: string) => Error;
}

interface SseClient {
  res: ServerResponse;
  pingTimer: ReturnType<typeof setInterval>;
}

function constantTimeEquals(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function sanitizeFilename(raw: string): string {
  const cleaned = raw
    .replace(/[^A-Za-z0-9._\u4e00-\u9fa5-]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 48);
  return cleaned || "player";
}

function extractClientIp(req: IncomingMessage): string {
  const xRealIp = req.headers["x-real-ip"];
  if (typeof xRealIp === "string" && xRealIp.trim()) {
    return normalizeIp(xRealIp.trim());
  }
  const xff = req.headers["x-forwarded-for"];
  if (typeof xff === "string" && xff.trim()) {
    const first = xff.split(",")[0]?.trim();
    if (first) return normalizeIp(first);
  }
  return normalizeIp(req.socket.remoteAddress || "127.0.0.1");
}

function normalizeIp(ip: string): string {
  return ip.startsWith("::ffff:") ? ip.slice(7) : ip;
}

function countVisibleItems(arr: unknown): number {
  if (!Array.isArray(arr)) return 0;
  let count = 0;
  for (const item of arr) {
    if (item && typeof item === "object" && (item as Record<string, unknown>).hidden === true) {
      continue;
    }
    count++;
  }
  return count;
}

function countVisibleSongs(b50: Record<string, unknown>): number {
  const b35 = countVisibleItems(b50.b35);
  const b15 = countVisibleItems(b50.b15);
  if (b35 + b15 > 0) return b35 + b15;
  const records = countVisibleItems(b50.records);
  if (records > 0) return records;
  return 1;
}

function estimateTotalSteps(b50: Record<string, unknown>): number {
  const songs = countVisibleSongs(b50);
  const slides = countVisibleItems(b50.slides);
  return Math.max(1, songs + slides + 2); // + intro/merge steps
}

function isTerminalStatus(status: CloudJobView["status"]): boolean {
  return status === "completed" || status === "failed" || status === "cancelled";
}

function writeSseEvent(res: ServerResponse, event: string, data: unknown): void {
  if (res.writableEnded || res.destroyed) return;
  res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

export class CloudRouter {
  private readonly deps: CloudRoutesDeps;
  private readonly sseClients = new Map<string, Set<SseClient>>();
  private readonly warmRateByIp = new Map<string, number[]>();

  constructor(deps: CloudRoutesDeps) {
    this.deps = deps;
  }

  private checkPreviewAudioWarmRateLimit(ip: string, now = Date.now()): boolean {
    if (this.warmRateByIp.size > 2000) {
      const cutoff = now - PREVIEW_AUDIO_WARM_WINDOW_MS;
      for (const [k, list] of this.warmRateByIp.entries()) {
        const recent = list.filter((t) => t > cutoff);
        if (recent.length === 0) this.warmRateByIp.delete(k);
        else this.warmRateByIp.set(k, recent);
      }
    }
    const cutoff = now - PREVIEW_AUDIO_WARM_WINDOW_MS;
    const prev = (this.warmRateByIp.get(ip) ?? []).filter((t) => t > cutoff);
    if (prev.length >= PREVIEW_AUDIO_WARM_MAX_PER_IP) {
      this.warmRateByIp.set(ip, prev);
      return false;
    }
    prev.push(now);
    this.warmRateByIp.set(ip, prev);
    return true;
  }

  broadcastJob(row: CloudJobRow): void {
    const clients = this.sseClients.get(row.id);
    if (!clients || clients.size === 0) return;

    const view = this.deps.db.toJobView(row);
    const eventName =
      view.status === "completed"
        ? "done"
        : view.status === "failed" || view.status === "cancelled"
          ? "error"
          : "progress";

    for (const client of Array.from(clients)) {
      try {
        writeSseEvent(client.res, eventName, view);
        if (isTerminalStatus(view.status)) {
          this.removeSseClient(row.id, client);
          client.res.end();
        }
      } catch {
        this.removeSseClient(row.id, client);
      }
    }
  }

  broadcastQueuedJobs(): void {
    if (this.sseClients.size === 0) return;
    const queued = this.deps.db.listQueuedJobs();
    for (const row of queued) {
      if (this.sseClients.has(row.id)) {
        this.broadcastJob(row);
      }
    }
  }

  closeAllSse(): void {
    for (const [jobId, set] of this.sseClients.entries()) {
      for (const client of Array.from(set)) {
        clearInterval(client.pingTimer);
        try {
          client.res.end();
        } catch {
          // ignore
        }
      }
      this.sseClients.delete(jobId);
    }
  }

  private addSseClient(jobId: string, client: SseClient): void {
    let set = this.sseClients.get(jobId);
    if (!set) {
      set = new Set();
      this.sseClients.set(jobId, set);
    }
    set.add(client);
  }

  private removeSseClient(jobId: string, client: SseClient): void {
    clearInterval(client.pingTimer);
    const set = this.sseClients.get(jobId);
    if (!set) return;
    set.delete(client);
    if (set.size === 0) {
      this.sseClients.delete(jobId);
    }
  }

  private assertWorkerSecret(req: IncomingMessage): void {
    const expected = process.env.CLOUD_WORKER_SECRET?.trim() || "";
    if (!expected) {
      throw this.deps.createHttpError(503, "Cloud worker secret is not configured");
    }
    const provided =
      typeof req.headers["x-worker-secret"] === "string"
        ? req.headers["x-worker-secret"].trim()
        : "";
    if (!provided || !constantTimeEquals(provided, expected)) {
      throw this.deps.createHttpError(401, "Invalid worker secret");
    }
  }

  private async cleanupJobInputFiles(row: CloudJobRow): Promise<void> {
    const targets = [row.snapshot_path, row.skin_zip_path].filter(Boolean) as string[];
    await Promise.all(targets.map((p) => fs.unlink(p).catch(() => {})));
  }

  async handleRequest(
    req: IncomingMessage,
    res: ServerResponse,
    method: string,
    pathname: string,
    url: URL,
  ): Promise<boolean> {
    try {
      return await this.dispatch(req, res, method, pathname, url);
    } catch (err) {
      if (err instanceof CloudDbError) {
        this.deps.sendJson(req, res, err.status, {
          error: err.message,
          code: err.code,
        });
        return true;
      }
      throw err;
    }
  }

  private async dispatch(
    req: IncomingMessage,
    res: ServerResponse,
    method: string,
    pathname: string,
    url: URL,
  ): Promise<boolean> {
    const isGetOrHead = method === "GET" || method === "HEAD";

    // ---- Cloud Draft Sync (/api/draft) ----
    if (pathname === "/api/draft") {
      const session = authenticateCloudSession(req, this.deps.db);
      if (!session) {
        throw this.deps.createHttpError(401, "请先登录 maimai score hub 后再同步云端草稿");
      }

      if (isGetOrHead) {
        const draft = this.deps.db.getUserDraft(session.user_sub);
        const draftObj =
          draft.b50 && typeof draft.b50 === "object"
            ? (draft.b50 as Record<string, unknown>)
            : null;
        const songCount =
          (Array.isArray(draftObj?.b35) ? draftObj.b35.length : 0) +
          (Array.isArray(draftObj?.b15) ? draftObj.b15.length : 0);
        const valid = draft.exists && songCount > 0;
        this.deps.sendJson(req, res, 200, {
          ok: true,
          exists: valid,
          version: valid ? draft.version : 0,
          updatedAt: valid ? draft.updatedAt : null,
          b50: valid ? draft.b50 : null,
        });
        return true;
      }

      if (method === "PUT") {
        const body = await this.deps.readJsonBody<{
          b50?: unknown;
          expectedVersion?: unknown;
          force?: unknown;
        }>(req, MAX_DRAFT_BODY_BYTES);

        if (!body.b50 || typeof body.b50 !== "object" || Array.isArray(body.b50)) {
          throw this.deps.createHttpError(400, "缺少有效的 b50 草稿对象");
        }
        const b50Obj = body.b50 as Record<string, unknown>;
        const songCount =
          (Array.isArray(b50Obj.b35) ? b50Obj.b35.length : 0) +
          (Array.isArray(b50Obj.b15) ? b50Obj.b15.length : 0);
        if (songCount === 0) {
          throw this.deps.createHttpError(400, "空 B50 数据不会保存到云端草稿");
        }
        const serializedBytes = Buffer.byteLength(JSON.stringify(b50Obj), "utf8");
        if (serializedBytes > MAX_SNAPSHOT_JSON_BYTES) {
          throw this.deps.createHttpError(
            413,
            `草稿大小超出 512 KB 上限 (${serializedBytes} bytes)`,
          );
        }

        const expectedVersion =
          typeof body.expectedVersion === "number" && Number.isInteger(body.expectedVersion)
            ? body.expectedVersion
            : undefined;
        const force = body.force === true;

        const result = this.deps.db.upsertUserDraft(session.user_sub, b50Obj, {
          expectedVersion,
          force,
        });

        if (result.conflict) {
          this.deps.sendJson(req, res, 409, {
            ok: false,
            error: "DRAFT_CONFLICT",
            version: result.version,
            updatedAt: result.updatedAt,
            b50: result.b50,
          });
          return true;
        }

        this.deps.sendJson(req, res, 200, {
          ok: true,
          version: result.version,
          updatedAt: result.updatedAt,
        });
        return true;
      }

      if (method === "DELETE") {
        this.deps.db.deleteUserDraft(session.user_sub);
        this.deps.sendJson(req, res, 200, { ok: true });
        return true;
      }
    }

    // ---- Public preview-audio lazy transcode trigger ----
    if (method === "POST" && pathname === "/api/preview-audio/warm") {
      const clientIp = extractClientIp(req);
      if (!this.checkPreviewAudioWarmRateLimit(clientIp)) {
        throw this.deps.createHttpError(429, "Too many preview audio warm requests");
      }
      const body = await this.deps.readJsonBody<{ lxnsMusicId?: unknown }>(req, 4096);
      const rawId = Number(body.lxnsMusicId);
      if (!Number.isInteger(rawId) || rawId < 1 || rawId > 99_999) {
        throw this.deps.createHttpError(400, "Invalid lxnsMusicId (expected integer 1..99999)");
      }
      const result = this.deps.db.requestPreviewAudioWarm(rawId);
      this.deps.sendJson(req, res, 202, {
        ok: true,
        lxnsMusicId: rawId,
        status: result.status,
      });
      return true;
    }

    // ---- Public status ----
    if (isGetOrHead && pathname === "/api/cloud/status") {
      const { onlineWorkers, busyWorkers } = this.deps.db.getOnlineWorkerStats();
      const queuedCount = this.deps.db.getQueuedCount();
      const egress = this.deps.db.getEgressUsage();
      const etaSummary = this.deps.db.getQueueEtaSummary();
      const session = authenticateCloudSession(req, this.deps.db);
      const userQuota = session ? this.deps.db.getUserQuota(session.user_sub) : null;

      this.deps.sendJson(req, res, 200, {
        ok: true,
        onlineWorkers,
        busyWorkers,
        queuedCount,
        maxQueue: this.deps.db.maxGlobalQueue,
        egressAvailable: egress.egressAvailable,
        dailyLimit: this.deps.db.dailyRenderLimitPerUser,
        maxDownloads: this.deps.db.maxDownloadsPerVideo,
        estimatedQueueWaitSec: etaSummary.estimatedQueueWaitSec,
        secPerSong1080p60: etaSummary.secPerSong1080p60,
        fixedOverheadSec: etaSummary.fixedOverheadSec,
        userQuota,
      });
      return true;
    }

    // ---- User routes ----
    if (method === "POST" && pathname === "/api/cloud-jobs") {
      const session = authenticateCloudSession(req, this.deps.db);
      if (!session) {
        throw this.deps.createHttpError(401, "请先登录 maimai score hub 后再使用云端渲染");
      }

      const body = await this.deps.readJsonBody<{
        b50?: unknown;
        skinZipBase64?: unknown;
        resolution?: unknown;
        fps?: unknown;
      }>(req, MAX_CLOUD_JOB_BODY_BYTES);

      if (!body.b50 || typeof body.b50 !== "object" || Array.isArray(body.b50)) {
        throw this.deps.createHttpError(400, "缺少有效的 b50 数据");
      }
      const b50Obj = body.b50 as Record<string, unknown>;
      const normalizedJson = Buffer.from(JSON.stringify(b50Obj), "utf8");
      if (normalizedJson.length > MAX_SNAPSHOT_JSON_BYTES) {
        throw this.deps.createHttpError(
          413,
          `b50 数据超出上限 (${MAX_SNAPSHOT_JSON_BYTES} bytes)`,
        );
      }

      const resolution = body.resolution === "720p" ? "720p" : "1080p";
      const fps = body.fps === 30 || body.fps === "30" ? 30 : 60;

      let skinBuf: Buffer | null = null;
      if (typeof body.skinZipBase64 === "string" && body.skinZipBase64.trim()) {
        const cleanB64 = body.skinZipBase64.replace(/^data:[^;]+;base64,/, "").trim();
        skinBuf = Buffer.from(cleanB64, "base64");
        if (skinBuf.length === 0 || skinBuf.length > MAX_SKIN_ZIP_BYTES) {
          throw this.deps.createHttpError(413, "自定义皮肤压缩包超出 15 MB 上限");
        }
        if (!this.deps.isZipBuffer(skinBuf)) {
          throw this.deps.createHttpError(400, "自定义皮肤不是有效的 .zip 文件");
        }
      }

      const jobId = `cj_${crypto.randomBytes(10).toString("hex")}`;
      const snapshotPath = path.join(this.deps.cloudInputsDir, `${jobId}.json`);
      const skinZipPath = skinBuf
        ? path.join(this.deps.cloudInputsDir, `${jobId}.skin.zip`)
        : null;

      await this.deps.atomicWriteFile(snapshotPath, normalizedJson);
      if (skinBuf && skinZipPath) {
        await this.deps.atomicWriteFile(skinZipPath, skinBuf);
      }

      const userObj =
        b50Obj.user && typeof b50Obj.user === "object"
          ? (b50Obj.user as Record<string, unknown>)
          : null;
      const rawName =
        (typeof userObj?.username === "string" && userObj.username.trim()) ||
        (typeof userObj?.displayName === "string" && userObj.displayName.trim()) ||
        session.display_name;
      const outputFilename = `b50-${sanitizeFilename(rawName)}-${resolution}-${fps}fps.mp4`;

      try {
        const row = this.deps.db.enqueueJob({
          id: jobId,
          userSub: session.user_sub,
          userDisplayName: session.display_name,
          resolution,
          fps,
          totalSteps: estimateTotalSteps(b50Obj),
          songCount: countVisibleSongs(b50Obj),
          snapshotPath,
          skinZipPath,
          outputFilename,
        });
        this.deps.sendJson(req, res, 202, { job: this.deps.db.toJobView(row) });
      } catch (err) {
        await fs.unlink(snapshotPath).catch(() => {});
        if (skinZipPath) await fs.unlink(skinZipPath).catch(() => {});
        throw err;
      }
      return true;
    }

    if (isGetOrHead && pathname === "/api/cloud-jobs") {
      const session = authenticateCloudSession(req, this.deps.db);
      if (!session) {
        throw this.deps.createHttpError(401, "未登录云端渲染会话");
      }
      const rows = this.deps.db.listUserJobs(session.user_sub);
      this.deps.sendJson(req, res, 200, {
        jobs: rows.map((r) => this.deps.db.toJobView(r)),
      });
      return true;
    }

    // Match /api/cloud-jobs/:id[/events|/cancel|/download-url]
    const jobMatch = pathname.match(/^\/api\/cloud-jobs\/([^/]+)(?:\/(events|cancel|download-url))?$/);
    if (jobMatch) {
      const jobId = jobMatch[1];
      const subAction = jobMatch[2] || "";
      if (!JOB_ID_RE.test(jobId)) {
        throw this.deps.createHttpError(400, "无效的任务 ID");
      }

      if (isGetOrHead && !subAction) {
        const session = authenticateCloudSession(req, this.deps.db);
        if (!session) {
          throw this.deps.createHttpError(401, "未登录云端渲染会话");
        }
        const row = this.deps.db.getJobById(jobId);
        if (!row || row.user_sub !== session.user_sub) {
          throw this.deps.createHttpError(404, "任务不存在");
        }
        this.deps.sendJson(req, res, 200, { job: this.deps.db.toJobView(row) });
        return true;
      }

      if (method === "GET" && subAction === "events") {
        const session = authenticateCloudSession(req, this.deps.db, url, true);
        if (!session) {
          throw this.deps.createHttpError(401, "未登录云端渲染会话");
        }
        const row = this.deps.db.getJobById(jobId);
        if (!row || row.user_sub !== session.user_sub) {
          throw this.deps.createHttpError(404, "任务不存在");
        }

        this.deps.applyCors(req, res, false);
        res.writeHead(200, {
          "Content-Type": "text/event-stream; charset=utf-8",
          "Cache-Control": "no-cache, no-transform",
          Connection: "keep-alive",
          "X-Accel-Buffering": "no",
        });
        res.flushHeaders?.();

        const view = this.deps.db.toJobView(row);
        const initialEvent =
          view.status === "completed"
            ? "done"
            : view.status === "failed" || view.status === "cancelled"
              ? "error"
              : "progress";
        writeSseEvent(res, initialEvent, view);

        if (isTerminalStatus(view.status)) {
          res.end();
          return true;
        }

        const pingTimer = setInterval(() => {
          if (res.writableEnded || res.destroyed) {
            this.removeSseClient(jobId, client);
            return;
          }
          res.write(": ping\n\n");
        }, SSE_PING_INTERVAL_MS);
        pingTimer.unref();

        const client: SseClient = { res, pingTimer };
        this.addSseClient(jobId, client);

        req.on("close", () => {
          this.removeSseClient(jobId, client);
        });
        return true;
      }

      if (method === "POST" && subAction === "cancel") {
        const session = authenticateCloudSession(req, this.deps.db);
        if (!session) {
          throw this.deps.createHttpError(401, "未登录云端渲染会话");
        }
        const updated = this.deps.db.cancelUserJob(jobId, session.user_sub);
        if (updated.status === "cancelled") {
          this.cleanupJobInputFiles(updated).catch(() => {});
        }
        this.broadcastJob(updated);
        if (updated.status === "cancelled") {
          this.broadcastQueuedJobs();
        }
        this.deps.sendJson(req, res, 200, {
          ok: true,
          job: this.deps.db.toJobView(updated),
        });
        return true;
      }

      if (method === "POST" && subAction === "download-url") {
        const session = authenticateCloudSession(req, this.deps.db);
        if (!session) {
          throw this.deps.createHttpError(401, "未登录云端渲染会话");
        }
        const baseUrl = (
          process.env.EXPORT_CDN_BASE_URL?.trim() ||
          "https://export-cdn.maiscorehub.bakapiano.com"
        ).replace(/\/+$/, "");
        const edgeSecret = process.env.EXPORT_CDN_EDGE_SECRET?.trim() || "";
        const aliauthKey = process.env.EXPORT_CDN_ALIAUTH_KEY?.trim() || "";
        if (!edgeSecret) {
          throw this.deps.createHttpError(503, "CDN 签名密钥尚未配置");
        }

        const clientIp = extractClientIp(req);
        const nowMs = Date.now();
        const windowMs = DEFAULT_DOWNLOAD_URL_TTL_SECONDS * 1000;
        const { job, remainingDownloads, reusedGrant, grantCreatedAt } =
          this.deps.db.consumeDownloadGrant(
            jobId,
            session.user_sub,
            clientIp,
            nowMs,
            windowMs,
          );

        const effectiveTtlSeconds = reusedGrant
          ? Math.max(
              60,
              Math.ceil((grantCreatedAt + windowMs - nowMs) / 1000),
            )
          : DEFAULT_DOWNLOAD_URL_TTL_SECONDS;

        const signed = signEdgeDownloadUrl({
          baseUrl,
          objectKey: job.output_object_key!,
          clientIp,
          edgeSecret,
          aliauthKey,
          ttlSeconds: effectiveTtlSeconds,
          aliauthDeltaSeconds: 300,
          nowMs,
        });

        const inAppBrowser = detectInAppBrowser(req.headers["user-agent"]);

        this.deps.sendJson(req, res, 200, {
          url: signed.url,
          expiresAt: signed.expiresAt,
          remainingDownloads,
          downloadCount: job.download_count,
          maxDownloads: job.max_downloads,
          reused: reusedGrant,
          inAppBrowser,
        });
        return true;
      }
    }

    // ---- Internal worker routes (X-Worker-Secret) ----
    if (pathname.startsWith("/api/internal/worker/")) {
      this.assertWorkerSecret(req);

      if (method === "POST" && pathname === "/api/internal/worker/heartbeat") {
        const body = await this.deps.readJsonBody<{
          workerId?: unknown;
          hostname?: unknown;
          platform?: unknown;
          arch?: unknown;
          encoder?: unknown;
          concurrency?: unknown;
          status?: unknown;
          currentJobId?: unknown;
        }>(req, MAX_WORKER_JSON_BYTES);

        const workerId = typeof body.workerId === "string" ? body.workerId.trim() : "";
        if (!workerId || workerId.length > 80) {
          throw this.deps.createHttpError(400, "Missing workerId");
        }
        this.deps.db.upsertWorkerHeartbeat({
          workerId,
          hostname: typeof body.hostname === "string" ? body.hostname.slice(0, 120) : "unknown",
          platform: typeof body.platform === "string" ? body.platform.slice(0, 40) : "unknown",
          arch: typeof body.arch === "string" ? body.arch.slice(0, 40) : "unknown",
          encoder: typeof body.encoder === "string" ? body.encoder.slice(0, 60) : "libx264",
          concurrency:
            typeof body.concurrency === "number" && body.concurrency > 0
              ? Math.floor(body.concurrency)
              : 1,
          status: body.status === "busy" ? "busy" : "idle",
          currentJobId:
            typeof body.currentJobId === "string" && body.currentJobId.trim()
              ? body.currentJobId.trim()
              : null,
        });
        this.deps.sendJson(req, res, 200, { ok: true });
        return true;
      }

      if (method === "POST" && pathname === "/api/internal/worker/claim-audio") {
        const claimed = this.deps.db.claimNextPreviewAudioJob();
        if (!claimed) {
          res.writeHead(204);
          res.end();
          return true;
        }
        this.deps.sendJson(req, res, 200, claimed);
        return true;
      }

      if (method === "POST" && pathname === "/api/internal/worker/complete-audio") {
        const body = await this.deps.readJsonBody<{
          lxnsMusicId?: unknown;
          status?: unknown;
          sizeBytes?: unknown;
          error?: unknown;
        }>(req, 16 * 1024);
        const rawId = Number(body.lxnsMusicId);
        if (!Number.isInteger(rawId) || rawId < 1 || rawId > 99_999) {
          throw this.deps.createHttpError(400, "Invalid lxnsMusicId");
        }
        const status = body.status === "ready" ? "ready" : body.status === "failed" ? "failed" : null;
        if (!status) {
          throw this.deps.createHttpError(400, "Invalid status (expected 'ready' or 'failed')");
        }
        const row = this.deps.db.completePreviewAudioJob(rawId, {
          status,
          sizeBytes: typeof body.sizeBytes === "number" ? body.sizeBytes : null,
          error: typeof body.error === "string" ? body.error : null,
        });
        this.deps.sendJson(req, res, 200, {
          ok: true,
          lxnsMusicId: row.lxns_music_id,
          status: row.status,
        });
        return true;
      }

      if (method === "POST" && pathname === "/api/internal/worker/claim") {
        const body = await this.deps.readJsonBody<{
          workerId?: unknown;
          leaseMs?: unknown;
        }>(req, MAX_WORKER_JSON_BYTES);
        const workerId = typeof body.workerId === "string" ? body.workerId.trim() : "";
        if (!workerId) {
          throw this.deps.createHttpError(400, "Missing workerId");
        }
        const leaseMs =
          typeof body.leaseMs === "number" && Number.isFinite(body.leaseMs)
            ? body.leaseMs
            : this.deps.db.defaultLeaseMs;

        const claimed = this.deps.db.claimNextQueuedJob(workerId, leaseMs);
        if (!claimed) {
          res.writeHead(204);
          res.end();
          return true;
        }

        this.broadcastJob(claimed);
        this.broadcastQueuedJobs();
        const inputUrl = `${this.deps.publicBaseUrl}/api/internal/worker/jobs/${claimed.id}/input`;
        const skinUrl = claimed.skin_zip_path
          ? `${this.deps.publicBaseUrl}/api/internal/worker/jobs/${claimed.id}/skin`
          : null;

        this.deps.sendJson(req, res, 200, {
          job: {
            id: claimed.id,
            userDisplayName: claimed.user_display_name,
            resolution: claimed.resolution,
            fps: claimed.fps,
            totalSteps: claimed.total_steps,
            hasSkinZip: Boolean(claimed.skin_zip_path),
            outputFilename: claimed.output_filename,
          },
          inputUrl,
          skinUrl,
        });
        return true;
      }

      const workerJobMatch = pathname.match(
        /^\/api\/internal\/worker\/jobs\/([^/]+)\/(input|skin|progress|complete|fail)$/,
      );
      if (workerJobMatch) {
        const jobId = workerJobMatch[1];
        const action = workerJobMatch[2];
        if (!JOB_ID_RE.test(jobId)) {
          throw this.deps.createHttpError(400, "Invalid jobId");
        }

        if (isGetOrHead && action === "input") {
          const row = this.deps.db.getJobById(jobId);
          if (!row) {
            throw this.deps.createHttpError(404, "Job not found");
          }
          let content: Buffer;
          try {
            content = await fs.readFile(row.snapshot_path);
          } catch {
            throw this.deps.createHttpError(404, "Job input file not found");
          }
          res.writeHead(200, {
            "Content-Type": "application/json; charset=utf-8",
            "Content-Length": content.length,
            "Cache-Control": "no-store",
          });
          res.end(method === "HEAD" ? undefined : content);
          return true;
        }

        if (isGetOrHead && action === "skin") {
          const row = this.deps.db.getJobById(jobId);
          if (!row || !row.skin_zip_path) {
            throw this.deps.createHttpError(404, "Job skin archive not found");
          }
          let content: Buffer;
          try {
            content = await fs.readFile(row.skin_zip_path);
          } catch {
            throw this.deps.createHttpError(404, "Job skin file not found");
          }
          res.writeHead(200, {
            "Content-Type": "application/zip",
            "Content-Length": content.length,
            "Cache-Control": "no-store",
          });
          res.end(method === "HEAD" ? undefined : content);
          return true;
        }

        if (method === "POST" && action === "progress") {
          const body = await this.deps.readJsonBody<{
            workerId?: unknown;
            status?: unknown;
            phase?: unknown;
            completedSteps?: unknown;
            totalSteps?: unknown;
            currentTask?: unknown;
            logs?: unknown;
            leaseMs?: unknown;
          }>(req, MAX_WORKER_JSON_BYTES);

          const workerId = typeof body.workerId === "string" ? body.workerId.trim() : "";
          if (!workerId) {
            throw this.deps.createHttpError(400, "Missing workerId");
          }

          const { job, cancelRequested } = this.deps.db.updateJobProgress(jobId, workerId, {
            status: body.status === "uploading" ? "uploading" : "running",
            phase: typeof body.phase === "string" ? body.phase : undefined,
            completedSteps:
              typeof body.completedSteps === "number" ? body.completedSteps : undefined,
            totalSteps: typeof body.totalSteps === "number" ? body.totalSteps : undefined,
            currentTask: typeof body.currentTask === "string" ? body.currentTask : undefined,
            logs: Array.isArray(body.logs) ? body.logs.map(String) : undefined,
            leaseMs: typeof body.leaseMs === "number" ? body.leaseMs : undefined,
          });

          this.broadcastJob(job);
          this.deps.sendJson(req, res, 200, { ok: true, cancelRequested });
          return true;
        }

        if (method === "POST" && action === "complete") {
          const body = await this.deps.readJsonBody<{
            workerId?: unknown;
            outputObjectKey?: unknown;
            outputFilename?: unknown;
            outputSizeBytes?: unknown;
            logs?: unknown;
          }>(req, MAX_WORKER_JSON_BYTES);

          const workerId = typeof body.workerId === "string" ? body.workerId.trim() : "";
          const outputObjectKey =
            typeof body.outputObjectKey === "string"
              ? body.outputObjectKey.trim().replace(/^\/+/, "")
              : "";
          if (!workerId || !outputObjectKey.startsWith("exports/b50-video/")) {
            throw this.deps.createHttpError(400, "Missing workerId or invalid outputObjectKey");
          }

          const completed = this.deps.db.completeJob(jobId, workerId, {
            outputObjectKey,
            outputFilename:
              typeof body.outputFilename === "string" ? body.outputFilename : undefined,
            outputSizeBytes:
              typeof body.outputSizeBytes === "number" ? body.outputSizeBytes : 0,
            logs: Array.isArray(body.logs) ? body.logs.map(String) : undefined,
          });

          this.cleanupJobInputFiles(completed).catch(() => {});
          this.broadcastJob(completed);
          this.broadcastQueuedJobs();
          this.deps.sendJson(req, res, 200, {
            ok: true,
            expiresAt: completed.expires_at ? new Date(completed.expires_at).toISOString() : null,
          });
          return true;
        }

        if (method === "POST" && action === "fail") {
          const body = await this.deps.readJsonBody<{
            workerId?: unknown;
            error?: unknown;
            cancelled?: unknown;
            logs?: unknown;
          }>(req, MAX_WORKER_JSON_BYTES);

          const workerId = typeof body.workerId === "string" ? body.workerId.trim() : "";
          if (!workerId) {
            throw this.deps.createHttpError(400, "Missing workerId");
          }

          const failed = this.deps.db.failJob(jobId, workerId, {
            error: typeof body.error === "string" ? body.error : "云端渲染失败",
            cancelled: Boolean(body.cancelled),
            logs: Array.isArray(body.logs) ? body.logs.map(String) : undefined,
          });

          this.cleanupJobInputFiles(failed).catch(() => {});
          this.broadcastJob(failed);
          this.broadcastQueuedJobs();
          this.deps.sendJson(req, res, 200, { ok: true });
          return true;
        }
      }
    }

    return false;
  }
}
