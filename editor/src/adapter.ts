import type { B50Data } from "@shared-types";
import { getPrimaryJacketUrl } from "./asset-urls";

declare global {
  interface Window {
    __B50_DESKTOP_API__?: {
      baseUrl: string;
      version?: string;
    };
  }
}

export type StudioHostKind = "desktop" | "web-official" | "web-gh-pages";

export const DEFAULT_BFF_BASE_URL = "https://b50.bakapiano.com/api";

export interface DesktopEncoderDetail {
  id: string;
  label: string;
  hardware: boolean;
  available: boolean;
}

export interface DesktopStatus {
  ok: boolean;
  mode: "desktop";
  version: string;
  githubRequired: boolean;
  platform: string;
  arch: string;
  cpuCores: number;
  recommendedConcurrency: number;
  ffmpegAvailable: boolean;
  ffmpegVersion: string;
  encoders: string[];
  encoderDetails: DesktopEncoderDetail[];
  recommendedEncoder: string;
  defaultOutputDir: string;
  activeJobs: number;
}

export interface LocalRenderRequest {
  b50: B50Data;
  skinZipBase64?: string;
  encoder?: string;
  preset?: string;
  concurrency?: number;
  outputDir?: string;
  outputFileName?: string;
}

export interface LocalRenderStartResponse {
  jobId: string;
  status: "running";
  totalSteps: number;
  outputDir: string;
  outputPath: string;
  encoder: string;
  concurrency: number;
  eventsUrl: string;
  statusUrl: string;
}

export interface LocalRenderJobState {
  jobId: string;
  status: "running" | "completed" | "failed" | "cancelled";
  phase: "intro" | "clips" | "merge" | "done" | "error" | "cancelled";
  completedSteps: number;
  totalSteps: number;
  percent: number;
  currentTask: string;
  encoder: string;
  concurrency: number;
  startedAt: string;
  finishedAt?: string | null;
  elapsedSec?: number;
  outputDir: string;
  outputPath: string;
  outputSizeBytes?: number | null;
  error?: string | null;
  logs?: string[];
}

export interface OAuthExchangeResult {
  access_token?: string;
  token_type?: string;
  scope?: string;
  error?: string;
  error_description?: string;
}

export interface SnapshotUploadResult {
  token: string;
  url: string;
  expiresAt: string;
}

export interface SkinUploadResult {
  id: string;
  url: string;
  expiresAt?: string;
}

export interface CloudAuthUser {
  sub: string;
  username: string;
  displayName: string;
  avatarUrl?: string | null;
}

export interface CloudUserQuota {
  dailyLimit: number;
  dailyUsed: number;
  dailyRemaining: number;
  maxConcurrent?: number;
  activeCount: number;
}

export interface CloudSessionResult {
  token: string;
  expiresAt: string;
  user: CloudAuthUser;
}

export interface CloudMeResult {
  user: CloudAuthUser;
  expiresAt: string;
  quota: CloudUserQuota;
  hasDraft?: boolean;
  draftUpdatedAt?: string | null;
  draftVersion?: number;
}

export interface CloudDraftGetResult {
  exists: boolean;
  version: number;
  updatedAt: string | null;
  b50: B50Data | null;
}

export type CloudDraftSaveResult =
  | {
      ok: true;
      version: number;
      updatedAt: string;
    }
  | {
      ok: false;
      conflict: true;
      version: number;
      updatedAt: string | null;
      b50: B50Data | null;
    };

export interface CloudServiceStatus {
  ok: boolean;
  onlineWorkers: number;
  busyWorkers?: number;
  queuedCount: number;
  maxQueue: number;
  egressAvailable: boolean;
  dailyLimit: number;
  maxDownloads: number;
  estimatedQueueWaitSec?: number;
  secPerSong1080p60?: number;
  fixedOverheadSec?: number;
  userQuota?: CloudUserQuota | null;
}

export type CloudJobStatus =
  | "queued"
  | "running"
  | "uploading"
  | "completed"
  | "failed"
  | "cancelled";

export interface CloudJobView {
  id: string;
  status: CloudJobStatus;
  phase: string | null;
  completedSteps: number;
  totalSteps: number;
  percent: number;
  currentTask: string | null;
  queuePosition: number | null;
  aheadCount: number;
  estimatedWaitSec: number | null;
  estimatedRenderSec: number | null;
  estimatedTotalSec: number | null;
  songCount: number;
  resolution: string;
  fps: number;
  outputFilename: string | null;
  outputSizeBytes: number | null;
  downloadCount: number;
  maxDownloads: number;
  remainingDownloads: number;
  error: string | null;
  cancelRequested?: boolean;
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
  expiresAt: string | null;
}

export interface StartCloudRenderRequest {
  b50: B50Data;
  skinZipBase64?: string;
  resolution?: "1080p" | "720p";
  fps?: 60 | 30;
}

export type InAppBrowserKind = "wechat" | "qq" | null;

export interface CloudDownloadUrlResult {
  url: string;
  expiresAt: string;
  remainingDownloads: number;
  downloadCount?: number;
  maxDownloads?: number;
  reused?: boolean;
  inAppBrowser?: InAppBrowserKind;
}

export interface DesktopOAuthPollResult {
  status: "pending" | "ready" | "not_found";
  state?: string;
  code?: string | null;
  error?: string | null;
  error_description?: string | null;
  installation_id?: string | null;
  setup_action?: string | null;
}

export interface StudioAdapter {
  readonly kind: StudioHostKind;
  readonly label: string;
  readonly bffBaseUrl: string;
  readonly localApiBaseUrl: string | null;
  readonly desktopVersion?: string;

  getCoverUrl(
    lxnsMusicId: number | string,
    opts?: { musicId?: string | number; size?: "full" | "thumb" },
  ): string;
  getDivingFishEndpoint(): string;
  getLxnsBestsEndpoint(): string;
  getOAuthRedirectUri(): string;
  warmPreviewAudio(lxnsMusicId: number): void;

  exchangeGitHubOAuth(code: string, redirectUri: string): Promise<OAuthExchangeResult>;
  uploadSnapshot(b50: B50Data): Promise<SnapshotUploadResult>;
  uploadSkinZip(zipBlob: Blob, filename?: string): Promise<SkinUploadResult>;

  getCloudStatus(sessionToken?: string): Promise<CloudServiceStatus>;
  exchangeCloudSession(mshAccessToken: string): Promise<CloudSessionResult>;
  getCloudMe(sessionToken?: string): Promise<CloudMeResult>;
  logoutCloudSession(sessionToken?: string): Promise<void>;
  getCloudDraft(sessionToken?: string): Promise<CloudDraftGetResult>;
  saveCloudDraft(
    b50: B50Data,
    opts?: { sessionToken?: string; expectedVersion?: number; force?: boolean },
  ): Promise<CloudDraftSaveResult>;
  deleteCloudDraft(sessionToken?: string): Promise<void>;
  startCloudRender(sessionToken: string, req: StartCloudRenderRequest): Promise<CloudJobView>;
  listCloudJobs(sessionToken: string): Promise<CloudJobView[]>;
  getCloudJob(sessionToken: string, jobId: string): Promise<CloudJobView>;
  subscribeCloudJob(
    sessionToken: string,
    jobId: string,
    onUpdate: (job: CloudJobView) => void,
    onError?: (message: string) => void,
  ): () => void;
  cancelCloudJob(sessionToken: string, jobId: string): Promise<CloudJobView | null>;
  requestCloudDownloadUrl(sessionToken: string, jobId: string): Promise<CloudDownloadUrlResult>;

  getDesktopStatus(): Promise<DesktopStatus | null>;
  startLocalRender(req: LocalRenderRequest): Promise<LocalRenderStartResponse>;
  getLocalRenderStatus(jobId: string): Promise<LocalRenderJobState>;
  cancelLocalRender(jobId: string): Promise<void>;
  subscribeLocalRender(
    jobId: string,
    onUpdate: (state: LocalRenderJobState) => void,
    onError?: (message: string) => void,
  ): () => void;
  openLocalFolder(path?: string): Promise<{ ok: boolean; openedPath?: string }>;
  openExternalUrl(url: string): Promise<void>;
  registerDesktopOAuth(state: string): Promise<{ callbackUrl: string }>;
  pollDesktopOAuth(state: string): Promise<DesktopOAuthPollResult>;
}

function trimTrailingSlash(url: string): string {
  return url.replace(/\/+$/, "");
}

const warmedPreviewAudioIds = new Set<number>();

function toNullableFiniteNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  return null;
}

function normalizeCloudJob(raw: Record<string, unknown>): CloudJobView {
  const completedSteps = Number(raw.completedSteps ?? raw.completed_steps ?? 0) || 0;
  const totalSteps = Number(raw.totalSteps ?? raw.total_steps ?? 0) || 0;
  const status = String(raw.status || "queued") as CloudJobStatus;
  const computedPct =
    status === "completed"
      ? 100
      : totalSteps > 0
        ? Math.min(100, Math.max(0, Math.round((completedSteps / totalSteps) * 100)))
        : 0;
  const percent =
    typeof raw.percent === "number" && Number.isFinite(raw.percent)
      ? Math.min(100, Math.max(0, Math.round(raw.percent)))
      : computedPct;
  const downloadCount = Number(raw.downloadCount ?? raw.download_count ?? 0) || 0;
  const maxDownloads = Number(raw.maxDownloads ?? raw.max_downloads ?? 3) || 3;
  const remainingDownloads =
    typeof raw.remainingDownloads === "number"
      ? Math.max(0, raw.remainingDownloads)
      : Math.max(0, maxDownloads - downloadCount);

  const queuePosition =
    toNullableFiniteNumber(raw.queuePosition) ?? toNullableFiniteNumber(raw.queue_position);
  const rawAhead =
    toNullableFiniteNumber(raw.aheadCount) ?? toNullableFiniteNumber(raw.ahead_count);
  const aheadCount =
    rawAhead !== null
      ? Math.max(0, Math.round(rawAhead))
      : status === "queued" && queuePosition !== null
        ? Math.max(0, Math.round(queuePosition) - 1)
        : 0;
  const estimatedWaitSec =
    toNullableFiniteNumber(raw.estimatedWaitSec) ?? toNullableFiniteNumber(raw.estimated_wait_sec);
  const estimatedRenderSec =
    toNullableFiniteNumber(raw.estimatedRenderSec) ??
    toNullableFiniteNumber(raw.estimated_render_sec);
  const rawEstimatedTotal =
    toNullableFiniteNumber(raw.estimatedTotalSec) ??
    toNullableFiniteNumber(raw.estimated_total_sec);
  const estimatedTotalSec =
    rawEstimatedTotal !== null
      ? rawEstimatedTotal
      : !isCloudJobTerminal(status) && (estimatedWaitSec !== null || estimatedRenderSec !== null)
        ? (estimatedWaitSec ?? 0) + (estimatedRenderSec ?? 0)
        : null;
  const songCount = Math.max(0, Math.round(Number(raw.songCount ?? raw.song_count ?? 0) || 0));

  return {
    id: String(raw.id ?? raw.jobId ?? ""),
    status,
    phase: raw.phase != null ? String(raw.phase) : null,
    completedSteps,
    totalSteps,
    percent,
    currentTask: raw.currentTask != null ? String(raw.currentTask) : raw.current_task != null ? String(raw.current_task) : null,
    queuePosition,
    aheadCount,
    estimatedWaitSec,
    estimatedRenderSec,
    estimatedTotalSec,
    songCount,
    resolution: String(raw.resolution || "1080p"),
    fps: Number(raw.fps) || 60,
    outputFilename:
      raw.outputFilename != null
        ? String(raw.outputFilename)
        : raw.output_filename != null
          ? String(raw.output_filename)
          : null,
    outputSizeBytes:
      raw.outputSizeBytes != null
        ? Number(raw.outputSizeBytes)
        : raw.output_size_bytes != null
          ? Number(raw.output_size_bytes)
          : null,
    downloadCount,
    maxDownloads,
    remainingDownloads,
    error: raw.error != null ? String(raw.error) : null,
    cancelRequested: Boolean(raw.cancelRequested ?? raw.cancel_requested),
    createdAt: String(raw.createdAt ?? raw.created_at ?? ""),
    startedAt: raw.startedAt != null ? String(raw.startedAt) : raw.started_at != null ? String(raw.started_at) : null,
    finishedAt: raw.finishedAt != null ? String(raw.finishedAt) : raw.finished_at != null ? String(raw.finished_at) : null,
    expiresAt: raw.expiresAt != null ? String(raw.expiresAt) : raw.expires_at != null ? String(raw.expires_at) : null,
  };
}

function isCloudJobTerminal(status: CloudJobStatus): boolean {
  return status === "completed" || status === "failed" || status === "cancelled";
}

function createAdapter(config: {
  kind: StudioHostKind;
  bffBaseUrl: string;
  localApiBaseUrl: string | null;
  desktopVersion?: string;
}): StudioAdapter {
  const bffBase = trimTrailingSlash(config.bffBaseUrl);
  const localBase = config.localApiBaseUrl ? trimTrailingSlash(config.localApiBaseUrl) : null;

  const label =
    config.kind === "desktop"
      ? "Desktop 本机渲染"
      : config.kind === "web-gh-pages"
        ? "GitHub Pages"
        : "b50.bakapiano.com";

  return {
    kind: config.kind,
    label,
    bffBaseUrl: bffBase,
    localApiBaseUrl: localBase,
    desktopVersion: config.desktopVersion,

    getCoverUrl(
      lxnsMusicId: number | string,
      opts?: { musicId?: string | number; size?: "full" | "thumb" },
    ): string {
      const id = encodeURIComponent(String(lxnsMusicId));
      if (localBase) return `${localBase}/cover/${id}`;
      return getPrimaryJacketUrl(lxnsMusicId, opts);
    },

    getDivingFishEndpoint(): string {
      if (localBase) return `${localBase}/prober/diving-fish`;
      return `${bffBase}/prober/diving-fish`;
    },

    getLxnsBestsEndpoint(): string {
      if (localBase) return `${localBase}/prober/lxns/bests`;
      return `${bffBase}/prober/lxns/bests`;
    },

    getOAuthRedirectUri(): string {
      if (typeof window === "undefined") return "https://b50.bakapiano.com/";
      const { origin, pathname } = window.location;
      if (pathname.endsWith("/auth/github/callback")) {
        return `${origin}${pathname}`;
      }
      return `${origin}${pathname}`;
    },

    warmPreviewAudio(lxnsMusicId: number): void {
      const id = Math.floor(Number(lxnsMusicId));
      if (!Number.isFinite(id) || id < 1 || id > 99999) return;
      if (warmedPreviewAudioIds.has(id)) return;
      warmedPreviewAudioIds.add(id);
      void fetch(`${bffBase}/preview-audio/warm`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ lxnsMusicId: id }),
        keepalive: true,
      }).catch(() => {});
    },

    async exchangeGitHubOAuth(code: string, redirectUri: string): Promise<OAuthExchangeResult> {
      const res = await fetch(`${bffBase}/github/oauth/exchange`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code, redirect_uri: redirectUri }),
      });
      const json = (await res.json().catch(() => ({}))) as OAuthExchangeResult & {
        message?: string;
      };
      if (!res.ok) {
        throw new Error(
          json.error_description || json.error || json.message || `OAuth 换取 Token 失败 (HTTP ${res.status})`,
        );
      }
      return json;
    },

    async uploadSnapshot(b50: B50Data): Promise<SnapshotUploadResult> {
      const res = await fetch(`${bffBase}/snapshots`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(b50),
      });
      const json = (await res.json().catch(() => ({}))) as Partial<SnapshotUploadResult> & {
        error?: string;
        message?: string;
      };
      if (!res.ok || !json.url) {
        throw new Error(json.error || json.message || `上传 24h b50 快照失败 (HTTP ${res.status})`);
      }
      return {
        token: json.token || "",
        url: json.url,
        expiresAt: json.expiresAt || "",
      };
    },

    async uploadSkinZip(zipBlob: Blob): Promise<SkinUploadResult> {
      const res = await fetch(`${bffBase}/skins`, {
        method: "POST",
        headers: {
          "Content-Type": "application/zip",
        },
        body: zipBlob,
      });
      const json = (await res.json().catch(() => ({}))) as Partial<SkinUploadResult> & {
        error?: string;
        message?: string;
      };
      if (!res.ok || !json.url) {
        throw new Error(json.error || json.message || `上传自定义皮肤包失败 (HTTP ${res.status})`);
      }
      return {
        id: json.id || "",
        url: json.url,
        expiresAt: json.expiresAt,
      };
    },

    async getCloudStatus(sessionToken?: string): Promise<CloudServiceStatus> {
      const headers: Record<string, string> = {};
      if (sessionToken?.trim()) {
        headers.Authorization = `Bearer ${sessionToken.trim()}`;
      }
      const res = await fetch(`${bffBase}/cloud/status`, {
        headers,
        cache: "no-store",
      });
      const json = (await res.json().catch(() => ({}))) as Partial<CloudServiceStatus> & {
        error?: string;
        message?: string;
      };
      if (!res.ok) {
        throw new Error(json.error || json.message || `获取云端节点状态失败 (HTTP ${res.status})`);
      }
      return {
        ok: json.ok !== false,
        onlineWorkers: Number(json.onlineWorkers) || 0,
        busyWorkers: json.busyWorkers != null ? Number(json.busyWorkers) : undefined,
        queuedCount: Number(json.queuedCount) || 0,
        maxQueue: Number(json.maxQueue) || 20,
        egressAvailable: json.egressAvailable !== false,
        dailyLimit: Number(json.dailyLimit) || 3,
        maxDownloads: Number(json.maxDownloads) || 3,
        estimatedQueueWaitSec:
          toNullableFiniteNumber(
            (json as Record<string, unknown>).estimatedQueueWaitSec ??
              (json as Record<string, unknown>).estimated_queue_wait_sec,
          ) ?? 0,
        secPerSong1080p60:
          toNullableFiniteNumber(
            (json as Record<string, unknown>).secPerSong1080p60 ??
              (json as Record<string, unknown>).sec_per_song_1080p60,
          ) ?? 4.5,
        fixedOverheadSec:
          toNullableFiniteNumber(
            (json as Record<string, unknown>).fixedOverheadSec ??
              (json as Record<string, unknown>).fixed_overhead_sec,
          ) ?? 12,
        userQuota: json.userQuota ?? null,
      };
    },

    async exchangeCloudSession(mshAccessToken: string): Promise<CloudSessionResult> {
      const res = await fetch(`${bffBase}/cloud-auth/session`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accessToken: mshAccessToken }),
      });
      const json = (await res.json().catch(() => ({}))) as Partial<CloudSessionResult> & {
        sessionToken?: string;
        error?: string;
        message?: string;
      };
      const resolvedToken = json.token || json.sessionToken;
      if (!res.ok || !resolvedToken || !json.user) {
        throw new Error(json.error || json.message || `云渲染会话登录失败 (HTTP ${res.status})`);
      }
      return {
        token: resolvedToken,
        expiresAt: json.expiresAt || "",
        user: json.user,
      };
    },

    async getCloudMe(sessionToken?: string): Promise<CloudMeResult> {
      const headers: Record<string, string> = {};
      if (sessionToken?.trim()) {
        headers.Authorization = `Bearer ${sessionToken.trim()}`;
      }
      const res = await fetch(`${bffBase}/cloud-auth/me`, {
        credentials: "include",
        headers,
        cache: "no-store",
      });
      const json = (await res.json().catch(() => ({}))) as Partial<CloudMeResult> & {
        error?: string;
        message?: string;
      };
      if (!res.ok || !json.user) {
        const err = new Error(json.error || json.message || `会话已失效 (HTTP ${res.status})`) as Error & {
          status?: number;
        };
        err.status = res.status;
        throw err;
      }
      return {
        user: json.user,
        expiresAt: json.expiresAt || "",
        quota: json.quota ?? {
          dailyLimit: 3,
          dailyUsed: 0,
          dailyRemaining: 3,
          maxConcurrent: 1,
          activeCount: 0,
        },
        hasDraft: Boolean(json.hasDraft),
        draftUpdatedAt: json.draftUpdatedAt ?? null,
        draftVersion: typeof json.draftVersion === "number" ? json.draftVersion : 0,
      };
    },

    async logoutCloudSession(sessionToken?: string): Promise<void> {
      const headers: Record<string, string> = {};
      if (sessionToken?.trim()) {
        headers.Authorization = `Bearer ${sessionToken.trim()}`;
      }
      await fetch(`${bffBase}/cloud-auth/logout`, {
        method: "POST",
        credentials: "include",
        headers,
      }).catch(() => {});
    },

    async getCloudDraft(sessionToken?: string): Promise<CloudDraftGetResult> {
      const headers: Record<string, string> = {};
      if (sessionToken?.trim()) {
        headers.Authorization = `Bearer ${sessionToken.trim()}`;
      }
      const res = await fetch(`${bffBase}/draft`, {
        credentials: "include",
        headers,
        cache: "no-store",
      });
      const json = (await res.json().catch(() => ({}))) as Partial<CloudDraftGetResult> & {
        error?: string;
        message?: string;
      };
      if (!res.ok) {
        const err = new Error(json.error || json.message || `获取云端草稿失败 (HTTP ${res.status})`) as Error & {
          status?: number;
        };
        err.status = res.status;
        throw err;
      }
      return {
        exists: Boolean(json.exists && json.b50),
        version: typeof json.version === "number" ? json.version : 0,
        updatedAt: json.updatedAt ?? null,
        b50: (json.b50 as B50Data | null) ?? null,
      };
    },

    async saveCloudDraft(
      b50: B50Data,
      opts?: { sessionToken?: string; expectedVersion?: number; force?: boolean },
    ): Promise<CloudDraftSaveResult> {
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
      };
      if (opts?.sessionToken?.trim()) {
        headers.Authorization = `Bearer ${opts.sessionToken.trim()}`;
      }
      const body: Record<string, unknown> = { b50 };
      if (typeof opts?.expectedVersion === "number") {
        body.expectedVersion = opts.expectedVersion;
      }
      if (opts?.force) {
        body.force = true;
      }
      const res = await fetch(`${bffBase}/draft`, {
        method: "PUT",
        credentials: "include",
        headers,
        body: JSON.stringify(body),
      });
      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        version?: number;
        updatedAt?: string | null;
        b50?: B50Data | null;
        error?: string;
        message?: string;
      };
      if (res.status === 409) {
        return {
          ok: false,
          conflict: true,
          version: typeof json.version === "number" ? json.version : 0,
          updatedAt: json.updatedAt ?? null,
          b50: json.b50 ?? null,
        };
      }
      if (!res.ok) {
        const err = new Error(json.error || json.message || `保存云端草稿失败 (HTTP ${res.status})`) as Error & {
          status?: number;
        };
        err.status = res.status;
        throw err;
      }
      return {
        ok: true,
        version: typeof json.version === "number" ? json.version : 1,
        updatedAt: json.updatedAt || new Date().toISOString(),
      };
    },

    async deleteCloudDraft(sessionToken?: string): Promise<void> {
      const headers: Record<string, string> = {};
      if (sessionToken?.trim()) {
        headers.Authorization = `Bearer ${sessionToken.trim()}`;
      }
      await fetch(`${bffBase}/draft`, {
        method: "DELETE",
        credentials: "include",
        headers,
      }).catch(() => {});
    },

    async startCloudRender(
      sessionToken: string,
      req: StartCloudRenderRequest,
    ): Promise<CloudJobView> {
      const res = await fetch(`${bffBase}/cloud-jobs`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${sessionToken}`,
        },
        body: JSON.stringify(req),
      });
      const json = (await res.json().catch(() => ({}))) as {
        job?: Record<string, unknown>;
        error?: string;
        message?: string;
      };
      if (!res.ok || !json.job) {
        throw new Error(json.error || json.message || `提交云端渲染失败 (HTTP ${res.status})`);
      }
      return normalizeCloudJob(json.job);
    },

    async listCloudJobs(sessionToken: string): Promise<CloudJobView[]> {
      const res = await fetch(`${bffBase}/cloud-jobs`, {
        headers: { Authorization: `Bearer ${sessionToken}` },
        cache: "no-store",
      });
      const json = (await res.json().catch(() => ({}))) as {
        jobs?: Array<Record<string, unknown>>;
        error?: string;
        message?: string;
      };
      if (!res.ok) {
        const err = new Error(json.error || json.message || `获取云端任务失败 (HTTP ${res.status})`) as Error & {
          status?: number;
        };
        err.status = res.status;
        throw err;
      }
      return (json.jobs ?? []).map(normalizeCloudJob);
    },

    async getCloudJob(sessionToken: string, jobId: string): Promise<CloudJobView> {
      const res = await fetch(`${bffBase}/cloud-jobs/${encodeURIComponent(jobId)}`, {
        headers: { Authorization: `Bearer ${sessionToken}` },
        cache: "no-store",
      });
      const json = (await res.json().catch(() => ({}))) as {
        job?: Record<string, unknown>;
        error?: string;
        message?: string;
      };
      if (!res.ok || !json.job) {
        throw new Error(json.error || json.message || `获取任务详情失败 (HTTP ${res.status})`);
      }
      return normalizeCloudJob(json.job);
    },

    subscribeCloudJob(
      sessionToken: string,
      jobId: string,
      onUpdate: (job: CloudJobView) => void,
      onError?: (message: string) => void,
    ): () => void {
      let closed = false;
      let es: EventSource | null = null;
      let reconnectTimer: number | null = null;
      let pollTimer: number | null = null;
      let reconnectAttempts = 0;

      const clearTimers = () => {
        if (reconnectTimer !== null) {
          window.clearTimeout(reconnectTimer);
          reconnectTimer = null;
        }
        if (pollTimer !== null) {
          window.clearInterval(pollTimer);
          pollTimer = null;
        }
      };

      const stop = () => {
        closed = true;
        clearTimers();
        if (es) {
          es.close();
          es = null;
        }
      };

      const pollOnce = async () => {
        if (closed) return;
        try {
          const res = await fetch(`${bffBase}/cloud-jobs/${encodeURIComponent(jobId)}`, {
            headers: { Authorization: `Bearer ${sessionToken}` },
            cache: "no-store",
          });
          if (!res.ok) return;
          const json = (await res.json().catch(() => ({}))) as { job?: Record<string, unknown> };
          if (!closed && json.job) {
            const normalized = normalizeCloudJob(json.job);
            onUpdate(normalized);
            if (isCloudJobTerminal(normalized.status)) stop();
          }
        } catch {
          // transient error
        }
      };

      const startFallbackPolling = () => {
        if (closed || pollTimer !== null) return;
        void pollOnce();
        pollTimer = window.setInterval(() => {
          void pollOnce();
        }, 4000);
      };

      const connect = () => {
        if (closed) return;
        try {
          const url = `${bffBase}/cloud-jobs/${encodeURIComponent(jobId)}/events?token=${encodeURIComponent(sessionToken)}`;
          es = new EventSource(url);
          const handlePayload = (ev: MessageEvent) => {
            if (closed || !ev.data) return;
            reconnectAttempts = 0;
            try {
              const parsed = JSON.parse(ev.data) as Record<string, unknown>;
              const rawJob =
                parsed.job && typeof parsed.job === "object"
                  ? (parsed.job as Record<string, unknown>)
                  : parsed;
              const job = normalizeCloudJob(rawJob);
              onUpdate(job);
              if (isCloudJobTerminal(job.status)) {
                stop();
              }
            } catch {
              // ignore malformed SSE frame
            }
          };

          es.addEventListener("progress", handlePayload);
          es.addEventListener("done", handlePayload);
          es.addEventListener("message", handlePayload);
          es.addEventListener("error", (ev) => {
            if (ev instanceof MessageEvent && ev.data) {
              handlePayload(ev);
              return;
            }
            if (es) {
              es.close();
              es = null;
            }
            if (closed) return;
            reconnectAttempts += 1;
            if (reconnectAttempts <= 3) {
              const delay = Math.min(8000, 1500 * reconnectAttempts);
              reconnectTimer = window.setTimeout(() => {
                void pollOnce();
                connect();
              }, delay);
            } else {
              onError?.("实时推送已切换为自动轮询");
              startFallbackPolling();
            }
          });
        } catch {
          startFallbackPolling();
        }
      };

      connect();
      return stop;
    },

    async cancelCloudJob(sessionToken: string, jobId: string): Promise<CloudJobView | null> {
      const res = await fetch(`${bffBase}/cloud-jobs/${encodeURIComponent(jobId)}/cancel`, {
        method: "POST",
        headers: { Authorization: `Bearer ${sessionToken}` },
      });
      const json = (await res.json().catch(() => ({}))) as {
        job?: Record<string, unknown>;
        error?: string;
        message?: string;
      };
      if (!res.ok) {
        throw new Error(json.error || json.message || `取消任务失败 (HTTP ${res.status})`);
      }
      return json.job ? normalizeCloudJob(json.job) : null;
    },

    async requestCloudDownloadUrl(
      sessionToken: string,
      jobId: string,
    ): Promise<CloudDownloadUrlResult> {
      const res = await fetch(`${bffBase}/cloud-jobs/${encodeURIComponent(jobId)}/download-url`, {
        method: "POST",
        headers: { Authorization: `Bearer ${sessionToken}` },
      });
      const json = (await res.json().catch(() => ({}))) as Partial<CloudDownloadUrlResult> & {
        error?: string;
        message?: string;
      };
      if (!res.ok || !json.url) {
        throw new Error(json.error || json.message || `签发下载链接失败 (HTTP ${res.status})`);
      }
      return {
        url: json.url,
        expiresAt: json.expiresAt || "",
        remainingDownloads:
          typeof json.remainingDownloads === "number" ? json.remainingDownloads : 0,
        downloadCount: json.downloadCount,
        maxDownloads: json.maxDownloads,
        reused: Boolean(json.reused),
        inAppBrowser:
          json.inAppBrowser === "wechat" || json.inAppBrowser === "qq"
            ? json.inAppBrowser
            : null,
      };
    },

    async getDesktopStatus(): Promise<DesktopStatus | null> {
      if (!localBase) return null;
      try {
        const res = await fetch(`${localBase}/status`);
        if (!res.ok) return null;
        const json = (await res.json()) as DesktopStatus;
        return json.ok ? json : null;
      } catch {
        return null;
      }
    },

    async startLocalRender(req: LocalRenderRequest): Promise<LocalRenderStartResponse> {
      if (!localBase) throw new Error("当前不在桌面版环境中，无法启动本机渲染");
      const res = await fetch(`${localBase}/render`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(req),
      });
      const json = (await res.json().catch(() => ({}))) as Partial<LocalRenderStartResponse> & {
        error?: string;
      };
      if (!res.ok || !json.jobId) {
        throw new Error(json.error || `启动本机渲染失败 (HTTP ${res.status})`);
      }
      return json as LocalRenderStartResponse;
    },

    async getLocalRenderStatus(jobId: string): Promise<LocalRenderJobState> {
      if (!localBase) throw new Error("当前不在桌面版环境中");
      const res = await fetch(`${localBase}/render/${encodeURIComponent(jobId)}`);
      if (!res.ok) throw new Error(`查询本机渲染状态失败 (HTTP ${res.status})`);
      return res.json();
    },

    async cancelLocalRender(jobId: string): Promise<void> {
      if (!localBase) return;
      await fetch(`${localBase}/render/${encodeURIComponent(jobId)}/cancel`, {
        method: "POST",
      });
    },

    subscribeLocalRender(
      jobId: string,
      onUpdate: (state: LocalRenderJobState) => void,
      onError?: (message: string) => void,
    ): () => void {
      if (!localBase) return () => {};
      let closed = false;
      let pollTimer: number | null = null;
      let es: EventSource | null = null;

      const stop = () => {
        closed = true;
        if (es) {
          es.close();
          es = null;
        }
        if (pollTimer !== null) {
          window.clearInterval(pollTimer);
          pollTimer = null;
        }
      };

      const startPolling = () => {
        if (closed || pollTimer !== null) return;
        const pollOnce = async () => {
          if (closed) return;
          try {
            const st = await fetch(`${localBase}/render/${encodeURIComponent(jobId)}`);
            if (!st.ok) return;
            const data = (await st.json()) as LocalRenderJobState;
            if (!closed) {
              onUpdate(data);
              if (data.status !== "running") stop();
            }
          } catch {
            // ignore transient polling error
          }
        };
        void pollOnce();
        pollTimer = window.setInterval(pollOnce, 1200);
      };

      try {
        es = new EventSource(`${localBase}/render/${encodeURIComponent(jobId)}/events`);
        const handleData = (ev: MessageEvent) => {
          if (closed) return;
          try {
            const parsed = JSON.parse(ev.data) as LocalRenderJobState;
            onUpdate(parsed);
            if (parsed.status !== "running") {
              stop();
            }
          } catch {
            // ignore malformed event
          }
        };
        es.addEventListener("progress", handleData);
        es.addEventListener("done", handleData);
        es.addEventListener("error", (ev) => {
          if (ev instanceof MessageEvent && ev.data) {
            handleData(ev);
            return;
          }
          if (es) {
            es.close();
            es = null;
          }
          if (!closed) {
            onError?.("实时事件流断开，已自动切换为轮询模式");
            startPolling();
          }
        });
      } catch {
        startPolling();
      }

      return stop;
    },

    async openLocalFolder(path?: string): Promise<{ ok: boolean; openedPath?: string }> {
      if (!localBase) throw new Error("当前不在桌面版环境中");
      const res = await fetch(`${localBase}/open-folder`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(path ? { path } : {}),
      });
      const json = (await res.json().catch(() => ({}))) as { ok?: boolean; openedPath?: string; error?: string };
      if (!res.ok) throw new Error(json.error || `打开目录失败 (HTTP ${res.status})`);
      return { ok: Boolean(json.ok), openedPath: json.openedPath };
    },

    async openExternalUrl(url: string): Promise<void> {
      if (localBase) {
        const res = await fetch(`${localBase}/open-external`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ url }),
        });
        if (!res.ok) {
          const json = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(json.error || `打开默认浏览器失败 (HTTP ${res.status})`);
        }
        return;
      }
      window.open(url, "_blank", "noopener,noreferrer");
    },

    async registerDesktopOAuth(state: string): Promise<{ callbackUrl: string }> {
      if (!localBase) throw new Error("当前不在桌面版环境中");
      const res = await fetch(`${localBase}/oauth/register`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ state }),
      });
      const json = (await res.json().catch(() => ({}))) as { callbackUrl?: string; error?: string };
      if (!res.ok || !json.callbackUrl) {
        throw new Error(json.error || `初始化桌面端授权回调失败 (HTTP ${res.status})`);
      }
      return { callbackUrl: json.callbackUrl };
    },

    async pollDesktopOAuth(state: string): Promise<DesktopOAuthPollResult> {
      if (!localBase) return { status: "not_found" };
      const res = await fetch(`${localBase}/oauth/poll?state=${encodeURIComponent(state)}`, {
        cache: "no-store",
      });
      if (!res.ok) return { status: "not_found" };
      return (await res.json()) as DesktopOAuthPollResult;
    },
  };
}

function detectInjectedDesktopAdapter(): StudioAdapter | null {
  if (typeof window === "undefined") return null;

  const injected = window.__B50_DESKTOP_API__;
  if (injected && typeof injected.baseUrl === "string" && injected.baseUrl.trim()) {
    return createAdapter({
      kind: "desktop",
      bffBaseUrl: DEFAULT_BFF_BASE_URL,
      localApiBaseUrl: injected.baseUrl.trim(),
      desktopVersion: injected.version,
    });
  }

  try {
    const params = new URLSearchParams(window.location.search);
    const desktopApi = params.get("desktopApi")?.trim();
    if (desktopApi && /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?\//i.test(desktopApi)) {
      return createAdapter({
        kind: "desktop",
        bffBaseUrl: DEFAULT_BFF_BASE_URL,
        localApiBaseUrl: desktopApi,
      });
    }
  } catch {
    // ignore malformed query
  }

  return null;
}

export function detectStudioAdapterSync(): StudioAdapter {
  if (typeof window === "undefined") {
    return createAdapter({
      kind: "web-official",
      bffBaseUrl: DEFAULT_BFF_BASE_URL,
      localApiBaseUrl: null,
    });
  }

  const desktop = detectInjectedDesktopAdapter();
  if (desktop) return desktop;

  const host = window.location.hostname.toLowerCase();
  if (host === "b50.bakapiano.com") {
    return createAdapter({
      kind: "web-official",
      bffBaseUrl: "/api",
      localApiBaseUrl: null,
    });
  }

  if (host.endsWith(".github.io")) {
    return createAdapter({
      kind: "web-gh-pages",
      bffBaseUrl: DEFAULT_BFF_BASE_URL,
      localApiBaseUrl: null,
    });
  }

  return createAdapter({
    kind: "web-official",
    bffBaseUrl: DEFAULT_BFF_BASE_URL,
    localApiBaseUrl: null,
  });
}

/**
 * Probes `/local-api/status` when running on 127.0.0.1 / localhost, and watches for
 * late `window.__B50_DESKTOP_API__` injection (e.g. Tauri WebView2 eval/event).
 */
export async function probeDesktopAdapter(current: StudioAdapter): Promise<StudioAdapter> {
  if (current.kind === "desktop" || typeof window === "undefined") return current;

  const injected = detectInjectedDesktopAdapter();
  if (injected) return injected;

  const host = window.location.hostname.toLowerCase();
  const isExplicitLocalBridge =
    (host === "127.0.0.1" || host === "localhost") &&
    (window.location.port === "9075" ||
      window.location.search.includes("desktop=1") ||
      "__TAURI_INTERNALS__" in window ||
      "__TAURI__" in window);
  if (!isExplicitLocalBridge) return current;

  for (let attempt = 0; attempt < 2; attempt++) {
    const ctrl = new AbortController();
    const timer = window.setTimeout(() => ctrl.abort(), 2500);
    try {
      const res = await fetch("/local-api/status", { signal: ctrl.signal });
      if (res.ok) {
        const json = (await res.json()) as Partial<DesktopStatus>;
        if (json && json.ok && json.mode === "desktop") {
          return createAdapter({
            kind: "desktop",
            bffBaseUrl: DEFAULT_BFF_BASE_URL,
            localApiBaseUrl: "/local-api",
            desktopVersion: json.version,
          });
        }
      }
    } catch {
      // not running inside desktop server yet
    } finally {
      window.clearTimeout(timer);
    }
    if (attempt === 0) {
      await new Promise((r) => window.setTimeout(r, 400));
    }
  }
  return current;
}

/**
 * Subscribes to asynchronous Desktop WebView bridge detection (Tauri event, late
 * `window.__B50_DESKTOP_API__` injection, or local `/local-api/status` probe).
 */
export function subscribeDesktopAdapter(
  current: StudioAdapter,
  onDetected: (next: StudioAdapter) => void,
): () => void {
  if (current.kind === "desktop" || typeof window === "undefined") {
    return () => {};
  }

  let disposed = false;
  let resolved = false;
  const emit = (found: StudioAdapter) => {
    if (disposed || resolved || found.kind !== "desktop") return;
    resolved = true;
    onDetected(found);
  };

  const checkInjected = () => {
    const found = detectInjectedDesktopAdapter();
    if (found) emit(found);
  };

  const onBridgeEvent = () => checkInjected();
  window.addEventListener("b50-desktop-api-ready", onBridgeEvent);

  void probeDesktopAdapter(current).then((detected) => {
    if (detected.kind === "desktop") emit(detected);
  });

  // If inside Tauri WebView (`tauri.localhost` or `__TAURI_INTERNALS__`), watch briefly for late eval injection
  const isTauriWebView =
    window.location.hostname.toLowerCase().endsWith("tauri.localhost") ||
    "__TAURI_INTERNALS__" in window ||
    "__TAURI__" in window;

  let pollTimer: number | null = null;
  if (isTauriWebView) {
    let ticks = 0;
    pollTimer = window.setInterval(() => {
      ticks += 1;
      checkInjected();
      if (resolved || ticks >= 30) {
        if (pollTimer !== null) {
          window.clearInterval(pollTimer);
          pollTimer = null;
        }
      }
    }, 200);
  }

  return () => {
    disposed = true;
    window.removeEventListener("b50-desktop-api-ready", onBridgeEvent);
    if (pollTimer !== null) window.clearInterval(pollTimer);
  };
}

export function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || "");
      const idx = result.indexOf(",");
      resolve(idx >= 0 ? result.slice(idx + 1) : result);
    };
    reader.onerror = () => reject(reader.error || new Error("读取文件失败"));
    reader.readAsDataURL(blob);
  });
}
