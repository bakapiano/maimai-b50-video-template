import crypto from "node:crypto";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

export type CloudJobStatus =
  | "queued"
  | "running"
  | "uploading"
  | "completed"
  | "failed"
  | "cancelled";

export interface CloudSessionRow {
  token_hash: string;
  user_sub: string;
  username: string | null;
  display_name: string;
  avatar_url: string | null;
  friend_code?: string | null;
  expires_at: number;
  created_at: number;
}

export interface UserDraftMeta {
  hasDraft: boolean;
  draftUpdatedAt: string | null;
  draftVersion: number;
}

export type UserDraftRecord =
  | {
      exists: true;
      version: number;
      updatedAt: string;
      sizeBytes: number;
      b50: Record<string, unknown>;
    }
  | {
      exists: false;
      version: 0;
      updatedAt: null;
      sizeBytes: 0;
      b50: null;
    };

export type UpsertUserDraftResult =
  | { conflict: false; version: number; updatedAt: string }
  | { conflict: true; version: number; updatedAt: string; b50: Record<string, unknown> };

export interface CloudJobRow {
  id: string;
  user_sub: string;
  user_display_name: string;
  status: CloudJobStatus;
  phase: string;
  completed_steps: number;
  total_steps: number;
  song_count: number;
  current_task: string;
  resolution: string;
  fps: number;
  snapshot_path: string;
  skin_zip_path: string | null;
  worker_id: string | null;
  attempt: number;
  lease_expires_at: number | null;
  cancel_requested: number;
  output_object_key: string | null;
  output_filename: string | null;
  output_size_bytes: number | null;
  download_count: number;
  max_downloads: number;
  error: string | null;
  logs_json: string;
  created_at: number;
  started_at: number | null;
  finished_at: number | null;
  expires_at: number | null;
}

export interface CloudWorkerRow {
  worker_id: string;
  hostname: string;
  platform: string;
  arch: string;
  encoder: string;
  concurrency: number;
  status: "idle" | "busy";
  current_job_id: string | null;
  last_seen_at: number;
}

export interface CloudJobView {
  id: string;
  status: CloudJobStatus;
  phase: string;
  completedSteps: number;
  totalSteps: number;
  songCount: number;
  percent: number;
  currentTask: string;
  queuePosition: number | null;
  aheadCount: number;
  estimatedWaitSec: number | null;
  estimatedRenderSec: number | null;
  estimatedTotalSec: number | null;
  resolution: string;
  fps: number;
  outputFilename: string | null;
  outputSizeBytes: number | null;
  downloadCount: number;
  maxDownloads: number;
  remainingDownloads: number;
  error: string | null;
  cancelRequested: boolean;
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
  expiresAt: string | null;
}

export type PreviewAudioJobStatus = "queued" | "running" | "ready" | "failed";

export interface PreviewAudioJobRow {
  lxns_music_id: number;
  status: PreviewAudioJobStatus;
  size_bytes: number | null;
  error: string | null;
  requested_at: string;
  updated_at: string;
  attempts: number;
}

export interface CloudQueueEtaSummary {
  estimatedQueueWaitSec: number;
  secPerSong1080p60: number;
  fixedOverheadSec: number;
}

export interface CloudUserQuota {
  dailyLimit: number;
  dailyUsed: number;
  dailyRemaining: number;
  maxConcurrent: number;
  activeCount: number;
}

export interface CloudDbConfig {
  dbPath?: string;
  dataDir?: string;
  maxConcurrentPerUser?: number;
  dailyRenderLimitPerUser?: number;
  maxGlobalQueue?: number;
  maxDownloadsPerVideo?: number;
  dailyEgressCapBytes?: number;
  monthlyEgressCapBytes?: number;
  workerOnlineWindowMs?: number;
  defaultLeaseMs?: number;
  outputTtlMs?: number;
}

export class CloudDbError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const GB = 1024 * 1024 * 1024;
const CST_OFFSET_MS = 8 * 60 * 60 * 1000;
export const DEFAULT_SEC_PER_SONG_1080P60 = 2.8;
export const DEFAULT_FIXED_OVERHEAD_SEC = 12;

export function getResolutionFpsFactor(resolution: string, fps: number): number {
  const is720 = resolution === "720p";
  const is30 = fps <= 30;
  if (is720 && is30) return 0.3;
  if (is720) return 0.52;
  if (is30) return 0.55;
  return 1.0;
}

export function effectiveSongCount(row: Pick<CloudJobRow, "song_count" | "total_steps">): number {
  if (typeof row.song_count === "number" && Number.isFinite(row.song_count) && row.song_count > 0) {
    return Math.floor(row.song_count);
  }
  return Math.max(1, Math.floor((row.total_steps || 1) - 2));
}

function median(values: number[]): number {
  if (values.length === 0) return DEFAULT_SEC_PER_SONG_1080P60;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid];
  return (sorted[mid - 1] + sorted[mid]) / 2;
}

export function getCstDayStartMs(nowMs: number): number {
  const cstMs = nowMs + CST_OFFSET_MS;
  const dayStartCst = Math.floor(cstMs / 86_400_000) * 86_400_000;
  return dayStartCst - CST_OFFSET_MS;
}

export function getCstMonthStartMs(nowMs: number): number {
  const cstDate = new Date(nowMs + CST_OFFSET_MS);
  const y = cstDate.getUTCFullYear();
  const m = cstDate.getUTCMonth();
  return Date.UTC(y, m, 1, 0, 0, 0, 0) - CST_OFFSET_MS;
}

function isoOrNull(ms: number | null): string | null {
  return ms != null && Number.isFinite(ms) ? new Date(ms).toISOString() : null;
}

function computePercent(row: CloudJobRow): number {
  if (row.status === "completed") return 100;
  if (row.status === "queued") return 0;
  if (row.status === "uploading") return 98;
  if (row.total_steps > 0) {
    const raw = Math.round((row.completed_steps / row.total_steps) * 95);
    return Math.max(0, Math.min(97, raw));
  }
  return 0;
}

export class CloudDb {
  readonly db: DatabaseSync;
  readonly maxConcurrentPerUser: number;
  readonly dailyRenderLimitPerUser: number;
  readonly maxGlobalQueue: number;
  readonly maxDownloadsPerVideo: number;
  readonly dailyEgressCapBytes: number;
  readonly monthlyEgressCapBytes: number;
  readonly workerOnlineWindowMs: number;
  readonly defaultLeaseMs: number;
  readonly outputTtlMs: number;

  constructor(config: CloudDbConfig = {}) {
    const dbPath =
      config.dbPath ?? path.join(config.dataDir || "/data", "cloud-jobs.db");
    this.db = new DatabaseSync(dbPath);
    this.maxConcurrentPerUser = config.maxConcurrentPerUser ?? 1;
    this.dailyRenderLimitPerUser = config.dailyRenderLimitPerUser ?? 3;
    this.maxGlobalQueue = config.maxGlobalQueue ?? 20;
    this.maxDownloadsPerVideo = config.maxDownloadsPerVideo ?? 3;
    this.dailyEgressCapBytes =
      config.dailyEgressCapBytes ??
      (Number(process.env.CLOUD_DAILY_EGRESS_CAP_GB) || 20) * GB;
    this.monthlyEgressCapBytes =
      config.monthlyEgressCapBytes ??
      (Number(process.env.CLOUD_MONTHLY_EGRESS_CAP_GB) || 300) * GB;
    this.workerOnlineWindowMs = config.workerOnlineWindowMs ?? 60_000;
    this.defaultLeaseMs = config.defaultLeaseMs ?? 90_000;
    this.outputTtlMs = config.outputTtlMs ?? 24 * 60 * 60 * 1000;

    this.initSchema();
  }

  private initSchema(): void {
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA busy_timeout = 5000;
      PRAGMA synchronous = NORMAL;
      PRAGMA foreign_keys = ON;

      CREATE TABLE IF NOT EXISTS cloud_sessions (
        token_hash TEXT PRIMARY KEY,
        user_sub TEXT NOT NULL,
        username TEXT,
        display_name TEXT NOT NULL,
        avatar_url TEXT,
        expires_at INTEGER NOT NULL,
        created_at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_cloud_sessions_expires ON cloud_sessions(expires_at);
      CREATE INDEX IF NOT EXISTS idx_cloud_sessions_user ON cloud_sessions(user_sub);

      CREATE TABLE IF NOT EXISTS cloud_jobs (
        id TEXT PRIMARY KEY,
        user_sub TEXT NOT NULL,
        user_display_name TEXT NOT NULL,
        status TEXT NOT NULL,
        phase TEXT NOT NULL,
        completed_steps INTEGER NOT NULL DEFAULT 0,
        total_steps INTEGER NOT NULL DEFAULT 0,
        song_count INTEGER NOT NULL DEFAULT 0,
        current_task TEXT NOT NULL DEFAULT '',
        resolution TEXT NOT NULL DEFAULT '1080p',
        fps INTEGER NOT NULL DEFAULT 60,
        snapshot_path TEXT NOT NULL,
        skin_zip_path TEXT,
        worker_id TEXT,
        attempt INTEGER NOT NULL DEFAULT 0,
        lease_expires_at INTEGER,
        cancel_requested INTEGER NOT NULL DEFAULT 0,
        output_object_key TEXT,
        output_filename TEXT,
        output_size_bytes INTEGER,
        download_count INTEGER NOT NULL DEFAULT 0,
        max_downloads INTEGER NOT NULL DEFAULT 3,
        error TEXT,
        logs_json TEXT NOT NULL DEFAULT '[]',
        created_at INTEGER NOT NULL,
        started_at INTEGER,
        finished_at INTEGER,
        expires_at INTEGER
      );
      CREATE INDEX IF NOT EXISTS idx_cloud_jobs_status_created ON cloud_jobs(status, created_at);
      CREATE INDEX IF NOT EXISTS idx_cloud_jobs_user_created ON cloud_jobs(user_sub, created_at);
      CREATE INDEX IF NOT EXISTS idx_cloud_jobs_lease ON cloud_jobs(status, lease_expires_at);

      CREATE TABLE IF NOT EXISTS cloud_workers (
        worker_id TEXT PRIMARY KEY,
        hostname TEXT NOT NULL,
        platform TEXT NOT NULL,
        arch TEXT NOT NULL,
        encoder TEXT NOT NULL,
        concurrency INTEGER NOT NULL,
        status TEXT NOT NULL,
        current_job_id TEXT,
        last_seen_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS cloud_download_ledger (
        id TEXT PRIMARY KEY,
        job_id TEXT NOT NULL,
        user_sub TEXT NOT NULL,
        client_ip TEXT NOT NULL,
        bytes INTEGER NOT NULL,
        created_at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_cloud_ledger_created ON cloud_download_ledger(created_at);
      CREATE INDEX IF NOT EXISTS idx_cloud_ledger_job ON cloud_download_ledger(job_id);

      CREATE TABLE IF NOT EXISTS preview_audio_jobs (
        lxns_music_id INTEGER PRIMARY KEY,
        status TEXT NOT NULL,
        size_bytes INTEGER,
        error TEXT,
        requested_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        attempts INTEGER NOT NULL DEFAULT 0
      );
      CREATE INDEX IF NOT EXISTS idx_preview_audio_status_req ON preview_audio_jobs(status, requested_at);

      CREATE TABLE IF NOT EXISTS user_auth_state (
        user_id TEXT PRIMARY KEY,
        token_valid_after INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS user_drafts (
        user_id TEXT PRIMARY KEY,
        b50_json TEXT NOT NULL,
        version INTEGER NOT NULL DEFAULT 1,
        size_bytes INTEGER NOT NULL,
        updated_at TEXT NOT NULL
      );
    `);

    // Backward-compatible column migrations for existing production DBs
    const jobCols = this.db.prepare(`PRAGMA table_info(cloud_jobs)`).all() as Array<{ name: string }>;
    if (!jobCols.some((c) => c.name === "song_count")) {
      this.db.exec(`ALTER TABLE cloud_jobs ADD COLUMN song_count INTEGER NOT NULL DEFAULT 0`);
    }
  }

  close(): void {
    this.db.close();
  }

  private runTransaction<T>(fn: () => T): T {
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const result = fn();
      this.db.exec("COMMIT");
      return result;
    } catch (err) {
      try {
        this.db.exec("ROLLBACK");
      } catch {
        // ignore rollback error
      }
      throw err;
    }
  }

  // ---- Sessions ----

  createSession(input: {
    tokenHash: string;
    userSub: string;
    username: string | null;
    displayName: string;
    avatarUrl: string | null;
    expiresAt: number;
    now?: number;
  }): CloudSessionRow {
    const now = input.now ?? Date.now();
    this.db
      .prepare(
        `INSERT OR REPLACE INTO cloud_sessions
          (token_hash, user_sub, username, display_name, avatar_url, expires_at, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        input.tokenHash,
        input.userSub,
        input.username,
        input.displayName,
        input.avatarUrl,
        input.expiresAt,
        now,
      );
    return {
      token_hash: input.tokenHash,
      user_sub: input.userSub,
      username: input.username,
      display_name: input.displayName,
      avatar_url: input.avatarUrl,
      expires_at: input.expiresAt,
      created_at: now,
    };
  }

  getSessionByTokenHash(tokenHash: string, now = Date.now()): CloudSessionRow | null {
    const row = this.db
      .prepare(`SELECT * FROM cloud_sessions WHERE token_hash = ?`)
      .get(tokenHash) as CloudSessionRow | undefined;
    if (!row) return null;
    if (row.expires_at <= now) {
      this.deleteSession(tokenHash);
      return null;
    }
    return row;
  }

  deleteSession(tokenHash: string): void {
    this.db.prepare(`DELETE FROM cloud_sessions WHERE token_hash = ?`).run(tokenHash);
  }

  cleanupExpiredSessions(now = Date.now()): number {
    const res = this.db
      .prepare(`DELETE FROM cloud_sessions WHERE expires_at <= ?`)
      .run(now);
    return Number(res.changes ?? 0);
  }

  // ---- JWT Revocation State ----

  getTokenValidAfter(userId: string): number {
    const row = this.db
      .prepare(`SELECT token_valid_after FROM user_auth_state WHERE user_id = ?`)
      .get(userId) as { token_valid_after: number } | undefined;
    return row ? Number(row.token_valid_after) : 0;
  }

  revokeUserTokensBefore(userId: string, validAfterSec: number): void {
    const safeSec = Math.max(0, Math.floor(validAfterSec));
    this.db
      .prepare(
        `INSERT INTO user_auth_state (user_id, token_valid_after)
         VALUES (?, ?)
         ON CONFLICT(user_id) DO UPDATE SET
           token_valid_after = MAX(user_auth_state.token_valid_after, excluded.token_valid_after)`,
      )
      .run(userId, safeSec);
  }

  // ---- Cloud Draft Sync ----

  getUserDraftMeta(userId: string): UserDraftMeta {
    const row = this.db
      .prepare(`SELECT version, updated_at FROM user_drafts WHERE user_id = ?`)
      .get(userId) as { version: number; updated_at: string } | undefined;
    if (!row) {
      return { hasDraft: false, draftUpdatedAt: null, draftVersion: 0 };
    }
    return {
      hasDraft: true,
      draftUpdatedAt: row.updated_at,
      draftVersion: Number(row.version),
    };
  }

  getUserDraft(userId: string): UserDraftRecord {
    const row = this.db
      .prepare(`SELECT b50_json, version, size_bytes, updated_at FROM user_drafts WHERE user_id = ?`)
      .get(userId) as
      | { b50_json: string; version: number; size_bytes: number; updated_at: string }
      | undefined;
    if (!row) {
      return { exists: false, version: 0, updatedAt: null, sizeBytes: 0, b50: null };
    }
    let parsed: Record<string, unknown> = {};
    try {
      parsed = JSON.parse(row.b50_json) as Record<string, unknown>;
    } catch {
      parsed = {};
    }
    return {
      exists: true,
      version: Number(row.version),
      updatedAt: row.updated_at,
      sizeBytes: Number(row.size_bytes),
      b50: parsed,
    };
  }

  upsertUserDraft(
    userId: string,
    b50: Record<string, unknown>,
    options: { expectedVersion?: number; force?: boolean; now?: number } = {},
  ): UpsertUserDraftResult {
    const nowIso = new Date(options.now ?? Date.now()).toISOString();
    const b50Json = JSON.stringify(b50);
    const sizeBytes = Buffer.byteLength(b50Json, "utf8");

    return this.runTransaction(() => {
      const existing = this.db
        .prepare(`SELECT b50_json, version, updated_at FROM user_drafts WHERE user_id = ?`)
        .get(userId) as { b50_json: string; version: number; updated_at: string } | undefined;

      if (
        options.expectedVersion !== undefined &&
        !options.force &&
        existing &&
        Number(existing.version) > options.expectedVersion
      ) {
        let existingB50: Record<string, unknown> = {};
        try {
          existingB50 = JSON.parse(existing.b50_json) as Record<string, unknown>;
        } catch {
          existingB50 = {};
        }
        return {
          conflict: true,
          version: Number(existing.version),
          updatedAt: existing.updated_at,
          b50: existingB50,
        };
      }

      const nextVersion = existing ? Number(existing.version) + 1 : 1;
      this.db
        .prepare(
          `INSERT INTO user_drafts (user_id, b50_json, version, size_bytes, updated_at)
           VALUES (?, ?, ?, ?, ?)
           ON CONFLICT(user_id) DO UPDATE SET
             b50_json = excluded.b50_json,
             version = excluded.version,
             size_bytes = excluded.size_bytes,
             updated_at = excluded.updated_at`,
        )
        .run(userId, b50Json, nextVersion, sizeBytes, nowIso);

      return { conflict: false, version: nextVersion, updatedAt: nowIso };
    });
  }

  deleteUserDraft(userId: string): boolean {
    const res = this.db.prepare(`DELETE FROM user_drafts WHERE user_id = ?`).run(userId);
    return Number(res.changes ?? 0) > 0;
  }

  // ---- Workers ----

  upsertWorkerHeartbeat(input: {
    workerId: string;
    hostname: string;
    platform: string;
    arch: string;
    encoder: string;
    concurrency: number;
    status: "idle" | "busy";
    currentJobId: string | null;
    now?: number;
  }): void {
    const now = input.now ?? Date.now();
    this.db
      .prepare(
        `INSERT INTO cloud_workers
          (worker_id, hostname, platform, arch, encoder, concurrency, status, current_job_id, last_seen_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(worker_id) DO UPDATE SET
           hostname = excluded.hostname,
           platform = excluded.platform,
           arch = excluded.arch,
           encoder = excluded.encoder,
           concurrency = excluded.concurrency,
           status = excluded.status,
           current_job_id = excluded.current_job_id,
           last_seen_at = excluded.last_seen_at`,
      )
      .run(
        input.workerId,
        input.hostname,
        input.platform,
        input.arch,
        input.encoder,
        input.concurrency,
        input.status,
        input.currentJobId,
        now,
      );
  }

  getOnlineWorkerStats(now = Date.now()): {
    onlineWorkers: number;
    busyWorkers: number;
  } {
    const cutoff = now - this.workerOnlineWindowMs;
    const row = this.db
      .prepare(
        `SELECT
           COUNT(*) AS total,
           COALESCE(SUM(CASE WHEN status = 'busy' THEN 1 ELSE 0 END), 0) AS busy
         FROM cloud_workers
         WHERE last_seen_at >= ?`,
      )
      .get(cutoff) as { total: number; busy: number } | undefined;
    return {
      onlineWorkers: Number(row?.total ?? 0),
      busyWorkers: Number(row?.busy ?? 0),
    };
  }

  getQueuedCount(): number {
    const row = this.db
      .prepare(`SELECT COUNT(*) AS cnt FROM cloud_jobs WHERE status = 'queued'`)
      .get() as { cnt: number } | undefined;
    return Number(row?.cnt ?? 0);
  }

  // ---- Quotas & Egress ----

  getUserQuota(userSub: string, now = Date.now()): CloudUserQuota {
    const dayStart = getCstDayStartMs(now);
    const activeRow = this.db
      .prepare(
        `SELECT COUNT(*) AS cnt FROM cloud_jobs
         WHERE user_sub = ? AND status IN ('queued', 'running', 'uploading')`,
      )
      .get(userSub) as { cnt: number } | undefined;
    const dailyRow = this.db
      .prepare(
        `SELECT COUNT(*) AS cnt FROM cloud_jobs
         WHERE user_sub = ? AND created_at >= ? AND status NOT IN ('failed', 'cancelled')`,
      )
      .get(userSub, dayStart) as { cnt: number } | undefined;

    const activeCount = Number(activeRow?.cnt ?? 0);
    const dailyUsed = Number(dailyRow?.cnt ?? 0);
    return {
      dailyLimit: this.dailyRenderLimitPerUser,
      dailyUsed,
      dailyRemaining: Math.max(0, this.dailyRenderLimitPerUser - dailyUsed),
      maxConcurrent: this.maxConcurrentPerUser,
      activeCount,
    };
  }

  getEgressUsage(now = Date.now()): {
    dailyBytes: number;
    monthlyBytes: number;
    dailyCapBytes: number;
    monthlyCapBytes: number;
    egressAvailable: boolean;
  } {
    const dayStart = getCstDayStartMs(now);
    const monthStart = getCstMonthStartMs(now);
    const dayRow = this.db
      .prepare(`SELECT COALESCE(SUM(bytes), 0) AS total FROM cloud_download_ledger WHERE created_at >= ?`)
      .get(dayStart) as { total: number } | undefined;
    const monthRow = this.db
      .prepare(`SELECT COALESCE(SUM(bytes), 0) AS total FROM cloud_download_ledger WHERE created_at >= ?`)
      .get(monthStart) as { total: number } | undefined;

    const dailyBytes = Number(dayRow?.total ?? 0);
    const monthlyBytes = Number(monthRow?.total ?? 0);
    const egressAvailable =
      dailyBytes < this.dailyEgressCapBytes && monthlyBytes < this.monthlyEgressCapBytes;
    return {
      dailyBytes,
      monthlyBytes,
      dailyCapBytes: this.dailyEgressCapBytes,
      monthlyCapBytes: this.monthlyEgressCapBytes,
      egressAvailable,
    };
  }

  // ---- Jobs ----

  enqueueJob(input: {
    id: string;
    userSub: string;
    userDisplayName: string;
    resolution: string;
    fps: number;
    totalSteps: number;
    songCount?: number;
    snapshotPath: string;
    skinZipPath: string | null;
    outputFilename: string;
    now?: number;
    requireOnlineWorker?: boolean;
  }): CloudJobRow {
    const now = input.now ?? Date.now();
    const requireWorker = input.requireOnlineWorker !== false;
    const songCount =
      typeof input.songCount === "number" && Number.isFinite(input.songCount) && input.songCount > 0
        ? Math.floor(input.songCount)
        : Math.max(1, Math.floor(input.totalSteps - 2));

    return this.runTransaction(() => {
      if (requireWorker) {
        const { onlineWorkers } = this.getOnlineWorkerStats(now);
        if (onlineWorkers < 1) {
          throw new CloudDbError(
            503,
            "NO_ONLINE_WORKER",
            "云端渲染节点暂时离线，请稍后重试或使用本地渲染 / GitHub 渲染",
          );
        }
      }

      const quota = this.getUserQuota(input.userSub, now);
      if (quota.activeCount >= this.maxConcurrentPerUser) {
        throw new CloudDbError(
          409,
          "CONCURRENT_LIMIT",
          "你当前已有进行中或排队中的云端渲染任务，请等待完成或先取消后再提交",
        );
      }
      if (quota.dailyUsed >= this.dailyRenderLimitPerUser) {
        throw new CloudDbError(
          429,
          "DAILY_LIMIT",
          `今日云端渲染次数已达上限（${this.dailyRenderLimitPerUser} 次），请明天再试`,
        );
      }

      const queuedCount = this.getQueuedCount();
      if (queuedCount >= this.maxGlobalQueue) {
        throw new CloudDbError(
          429,
          "QUEUE_FULL",
          `当前云端渲染排队已满（${this.maxGlobalQueue} 个），请稍后再试`,
        );
      }

      this.db
        .prepare(
          `INSERT INTO cloud_jobs
            (id, user_sub, user_display_name, status, phase, completed_steps, total_steps,
             song_count, current_task, resolution, fps, snapshot_path, skin_zip_path, worker_id, attempt,
             lease_expires_at, cancel_requested, output_object_key, output_filename,
             output_size_bytes, download_count, max_downloads, error, logs_json,
             created_at, started_at, finished_at, expires_at)
           VALUES (?, ?, ?, 'queued', 'queued', 0, ?, ?, '排队等待云端节点接单', ?, ?, ?, ?, NULL, 0,
                   NULL, 0, NULL, ?, NULL, 0, ?, NULL, '[]', ?, NULL, NULL, NULL)`,
        )
        .run(
          input.id,
          input.userSub,
          input.userDisplayName,
          input.totalSteps,
          songCount,
          input.resolution,
          input.fps,
          input.snapshotPath,
          input.skinZipPath,
          input.outputFilename,
          this.maxDownloadsPerVideo,
          now,
        );

      return this.getJobById(input.id)!;
    });
  }

  claimNextQueuedJob(
    workerId: string,
    leaseMs = this.defaultLeaseMs,
    now = Date.now(),
  ): CloudJobRow | null {
    return this.runTransaction(() => {
      const next = this.db
        .prepare(
          `SELECT * FROM cloud_jobs
           WHERE status = 'queued'
           ORDER BY created_at ASC, id ASC
           LIMIT 1`,
        )
        .get() as CloudJobRow | undefined;
      if (!next) return null;

      const leaseExpiresAt = now + Math.max(15_000, leaseMs);
      const startedAt = next.started_at ?? now;

      this.db
        .prepare(
          `UPDATE cloud_jobs
           SET status = 'running',
               phase = 'intro',
               current_task = '云端节点已接单，准备渲染',
               worker_id = ?,
               attempt = attempt + 1,
               lease_expires_at = ?,
               started_at = ?
           WHERE id = ? AND status = 'queued'`,
        )
        .run(workerId, leaseExpiresAt, startedAt, next.id);

      this.db
        .prepare(
          `UPDATE cloud_workers
           SET status = 'busy', current_job_id = ?, last_seen_at = ?
           WHERE worker_id = ?`,
        )
        .run(next.id, now, workerId);

      return this.getJobById(next.id);
    });
  }

  updateJobProgress(
    jobId: string,
    workerId: string,
    update: {
      status?: "running" | "uploading";
      phase?: string;
      completedSteps?: number;
      totalSteps?: number;
      currentTask?: string;
      logs?: string[];
      leaseMs?: number;
    },
    now = Date.now(),
  ): { job: CloudJobRow; cancelRequested: boolean } {
    return this.runTransaction(() => {
      const row = this.getJobById(jobId);
      if (!row) {
        throw new CloudDbError(404, "JOB_NOT_FOUND", "Job not found");
      }
      if (row.worker_id && row.worker_id !== workerId) {
        throw new CloudDbError(409, "WORKER_MISMATCH", "Job is leased by another worker");
      }
      if (row.status !== "running" && row.status !== "uploading") {
        return { job: row, cancelRequested: row.cancel_requested === 1 || row.status === "cancelled" };
      }

      const nextStatus =
        update.status === "uploading" || update.phase === "uploading" ? "uploading" : "running";
      const nextPhase = update.phase || row.phase;
      const nextCompleted =
        typeof update.completedSteps === "number" && Number.isFinite(update.completedSteps)
          ? Math.max(0, Math.floor(update.completedSteps))
          : row.completed_steps;
      const nextTotal =
        typeof update.totalSteps === "number" && Number.isFinite(update.totalSteps) && update.totalSteps > 0
          ? Math.floor(update.totalSteps)
          : row.total_steps;
      const nextTask = typeof update.currentTask === "string" ? update.currentTask.slice(0, 200) : row.current_task;
      const leaseMs = Math.max(30_000, update.leaseMs ?? 60_000);
      const leaseExpiresAt = now + leaseMs;

      let logsJson = row.logs_json;
      if (Array.isArray(update.logs) && update.logs.length > 0) {
        let existing: string[] = [];
        try {
          existing = JSON.parse(row.logs_json);
          if (!Array.isArray(existing)) existing = [];
        } catch {
          existing = [];
        }
        const merged = existing
          .concat(update.logs.map((l) => String(l).slice(0, 300)))
          .slice(-100);
        logsJson = JSON.stringify(merged);
      }

      this.db
        .prepare(
          `UPDATE cloud_jobs
           SET status = ?, phase = ?, completed_steps = ?, total_steps = ?,
               current_task = ?, lease_expires_at = ?, logs_json = ?
           WHERE id = ?`,
        )
        .run(
          nextStatus,
          nextPhase,
          nextCompleted,
          nextTotal,
          nextTask,
          leaseExpiresAt,
          logsJson,
          jobId,
        );

      this.db
        .prepare(
          `UPDATE cloud_workers
           SET status = 'busy', current_job_id = ?, last_seen_at = ?
           WHERE worker_id = ?`,
        )
        .run(jobId, now, workerId);

      const updated = this.getJobById(jobId)!;
      return { job: updated, cancelRequested: updated.cancel_requested === 1 };
    });
  }

  completeJob(
    jobId: string,
    workerId: string,
    data: {
      outputObjectKey: string;
      outputFilename?: string;
      outputSizeBytes: number;
      logs?: string[];
    },
    now = Date.now(),
  ): CloudJobRow {
    return this.runTransaction(() => {
      const row = this.getJobById(jobId);
      if (!row) {
        throw new CloudDbError(404, "JOB_NOT_FOUND", "Job not found");
      }
      if (row.worker_id && row.worker_id !== workerId) {
        throw new CloudDbError(409, "WORKER_MISMATCH", "Job is leased by another worker");
      }

      let logsJson = row.logs_json;
      if (Array.isArray(data.logs) && data.logs.length > 0) {
        let existing: string[] = [];
        try {
          existing = JSON.parse(row.logs_json);
          if (!Array.isArray(existing)) existing = [];
        } catch {
          existing = [];
        }
        logsJson = JSON.stringify(
          existing.concat(data.logs.map((l) => String(l).slice(0, 300))).slice(-100),
        );
      }

      const expiresAt = now + this.outputTtlMs;
      const filename = (data.outputFilename || row.output_filename || `b50-${jobId}.mp4`).slice(0, 120);
      const completedSteps = row.total_steps > 0 ? row.total_steps : row.completed_steps;

      this.db
        .prepare(
          `UPDATE cloud_jobs
           SET status = 'completed',
               phase = 'completed',
               completed_steps = ?,
               current_task = '云端渲染完成',
               output_object_key = ?,
               output_filename = ?,
               output_size_bytes = ?,
               lease_expires_at = NULL,
               error = NULL,
               logs_json = ?,
               finished_at = ?,
               expires_at = ?
           WHERE id = ?`,
        )
        .run(
          completedSteps,
          data.outputObjectKey,
          filename,
          Math.max(0, Math.floor(data.outputSizeBytes)),
          logsJson,
          now,
          expiresAt,
          jobId,
        );

      this.db
        .prepare(
          `UPDATE cloud_workers
           SET status = 'idle', current_job_id = NULL, last_seen_at = ?
           WHERE worker_id = ?`,
        )
        .run(now, workerId);

      return this.getJobById(jobId)!;
    });
  }

  failJob(
    jobId: string,
    workerId: string,
    data: {
      error: string;
      cancelled?: boolean;
      logs?: string[];
    },
    now = Date.now(),
  ): CloudJobRow {
    return this.runTransaction(() => {
      const row = this.getJobById(jobId);
      if (!row) {
        throw new CloudDbError(404, "JOB_NOT_FOUND", "Job not found");
      }
      if (row.worker_id && row.worker_id !== workerId) {
        throw new CloudDbError(409, "WORKER_MISMATCH", "Job is leased by another worker");
      }

      const isCancelled = Boolean(data.cancelled || row.cancel_requested === 1);
      const nextStatus: CloudJobStatus = isCancelled ? "cancelled" : "failed";

      let logsJson = row.logs_json;
      if (Array.isArray(data.logs) && data.logs.length > 0) {
        let existing: string[] = [];
        try {
          existing = JSON.parse(row.logs_json);
          if (!Array.isArray(existing)) existing = [];
        } catch {
          existing = [];
        }
        logsJson = JSON.stringify(
          existing.concat(data.logs.map((l) => String(l).slice(0, 300))).slice(-100),
        );
      }

      this.db
        .prepare(
          `UPDATE cloud_jobs
           SET status = ?,
               phase = ?,
               current_task = ?,
               error = ?,
               lease_expires_at = NULL,
               logs_json = ?,
               finished_at = ?
           WHERE id = ?`,
        )
        .run(
          nextStatus,
          nextStatus,
          isCancelled ? "已取消" : "渲染失败",
          String(data.error || (isCancelled ? "用户取消渲染" : "渲染异常")).slice(0, 500),
          logsJson,
          now,
          jobId,
        );

      this.db
        .prepare(
          `UPDATE cloud_workers
           SET status = 'idle', current_job_id = NULL, last_seen_at = ?
           WHERE worker_id = ?`,
        )
        .run(now, workerId);

      return this.getJobById(jobId)!;
    });
  }

  cancelUserJob(jobId: string, userSub: string, now = Date.now()): CloudJobRow {
    return this.runTransaction(() => {
      const row = this.getJobById(jobId);
      if (!row || row.user_sub !== userSub) {
        throw new CloudDbError(404, "JOB_NOT_FOUND", "任务不存在");
      }
      if (row.status === "completed" || row.status === "failed" || row.status === "cancelled") {
        return row;
      }
      if (row.status === "queued") {
        this.db
          .prepare(
            `UPDATE cloud_jobs
             SET status = 'cancelled',
                 phase = 'cancelled',
                 cancel_requested = 1,
                 current_task = '已取消',
                 error = '用户取消渲染',
                 finished_at = ?
             WHERE id = ?`,
          )
          .run(now, jobId);
      } else {
        this.db
          .prepare(
            `UPDATE cloud_jobs
             SET cancel_requested = 1,
                 current_task = '正在取消渲染...'
             WHERE id = ?`,
          )
          .run(jobId);
      }
      return this.getJobById(jobId)!;
    });
  }

  reapExpiredLeases(now = Date.now()): CloudJobRow[] {
    return this.runTransaction(() => {
      const expired = this.db
        .prepare(
          `SELECT * FROM cloud_jobs
           WHERE status IN ('running', 'uploading')
             AND lease_expires_at IS NOT NULL
             AND lease_expires_at < ?`,
        )
        .all(now) as unknown as CloudJobRow[];

      const updated: CloudJobRow[] = [];
      for (const row of expired) {
        if (row.cancel_requested === 1) {
          this.db
            .prepare(
              `UPDATE cloud_jobs
               SET status = 'cancelled',
                   phase = 'cancelled',
                   current_task = '已取消',
                   error = '用户取消渲染',
                   lease_expires_at = NULL,
                   finished_at = ?
               WHERE id = ?`,
            )
            .run(now, row.id);
        } else if (row.attempt < 2) {
          this.db
            .prepare(
              `UPDATE cloud_jobs
               SET status = 'queued',
                   phase = 'queued',
                   worker_id = NULL,
                   lease_expires_at = NULL,
                   completed_steps = 0,
                   current_task = '节点超时，已自动重新排队'
               WHERE id = ?`,
            )
            .run(row.id);
        } else {
          this.db
            .prepare(
              `UPDATE cloud_jobs
               SET status = 'failed',
                   phase = 'failed',
                   current_task = '渲染失败',
                   error = '渲染节点多次心跳超时，任务已自动中止（不消耗今日次数）',
                   lease_expires_at = NULL,
                   finished_at = ?
               WHERE id = ?`,
            )
            .run(now, row.id);
        }

        if (row.worker_id) {
          this.db
            .prepare(
              `UPDATE cloud_workers
               SET status = 'idle', current_job_id = NULL
               WHERE worker_id = ? AND current_job_id = ?`,
            )
            .run(row.worker_id, row.id);
        }

        const fresh = this.getJobById(row.id);
        if (fresh) updated.push(fresh);
      }
      return updated;
    });
  }

  getQueuePosition(jobId: string): number | null {
    const row = this.getJobById(jobId);
    if (!row || row.status !== "queued") return null;
    const ahead = this.db
      .prepare(
        `SELECT COUNT(*) AS cnt FROM cloud_jobs
         WHERE status = 'queued'
           AND (created_at < ? OR (created_at = ? AND id < ?))`,
      )
      .get(row.created_at, row.created_at, row.id) as { cnt: number } | undefined;
    return Number(ahead?.cnt ?? 0) + 1;
  }

  getJobById(jobId: string): CloudJobRow | null {
    const row = this.db
      .prepare(`SELECT * FROM cloud_jobs WHERE id = ?`)
      .get(jobId) as CloudJobRow | undefined;
    return row ?? null;
  }

  listUserJobs(userSub: string, now = Date.now(), limit = 10): CloudJobRow[] {
    const cutoff = now - 48 * 60 * 60 * 1000;
    return this.db
      .prepare(
        `SELECT * FROM cloud_jobs
         WHERE user_sub = ? AND created_at >= ?
         ORDER BY created_at DESC
         LIMIT ?`,
      )
      .all(userSub, cutoff, limit) as unknown as CloudJobRow[];
  }

  consumeDownloadGrant(
    jobId: string,
    userSub: string,
    clientIp: string,
    now = Date.now(),
    idempotencyWindowMs = 30 * 60 * 1000,
  ): {
    job: CloudJobRow;
    remainingDownloads: number;
    reusedGrant: boolean;
    grantCreatedAt: number;
  } {
    return this.runTransaction(() => {
      const row = this.getJobById(jobId);
      if (!row || row.user_sub !== userSub) {
        throw new CloudDbError(404, "JOB_NOT_FOUND", "视频任务不存在");
      }
      if (row.status !== "completed" || !row.output_object_key) {
        throw new CloudDbError(409, "JOB_NOT_READY", "视频尚未渲染完成");
      }
      if (row.expires_at != null && row.expires_at <= now) {
        throw new CloudDbError(410, "VIDEO_EXPIRED", "视频已超过 24 小时保存期，请重新渲染");
      }

      // Same-IP idempotency window: if this user + IP already consumed a grant
      // for this job recently and >30s remains in that window, reuse the grant
      // without burning another download count or duplicating egress ledger bytes.
      if (idempotencyWindowMs > 30_000) {
        const recent = this.db
          .prepare(
            `SELECT created_at FROM cloud_download_ledger
             WHERE job_id = ? AND user_sub = ? AND client_ip = ? AND created_at > ?
             ORDER BY created_at DESC
             LIMIT 1`,
          )
          .get(jobId, userSub, clientIp, now - (idempotencyWindowMs - 30_000)) as
          | { created_at: number }
          | undefined;
        if (recent && Number.isFinite(recent.created_at)) {
          return {
            job: row,
            remainingDownloads: Math.max(0, row.max_downloads - row.download_count),
            reusedGrant: true,
            grantCreatedAt: Number(recent.created_at),
          };
        }
      }

      if (row.download_count >= row.max_downloads) {
        throw new CloudDbError(
          429,
          "DOWNLOAD_LIMIT",
          `该视频已达最大下载次数上限（${row.max_downloads} 次）`,
        );
      }

      const fileBytes = Math.max(1, row.output_size_bytes ?? 0);
      const egress = this.getEgressUsage(now);
      if (egress.dailyBytes + fileBytes > egress.dailyCapBytes) {
        throw new CloudDbError(
          429,
          "DAILY_EGRESS_CAP",
          "今日云端下载总流量已达安全上限，请明天再试或使用本地 / GitHub 渲染",
        );
      }
      if (egress.monthlyBytes + fileBytes > egress.monthlyCapBytes) {
        throw new CloudDbError(
          429,
          "MONTHLY_EGRESS_CAP",
          "本月云端下载总流量已达安全上限，请使用本地 / GitHub 渲染",
        );
      }

      this.db
        .prepare(
          `UPDATE cloud_jobs
           SET download_count = download_count + 1
           WHERE id = ?`,
        )
        .run(jobId);

      this.db
        .prepare(
          `INSERT INTO cloud_download_ledger (id, job_id, user_sub, client_ip, bytes, created_at)
           VALUES (?, ?, ?, ?, ?, ?)`,
        )
        .run(
          crypto.randomBytes(12).toString("hex"),
          jobId,
          userSub,
          clientIp,
          fileBytes,
          now,
        );

      const updated = this.getJobById(jobId)!;
      return {
        job: updated,
        remainingDownloads: Math.max(0, updated.max_downloads - updated.download_count),
        reusedGrant: false,
        grantCreatedAt: now,
      };
    });
  }

  // ---- Preview Audio Lazy Transcode Queue ----

  getPreviewAudioJob(lxnsMusicId: number): PreviewAudioJobRow | null {
    const row = this.db
      .prepare(`SELECT * FROM preview_audio_jobs WHERE lxns_music_id = ?`)
      .get(lxnsMusicId) as PreviewAudioJobRow | undefined;
    return row ?? null;
  }

  requestPreviewAudioWarm(
    lxnsMusicId: number,
    now = Date.now(),
    failedCooldownMs = 10 * 60 * 1000,
  ): { status: PreviewAudioJobStatus; enqueued: boolean } {
    const nowIso = new Date(now).toISOString();
    return this.runTransaction(() => {
      const existing = this.getPreviewAudioJob(lxnsMusicId);
      if (existing) {
        if (
          existing.status === "ready" ||
          existing.status === "queued" ||
          existing.status === "running"
        ) {
          return { status: existing.status, enqueued: false };
        }
        // status === "failed": enforce 10-min retry cooldown
        const updatedMs = Date.parse(existing.updated_at);
        if (Number.isFinite(updatedMs) && now - updatedMs < failedCooldownMs) {
          return { status: "failed", enqueued: false };
        }
        this.db
          .prepare(
            `UPDATE preview_audio_jobs
             SET status = 'queued', error = NULL, requested_at = ?, updated_at = ?
             WHERE lxns_music_id = ?`,
          )
          .run(nowIso, nowIso, lxnsMusicId);
        return { status: "queued", enqueued: true };
      }

      this.db
        .prepare(
          `INSERT INTO preview_audio_jobs
            (lxns_music_id, status, size_bytes, error, requested_at, updated_at, attempts)
           VALUES (?, 'queued', NULL, NULL, ?, ?, 0)`,
        )
        .run(lxnsMusicId, nowIso, nowIso);
      return { status: "queued", enqueued: true };
    });
  }

  claimNextPreviewAudioJob(
    now = Date.now(),
    staleRunningMs = 5 * 60 * 1000,
  ): { lxnsMusicId: number; attempts: number } | null {
    const nowIso = new Date(now).toISOString();
    const staleCutoffIso = new Date(now - staleRunningMs).toISOString();
    return this.runTransaction(() => {
      // Recover stale running audio jobs (worker crashed mid-transcode)
      this.db
        .prepare(
          `UPDATE preview_audio_jobs
           SET status = CASE WHEN attempts >= 3 THEN 'failed' ELSE 'queued' END,
               error = CASE WHEN attempts >= 3 THEN 'audio transcode timed out' ELSE error END,
               updated_at = ?
           WHERE status = 'running' AND updated_at < ?`,
        )
        .run(nowIso, staleCutoffIso);

      const next = this.db
        .prepare(
          `SELECT * FROM preview_audio_jobs
           WHERE status = 'queued'
           ORDER BY requested_at ASC, lxns_music_id ASC
           LIMIT 1`,
        )
        .get() as PreviewAudioJobRow | undefined;
      if (!next) return null;

      const nextAttempts = (next.attempts ?? 0) + 1;
      this.db
        .prepare(
          `UPDATE preview_audio_jobs
           SET status = 'running', attempts = ?, updated_at = ?
           WHERE lxns_music_id = ? AND status = 'queued'`,
        )
        .run(nextAttempts, nowIso, next.lxns_music_id);

      return { lxnsMusicId: next.lxns_music_id, attempts: nextAttempts };
    });
  }

  completePreviewAudioJob(
    lxnsMusicId: number,
    data: {
      status: "ready" | "failed";
      sizeBytes?: number | null;
      error?: string | null;
    },
    now = Date.now(),
  ): PreviewAudioJobRow {
    const nowIso = new Date(now).toISOString();
    const sizeBytes =
      typeof data.sizeBytes === "number" && Number.isFinite(data.sizeBytes) && data.sizeBytes >= 0
        ? Math.floor(data.sizeBytes)
        : null;
    const errorText =
      data.status === "failed"
        ? String(data.error || "preview audio transcode failed").slice(0, 400)
        : null;

    return this.runTransaction(() => {
      this.db
        .prepare(
          `INSERT INTO preview_audio_jobs
            (lxns_music_id, status, size_bytes, error, requested_at, updated_at, attempts)
           VALUES (?, ?, ?, ?, ?, ?, 1)
           ON CONFLICT(lxns_music_id) DO UPDATE SET
             status = excluded.status,
             size_bytes = COALESCE(excluded.size_bytes, preview_audio_jobs.size_bytes),
             error = excluded.error,
             updated_at = excluded.updated_at`,
        )
        .run(lxnsMusicId, data.status, sizeBytes, errorText, nowIso, nowIso);
      return this.getPreviewAudioJob(lxnsMusicId)!;
    });
  }

  // ---- Queue ETA & Rolling Speed Estimator ----

  getRollingSpeedMetrics(): { secPerSong1080p60: number; fixedOverheadSec: number } {
    const fixedOverheadSec = DEFAULT_FIXED_OVERHEAD_SEC;
    const rows = this.db
      .prepare(
        `SELECT song_count, total_steps, resolution, fps, started_at, finished_at
         FROM cloud_jobs
         WHERE status = 'completed'
           AND song_count > 0
           AND started_at IS NOT NULL
           AND finished_at IS NOT NULL
           AND finished_at > started_at
         ORDER BY finished_at DESC
         LIMIT 20`,
      )
      .all() as unknown as Array<{
      song_count: number;
      total_steps: number;
      resolution: string;
      fps: number;
      started_at: number;
      finished_at: number;
    }>;

    const samples: number[] = [];
    for (const r of rows) {
      const durationSec = (r.finished_at - r.started_at) / 1000;
      if (!Number.isFinite(durationSec) || durationSec <= 0) continue;
      const songs = effectiveSongCount(r);
      const factor = getResolutionFpsFactor(r.resolution, r.fps);
      const netRenderSec =
        durationSec > fixedOverheadSec + 1
          ? durationSec - fixedOverheadSec
          : Math.max(1, durationSec * 0.75);
      const normalized = netRenderSec / (songs * factor);
      if (Number.isFinite(normalized) && normalized > 0) {
        samples.push(Math.max(1.0, Math.min(12.0, normalized)));
      }
    }

    const secPerSong1080p60 =
      samples.length > 0
        ? Math.round(median(samples) * 100) / 100
        : DEFAULT_SEC_PER_SONG_1080P60;
    return { secPerSong1080p60, fixedOverheadSec };
  }

  estimateFullJobRenderSec(
    row: Pick<CloudJobRow, "song_count" | "total_steps" | "resolution" | "fps">,
    speed = this.getRollingSpeedMetrics(),
  ): number {
    const songs = effectiveSongCount(row);
    const factor = getResolutionFpsFactor(row.resolution, row.fps);
    return Math.max(
      5,
      Math.round(speed.fixedOverheadSec + songs * speed.secPerSong1080p60 * factor),
    );
  }

  estimateRemainingRenderSec(
    row: CloudJobRow,
    speed = this.getRollingSpeedMetrics(),
    now = Date.now(),
  ): number {
    if (row.status === "uploading") return 5;
    const fullEstimate = this.estimateFullJobRenderSec(row, speed);
    if (row.status === "queued") return fullEstimate;
    if (row.status !== "running") return 0;

    const elapsedSec =
      row.started_at != null ? Math.max(0, (now - row.started_at) / 1000) : 0;
    const totalSteps = Math.max(1, row.total_steps);
    const completed = Math.min(totalSteps, Math.max(0, row.completed_steps));
    const remainingSteps = Math.max(0, totalSteps - completed);

    if (remainingSteps === 0) return 5;

    const priorRemaining = Math.max(
      3,
      Math.round(fullEstimate * (remainingSteps / totalSteps)),
    );

    if (completed >= 2 && elapsedSec >= 3) {
      const liveSecPerStep = elapsedSec / completed;
      const liveRemaining = Math.round(liveSecPerStep * remainingSteps);
      const liveWeight = Math.min(0.8, completed / Math.max(4, totalSteps * 0.5));
      return Math.max(
        3,
        Math.round(liveWeight * liveRemaining + (1 - liveWeight) * priorRemaining),
      );
    }

    return Math.max(5, Math.round(fullEstimate - Math.min(elapsedSec, fullEstimate * 0.6)));
  }

  listQueuedJobs(): CloudJobRow[] {
    return this.db
      .prepare(
        `SELECT * FROM cloud_jobs
         WHERE status = 'queued'
         ORDER BY created_at ASC, id ASC`,
      )
      .all() as unknown as CloudJobRow[];
  }

  listRunningJobs(): CloudJobRow[] {
    return this.db
      .prepare(
        `SELECT * FROM cloud_jobs
         WHERE status IN ('running', 'uploading')
         ORDER BY started_at ASC, created_at ASC`,
      )
      .all() as unknown as CloudJobRow[];
  }

  getQueueEtaSummary(now = Date.now()): CloudQueueEtaSummary {
    const speed = this.getRollingSpeedMetrics();
    const runningJobs = this.listRunningJobs();
    const queuedJobs = this.listQueuedJobs();
    if (runningJobs.length === 0 && queuedJobs.length === 0) {
      return {
        estimatedQueueWaitSec: 0,
        secPerSong1080p60: speed.secPerSong1080p60,
        fixedOverheadSec: speed.fixedOverheadSec,
      };
    }

    const { onlineWorkers } = this.getOnlineWorkerStats(now);
    const workersDiv = Math.max(1, onlineWorkers);
    let totalSec = 0;
    for (const r of runningJobs) {
      totalSec += this.estimateRemainingRenderSec(r, speed, now);
    }
    for (const q of queuedJobs) {
      totalSec += this.estimateFullJobRenderSec(q, speed);
    }
    return {
      estimatedQueueWaitSec: Math.max(0, Math.round(totalSec / workersDiv)),
      secPerSong1080p60: speed.secPerSong1080p60,
      fixedOverheadSec: speed.fixedOverheadSec,
    };
  }

  estimateJobEta(
    row: CloudJobRow,
    now = Date.now(),
  ): {
    queuePosition: number | null;
    aheadCount: number;
    estimatedWaitSec: number | null;
    estimatedRenderSec: number | null;
    estimatedTotalSec: number | null;
  } {
    if (row.status === "completed" || row.status === "failed" || row.status === "cancelled") {
      return {
        queuePosition: null,
        aheadCount: 0,
        estimatedWaitSec: null,
        estimatedRenderSec: null,
        estimatedTotalSec: null,
      };
    }

    const speed = this.getRollingSpeedMetrics();
    if (row.status === "running" || row.status === "uploading") {
      const renderRem = this.estimateRemainingRenderSec(row, speed, now);
      return {
        queuePosition: null,
        aheadCount: 0,
        estimatedWaitSec: 0,
        estimatedRenderSec: renderRem,
        estimatedTotalSec: renderRem,
      };
    }

    // status === "queued"
    const runningJobs = this.listRunningJobs();
    const queuedAhead = this.db
      .prepare(
        `SELECT * FROM cloud_jobs
         WHERE status = 'queued'
           AND (created_at < ? OR (created_at = ? AND id < ?))
         ORDER BY created_at ASC, id ASC`,
      )
      .all(row.created_at, row.created_at, row.id) as unknown as CloudJobRow[];

    const queuePosition = queuedAhead.length + 1;
    const aheadCount = runningJobs.length + queuedAhead.length;
    const { onlineWorkers } = this.getOnlineWorkerStats(now);
    const workersDiv = Math.max(1, onlineWorkers);

    let waitSum = 0;
    for (const r of runningJobs) {
      waitSum += this.estimateRemainingRenderSec(r, speed, now);
    }
    for (const q of queuedAhead) {
      waitSum += this.estimateFullJobRenderSec(q, speed);
    }

    const estimatedWaitSec = Math.max(0, Math.round(waitSum / workersDiv));
    const estimatedRenderSec = this.estimateFullJobRenderSec(row, speed);
    return {
      queuePosition,
      aheadCount,
      estimatedWaitSec,
      estimatedRenderSec,
      estimatedTotalSec: estimatedWaitSec + estimatedRenderSec,
    };
  }

  toJobView(row: CloudJobRow, now = Date.now()): CloudJobView {
    const eta = this.estimateJobEta(row, now);
    return {
      id: row.id,
      status: row.status,
      phase: row.phase,
      completedSteps: row.completed_steps,
      totalSteps: row.total_steps,
      songCount: effectiveSongCount(row),
      percent: computePercent(row),
      currentTask: row.current_task,
      queuePosition: eta.queuePosition,
      aheadCount: eta.aheadCount,
      estimatedWaitSec: eta.estimatedWaitSec,
      estimatedRenderSec: eta.estimatedRenderSec,
      estimatedTotalSec: eta.estimatedTotalSec,
      resolution: row.resolution,
      fps: row.fps,
      outputFilename: row.output_filename,
      outputSizeBytes: row.output_size_bytes,
      downloadCount: row.download_count,
      maxDownloads: row.max_downloads,
      remainingDownloads: Math.max(0, row.max_downloads - row.download_count),
      error: row.error,
      cancelRequested: row.cancel_requested === 1,
      createdAt: new Date(row.created_at).toISOString(),
      startedAt: isoOrNull(row.started_at),
      finishedAt: isoOrNull(row.finished_at),
      expiresAt: isoOrNull(row.expires_at),
    };
  }
}
