import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  ChevronDown,
  ChevronLeft,
  Cloud,
  Copy,
  Cpu,
  Download,
  ExternalLink,
  FileJson,
  FolderOpen,
  Github,
  Globe,
  Loader2,
  Lock,
  LogIn,
  Monitor,
  Moon,
  Play,
  Plus,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Square,
  Sun,
} from "lucide-react";
import {
  DEFAULT_SETTINGS,
  type B50Data,
  type B50RenderSettings,
} from "@shared-types";
import {
  blobToBase64,
  type CloudAuthUser,
  type CloudJobView,
  type CloudServiceStatus,
  type CloudUserQuota,
  type DesktopStatus,
  type InAppBrowserKind,
  type LocalRenderJobState,
  type StudioAdapter,
} from "../adapter";
import { launchDesktopSystemBrowserOAuth, startMshOAuthLogin } from "../importers";
import {
  GITHUB_APP_INSTALL_URL,
  buildGitHubOAuthUrl,
  checkAppInstallation,
  checkRenderWorkflowExists,
  ensureRepoFromTemplate,
  getGitHubUser,
  listLatestReleases,
  listRecentRuns,
  listRunJobs,
  listUserRepos,
  triggerWorkflowDispatch,
  type AppInstallationStatus,
  type GitHubReleaseInfo,
  type GitHubRepoItem,
  type GitHubRunInfo,
  type GitHubRunJobsSummary,
  type GitHubUser,
  type RenderWorkflowCheckResult,
} from "../github-api";
import { Button } from "./ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "./ui/dialog";
import { Input } from "./ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "./ui/select";
import type { ToastTone } from "./ui/toast-bar";

import {
  GH_OAUTH_OPEN_EXPORT_KEY,
  GH_OAUTH_STATE_KEY,
  GH_TOKEN_STORAGE,
  type CustomSkinZipHandle,
  type ExportPageView,
} from "../export-constants";
export {
  GH_OAUTH_OPEN_EXPORT_KEY,
  GH_OAUTH_STATE_KEY,
  GH_TOKEN_STORAGE,
  type CustomSkinZipHandle,
  type ExportPageView,
};

const GH_REPO_STORAGE = "msh_b50_gh_repo";

const DESKTOP_SETUP_EXE_URL =
  "https://b50-static.bakapiano.com/downloads/maimai-b50-video-studio-win64-setup.exe";
const DESKTOP_PORTABLE_ZIP_URL =
  "https://b50-static.bakapiano.com/downloads/maimai-b50-video-studio-win64-portable.zip";
const DESKTOP_GITHUB_RELEASES_URL =
  "https://github.com/bakapiano/maimai-b50-video-template/releases/latest";

function buildTemplateCreateUrl(name: string): string {
  const safeName = encodeURIComponent(name.trim() || "my-maimai-b50-video");
  return `https://github.com/new?template_name=maimai-b50-video-template&template_owner=bakapiano&name=${safeName}&visibility=public`;
}

function isPreferredB50RepoName(name: string): boolean {
  const lower = name.toLowerCase();
  return lower === "maimai-b50-video-template" || lower.includes("b50");
}

function formatRelativeCreatedAt(iso?: string): string {
  if (!iso) return "";
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return "";
  const diffSec = Math.floor((Date.now() - ms) / 1000);
  if (diffSec < 60) return "刚刚";
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)} 分钟前`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)} 小时前`;
  const d = new Date(ms);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function isActiveRunStatus(status?: string | null): boolean {
  return (
    status === "queued" ||
    status === "in_progress" ||
    status === "waiting" ||
    status === "pending"
  );
}

function getRunStatusBadge(run: GitHubRunInfo): { label: string; className: string } {
  if (run.status === "in_progress") {
    return {
      label: "进行中",
      className:
        "border-sky-500/40 bg-sky-500/15 text-sky-600 dark:text-sky-400",
    };
  }
  if (run.status === "queued" || run.status === "waiting" || run.status === "pending") {
    return {
      label: "排队中",
      className:
        "border-sky-500/40 bg-sky-500/15 text-sky-600 dark:text-sky-400",
    };
  }
  if (run.conclusion === "success") {
    return {
      label: "已完成",
      className:
        "border-emerald-500/35 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
    };
  }
  if (run.conclusion === "cancelled") {
    return {
      label: "已取消",
      className: "border-border bg-secondary text-muted-foreground",
    };
  }
  if (run.conclusion === "failure" || run.conclusion === "timed_out") {
    return {
      label: "失败",
      className:
        "border-destructive/40 bg-destructive/10 text-destructive",
    };
  }
  return {
    label: run.conclusion || run.status || "未知",
    className: "border-border bg-secondary text-muted-foreground",
  };
}

function formatCloudPhaseLabel(phase?: string | null): string {
  switch (phase) {
    case "intro":
      return "生成片头";
    case "clips":
      return "并行渲染片段";
    case "merge":
      return "合成最终视频";
    case "uploading":
      return "上传成品";
    default:
      return "渲染中";
  }
}

function formatBytesMb(bytes?: number | null): string {
  if (!bytes || !Number.isFinite(bytes) || bytes <= 0) return "";
  return `${(bytes / 1048576).toFixed(1)} MB`;
}

function formatEtaDuration(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  if (s < 60) return `${s} 秒`;
  const m = Math.floor(s / 60);
  const rem = s % 60;
  if (m < 60) return rem > 0 ? `${m} 分 ${rem} 秒` : `${m} 分钟`;
  const h = Math.floor(m / 60);
  const rm = m % 60;
  return rm > 0 ? `${h} 小时 ${rm} 分` : `${h} 小时`;
}

function getPixelRateFactor(resolution: "1080p" | "720p", fps: number): number {
  if (resolution === "720p") {
    return fps <= 30 ? 0.3 : 0.52;
  }
  return fps <= 30 ? 0.55 : 1.0;
}

type ExportTab = "local" | "github" | "cloud";
type GhStepNum = 1 | 2 | 3;

const SIGNED_CLOUD_LINKS_STORAGE = "b50_cloud_signed_links_v1";

type SignedCloudLinkRecord = {
  url: string;
  expiresAtMs: number;
  filename: string;
};

function loadPersistedSignedCloudLinks(): Record<string, SignedCloudLinkRecord> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.sessionStorage.getItem(SIGNED_CLOUD_LINKS_STORAGE);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== "object") return {};
    const now = Date.now();
    const out: Record<string, SignedCloudLinkRecord> = {};
    for (const [id, entry] of Object.entries(parsed)) {
      if (!entry || typeof entry !== "object") continue;
      const rec = entry as Partial<SignedCloudLinkRecord>;
      if (
        typeof rec.url === "string" &&
        rec.url.startsWith("https://") &&
        typeof rec.expiresAtMs === "number" &&
        rec.expiresAtMs - now > 15_000
      ) {
        out[id] = {
          url: rec.url,
          expiresAtMs: rec.expiresAtMs,
          filename: typeof rec.filename === "string" && rec.filename ? rec.filename : "b50.mp4",
        };
      }
    }
    return out;
  } catch {
    return {};
  }
}

function formatExpiryClock(expiresAtMs: number): string {
  try {
    return new Date(expiresAtMs).toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    });
  } catch {
    return "";
  }
}

function detectRestrictedInAppBrowser(ua?: string): InAppBrowserKind {
  const raw =
    ua ?? (typeof navigator !== "undefined" ? navigator.userAgent : "");
  if (!raw) return null;
  if (/MicroMessenger|wxwork|WeCom/i.test(raw)) return "wechat";
  if (/(?:\bQQ\/|\bTIM\/|\bQzone\/|\bV1_(?:IPH|AND)_SQ_)/i.test(raw)) return "qq";
  return null;
}

async function copyTextToClipboard(text: string): Promise<boolean> {
  if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to legacy textarea selection for WKWebView / TBS
    }
  }
  if (typeof document === "undefined") return false;
  try {
    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.setAttribute("readonly", "");
    textarea.style.position = "fixed";
    textarea.style.top = "-9999px";
    textarea.style.left = "-9999px";
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    textarea.setSelectionRange(0, text.length);
    const copied = document.execCommand("copy");
    textarea.remove();
    return copied;
  } catch {
    return false;
  }
}

export function ExportPage({
  adapter,
  data,
  customSkinZip,
  ghToken,
  ghUser,
  ghOAuthLoading = false,
  cloudToken = "",
  cloudAuthLoading = false,
  uiTheme,
  initialView = "select",
  onToggleUiTheme,
  onSetGhAuth,
  onSetCloudToken,
  onUpdateSettings,
  onNotify,
  onBackToEditor,
}: {
  adapter: StudioAdapter;
  data: B50Data;
  customSkinZip: CustomSkinZipHandle | null;
  ghToken: string;
  ghUser: GitHubUser | null;
  ghOAuthLoading?: boolean;
  cloudToken?: string;
  cloudAuthLoading?: boolean;
  uiTheme: "dark" | "light";
  initialView?: ExportPageView;
  onToggleUiTheme: () => void;
  onSetGhAuth: (token: string, user: GitHubUser | null) => void;
  onSetCloudToken?: (token: string) => void;
  onUpdateSettings?: (patch: Partial<B50RenderSettings>) => void;
  onNotify: (text: string, tone?: ToastTone) => void;
  onBackToEditor: () => void;
}) {
  const isDesktop = adapter.kind === "desktop";
  const [mode, setMode] = useState<ExportTab>(() => {
    if (
      initialView === "github" ||
      initialView === "cloud" ||
      initialView === "local"
    ) {
      return initialView;
    }
    return isDesktop ? "local" : "github";
  });

  const settings = { ...DEFAULT_SETTINGS, ...data.settings };

  // Desktop local render state
  const [desktopStatus, setDesktopStatus] = useState<DesktopStatus | null>(null);
  const [encoder, setEncoder] = useState<string>("auto");
  const [concurrency, setConcurrency] = useState<number>(2);
  const [outputDir, setOutputDir] = useState<string>("");
  const [localJob, setLocalJob] = useState<LocalRenderJobState | null>(null);
  const [localBusy, setLocalBusy] = useState(false);
  const unsubRef = useRef<(() => void) | null>(null);

  // GitHub 4-step accordion state
  const [manualPat, setManualPat] = useState("");
  const [showStep1Pat, setShowStep1Pat] = useState(false);
  const [repos, setRepos] = useState<GitHubRepoItem[]>([]);
  const [repoName, setRepoName] = useState(
    () => localStorage.getItem(GH_REPO_STORAGE) || "my-maimai-b50-video",
  );
  const [repoPickerOpen, setRepoPickerOpen] = useState(false);
  const [repoSearch, setRepoSearch] = useState("");
  const [refreshingRepos, setRefreshingRepos] = useState(false);
  const [busy, setBusy] = useState(false);
  const [refreshingRuns, setRefreshingRuns] = useState(false);
  const [runs, setRuns] = useState<GitHubRunInfo[]>([]);
  const [runJobsMap, setRunJobsMap] = useState<Record<number, GitHubRunJobsSummary>>({});
  const [releases, setReleases] = useState<GitHubReleaseInfo[]>([]);
  const [appInstall, setAppInstall] = useState<AppInstallationStatus | null>(null);
  const [workflowCheck, setWorkflowCheck] = useState<RenderWorkflowCheckResult | null>(null);
  const [checkingInstall, setCheckingInstall] = useState(false);
  const [manualGhStep, setManualGhStep] = useState<GhStepNum | null>(null);
  const [awaitingTriggerAt, setAwaitingTriggerAt] = useState<number | null>(null);
  const checkSeqRef = useRef(0);
  const statusSeqRef = useRef(0);
  const trackedActiveRunIdsRef = useRef<Set<number>>(new Set());
  const lastFocusRefreshRef = useRef(0);

  // Cloud Render (Mac mini M4 edge node) state
  const [cloudStatus, setCloudStatus] = useState<CloudServiceStatus | null>(null);
  const [cloudUser, setCloudUser] = useState<CloudAuthUser | null>(null);
  const [cloudQuota, setCloudQuota] = useState<CloudUserQuota | null>(null);
  const [cloudJobs, setCloudJobs] = useState<CloudJobView[]>([]);
  const [cloudRefreshing, setCloudRefreshing] = useState(false);
  const [cloudSubmitting, setCloudSubmitting] = useState(false);
  const [cloudCancellingId, setCloudCancellingId] = useState<string | null>(null);
  const [cloudDownloadingId, setCloudDownloadingId] = useState<string | null>(null);
  const [signedCloudLinks, setSignedCloudLinks] = useState<
    Record<string, SignedCloudLinkRecord>
  >(() => loadPersistedSignedCloudLinks());
  const [expandedLinkJobIds, setExpandedLinkJobIds] = useState<Record<string, boolean>>({});
  const [inAppBrowser, setInAppBrowser] = useState<InAppBrowserKind>(() =>
    detectRestrictedInAppBrowser(),
  );
  const inAppBrowserLabel =
    inAppBrowser === "wechat" ? "微信" : inAppBrowser === "qq" ? "QQ" : "";

  useEffect(() => {
    try {
      if (Object.keys(signedCloudLinks).length === 0) {
        window.sessionStorage.removeItem(SIGNED_CLOUD_LINKS_STORAGE);
      } else {
        window.sessionStorage.setItem(
          SIGNED_CLOUD_LINKS_STORAGE,
          JSON.stringify(signedCloudLinks),
        );
      }
    } catch {
      // Ignore storage quota / private mode restrictions
    }
  }, [signedCloudLinks]);

  useEffect(() => {
    const entries = Object.entries(signedCloudLinks);
    if (entries.length === 0) return;
    const now = Date.now();
    let nextExpiryDelay = Number.POSITIVE_INFINITY;
    let hasExpired = false;
    for (const [, link] of entries) {
      const remaining = link.expiresAtMs - 15_000 - now;
      if (remaining <= 0) {
        hasExpired = true;
      } else if (remaining < nextExpiryDelay) {
        nextExpiryDelay = remaining;
      }
    }
    if (hasExpired) {
      setSignedCloudLinks((prev) => {
        const curNow = Date.now();
        const next: typeof prev = {};
        for (const [id, link] of Object.entries(prev)) {
          if (link.expiresAtMs - curNow > 15_000) next[id] = link;
        }
        return next;
      });
      return;
    }
    if (!Number.isFinite(nextExpiryDelay)) return;
    const timer = window.setTimeout(() => {
      setSignedCloudLinks((prev) => {
        const curNow = Date.now();
        const next: typeof prev = {};
        for (const [id, link] of Object.entries(prev)) {
          if (link.expiresAtMs - curNow > 15_000) next[id] = link;
        }
        return next;
      });
    }, Math.max(500, nextExpiryDelay + 250));
    return () => window.clearTimeout(timer);
  }, [signedCloudLinks]);
  const [cloudLoggingIn, setCloudLoggingIn] = useState(false);
  const [cloudEtaSyncedAt, setCloudEtaSyncedAt] = useState<number>(() => Date.now());
  const [cloudEtaElapsedSec, setCloudEtaElapsedSec] = useState<number>(0);
  const cloudSeqRef = useRef(0);
  const cloudFocusRefreshRef = useRef(0);
  const cloudSseUnsubRef = useRef<(() => void) | null>(null);
  const cloudTrackedJobIdRef = useRef<string | null>(null);

  useEffect(() => {
    return () => {
      unsubRef.current?.();
      cloudSseUnsubRef.current?.();
    };
  }, []);

  useEffect(() => {
    if (!isDesktop) return;
    let cancelled = false;
    adapter.getDesktopStatus().then((st) => {
      if (cancelled || !st) return;
      setDesktopStatus(st);
      setEncoder(st.recommendedEncoder || "auto");
      setConcurrency(st.recommendedConcurrency || 2);
      setOutputDir(st.defaultOutputDir || "");
    });
    return () => {
      cancelled = true;
    };
  }, [adapter, isDesktop]);

  useEffect(() => {
    if (!ghToken) {
      setRepos([]);
      return;
    }
    let cancelled = false;
    listUserRepos(ghToken).then((list) => {
      if (cancelled) return;
      setRepos(list);
      const saved = localStorage.getItem(GH_REPO_STORAGE);
      if (!saved && list.length > 0) {
        const matched = list.find((r) => isPreferredB50RepoName(r.name));
        if (matched) setRepoName(matched.name);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [ghToken]);

  const runRepoAndWorkflowCheck = useCallback(
    async (
      tok: string,
      owner: string,
      targetRepo: string,
      opts?: { alsoRefreshRepos?: boolean; notifyResult?: boolean },
    ) => {
      if (!tok || !owner) {
        setAppInstall(null);
        setWorkflowCheck(null);
        return;
      }
      const seq = ++checkSeqRef.current;
      setCheckingInstall(true);
      try {
        const cleanRepo = targetRepo.trim() || "my-maimai-b50-video";
        const [inst, wf, fetchedRepos] = await Promise.all([
          checkAppInstallation(tok, owner, cleanRepo),
          checkRenderWorkflowExists(tok, owner, cleanRepo),
          opts?.alsoRefreshRepos ? listUserRepos(tok) : Promise.resolve(null),
        ]);
        if (seq !== checkSeqRef.current) return;

        setAppInstall(inst);
        setWorkflowCheck(wf);
        if (fetchedRepos) {
          setRepos(fetchedRepos);
        }

        const authOk =
          !inst.isAppToken ||
          (inst.installed && inst.repoAuthorized && inst.permissions.actions === "write");

        // Auto-pick a matching B50 authorized repo once only when no explicit saved repo is set
        if (
          inst.isAppToken &&
          inst.installed &&
          !inst.repoAuthorized &&
          inst.authorizedRepos.length > 0 &&
          !localStorage.getItem(GH_REPO_STORAGE)
        ) {
          const preferred = inst.authorizedRepos.find((n) => isPreferredB50RepoName(n));
          if (preferred && preferred !== cleanRepo) {
            setRepoName(preferred);
            return;
          }
        }

        if (opts?.notifyResult) {
          if (!authOk) {
            onNotify("尚未检测到该仓库的 App 授权，请点击「去授权」完成授权", "error");
          } else if (!wf.hasRenderWorkflow) {
            onNotify("该仓库缺少 render-b50.yml（非模板仓库），请换选或从模板创建", "error");
          } else {
            setManualGhStep(3);
            onNotify(`检测通过：${owner}/${cleanRepo} 已就绪`, "success");
          }
        }
      } finally {
        if (seq === checkSeqRef.current) {
          setCheckingInstall(false);
        }
      }
    },
    [onNotify],
  );

  useEffect(() => {
    if (!ghToken || !ghUser?.login) {
      setAppInstall(null);
      setWorkflowCheck(null);
      return;
    }
    const timer = window.setTimeout(() => {
      void runRepoAndWorkflowCheck(ghToken, ghUser.login, repoName);
    }, 350);
    return () => window.clearTimeout(timer);
  }, [ghToken, ghUser?.login, repoName, runRepoAndWorkflowCheck]);

  const sortedPickerRepos = useMemo(() => {
    const map = new Map<
      string,
      { name: string; isPrivate: boolean; createdAt?: string; createdMs: number }
    >();
    for (const r of repos) {
      const parsed = r.created_at ? Date.parse(r.created_at) : NaN;
      map.set(r.name.toLowerCase(), {
        name: r.name,
        isPrivate: Boolean(r.private),
        createdAt: r.created_at,
        createdMs: Number.isNaN(parsed) ? -1 : parsed,
      });
    }
    for (const name of appInstall?.authorizedRepos ?? []) {
      const k = name.toLowerCase();
      if (!map.has(k)) {
        map.set(k, { name, isPrivate: false, createdMs: -1 });
      }
    }
    const list = Array.from(map.values());
    list.sort((a, b) => {
      if (a.createdMs !== b.createdMs) return b.createdMs - a.createdMs;
      return a.name.localeCompare(b.name);
    });
    const q = repoSearch.trim().toLowerCase();
    return q ? list.filter((r) => r.name.toLowerCase().includes(q)) : list;
  }, [repos, appInstall?.authorizedRepos, repoSearch]);

  const handleRefreshRepoList = useCallback(async () => {
    if (!ghToken) return;
    setRefreshingRepos(true);
    try {
      const fetched = await listUserRepos(ghToken);
      setRepos(fetched);
      if (ghUser?.login) {
        void runRepoAndWorkflowCheck(ghToken, ghUser.login, repoName);
      }
    } finally {
      setRefreshingRepos(false);
    }
  }, [ghToken, ghUser?.login, repoName, runRepoAndWorkflowCheck]);

  const isLoggedIn = Boolean(ghToken && ghUser);
  const appAuthReady = Boolean(
    isLoggedIn &&
      appInstall !== null &&
      (!appInstall.isAppToken ||
        (appInstall.installed &&
          appInstall.repoAuthorized &&
          appInstall.permissions.actions === "write")),
  );
  const appManageUrl = appInstall?.installationId
    ? `https://github.com/settings/installations/${appInstall.installationId}`
    : GITHUB_APP_INSTALL_URL;
  const hasRenderWorkflow = Boolean(workflowCheck?.hasRenderWorkflow);
  const step1Done = isLoggedIn;
  const step2Done = Boolean(isLoggedIn && appAuthReady && hasRenderWorkflow);

  const activeRuns = useMemo(() => runs.filter((r) => isActiveRunStatus(r.status)), [runs]);
  const inactiveRuns = useMemo(() => runs.filter((r) => !isActiveRunStatus(r.status)), [runs]);
  const isRunActive = activeRuns.length > 0;
  const latestRelease = releases[0] ?? null;
  const latestMp4 = latestRelease?.assets.find((a) => a.name.endsWith(".mp4")) ?? null;

  const autoGhStep: GhStepNum = !step1Done ? 1 : !step2Done ? 2 : 3;
  const maxUnlockedGhStep: GhStepNum = !step1Done ? 1 : !step2Done ? 2 : 3;
  const activeGhStep: GhStepNum =
    manualGhStep !== null && manualGhStep <= maxUnlockedGhStep ? manualGhStep : autoGhStep;

  const refreshStatus = useCallback(async (tok: string, own: string, repo: string) => {
    const seq = ++statusSeqRef.current;
    const [rList, relList] = await Promise.all([
      listRecentRuns(tok, own, repo),
      listLatestReleases(tok, own, repo),
    ]);
    if (seq !== statusSeqRef.current) return;
    setRuns(rList);
    setReleases(relList);

    const active = rList.filter((r) => isActiveRunStatus(r.status));
    if (active.length > 0) {
      const jobEntries = await Promise.all(
        active.map(async (r) => {
          const summary = await listRunJobs(tok, own, repo, r.id).catch(() => null);
          return [r.id, summary] as const;
        }),
      );
      if (seq !== statusSeqRef.current) return;
      setRunJobsMap((prev) => {
        const next = { ...prev };
        for (const [id, summary] of jobEntries) {
          if (summary) next[id] = summary;
        }
        return next;
      });
    }
  }, []);

  // Auto-reload repo list + App auth + workflow check (+ runs/releases when ready) on tab return (throttled 2500ms)
  useEffect(() => {
    if (mode !== "github" || !isLoggedIn || !ghToken || !ghUser?.login) return;
    const triggerAutoReload = () => {
      const now = Date.now();
      if (now - lastFocusRefreshRef.current < 2500) return;
      lastFocusRefreshRef.current = now;
      void runRepoAndWorkflowCheck(ghToken, ghUser.login, repoName, { alsoRefreshRepos: true });
      if (step2Done) {
        void refreshStatus(ghToken, ghUser.login, repoName.trim() || "my-maimai-b50-video").catch(() => {});
      }
    };
    const onFocus = () => triggerAutoReload();
    const onVisibility = () => {
      if (document.visibilityState === "visible") triggerAutoReload();
    };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [mode, isLoggedIn, step2Done, ghToken, ghUser?.login, repoName, runRepoAndWorkflowCheck, refreshStatus]);

  // Auto-fetch recent runs & releases as soon as Step 2 is ready (recovers active & finished renders across reloads)
  useEffect(() => {
    if (!step2Done || !ghToken || !ghUser?.login || mode !== "github") return;
    trackedActiveRunIdsRef.current.clear();
    setRunJobsMap({});
    void refreshStatus(ghToken, ghUser.login, repoName.trim() || "my-maimai-b50-video").catch(() => {});
  }, [step2Done, ghToken, ghUser?.login, mode, repoName, refreshStatus]);

  // Clear post-trigger grace polling once a newly created run appears
  useEffect(() => {
    if (awaitingTriggerAt === null) return;
    const hasFreshRun = runs.some((r) => {
      const createdMs = Date.parse(r.created_at);
      return !Number.isNaN(createdMs) && createdMs >= awaitingTriggerAt - 10_000;
    });
    if (hasFreshRun) {
      setAwaitingTriggerAt(null);
    }
  }, [awaitingTriggerAt, runs]);

  // Detect active run(s) -> completed transitions, refresh releases, and notify via ToastBar
  useEffect(() => {
    for (const r of activeRuns) {
      trackedActiveRunIdsRef.current.add(r.id);
    }
    if (trackedActiveRunIdsRef.current.size === 0) return;
    const finishedRuns: GitHubRunInfo[] = [];
    for (const id of Array.from(trackedActiveRunIdsRef.current)) {
      const matched = runs.find((r) => r.id === id);
      if (matched && matched.status === "completed") {
        trackedActiveRunIdsRef.current.delete(id);
        finishedRuns.push(matched);
      }
    }
    if (finishedRuns.length === 0) return;

    const anySuccess = finishedRuns.some((r) => r.conclusion === "success");
    if (anySuccess) {
      if (ghToken && ghUser?.login) {
        void listLatestReleases(ghToken, ghUser.login, repoName.trim() || "my-maimai-b50-video")
          .then((relList) => setReleases(relList))
          .catch(() => {});
      }
      onNotify("云渲染已完成，可下载 MP4", "success");
    } else {
      const last = finishedRuns[0];
      const badge = getRunStatusBadge(last);
      onNotify(`云渲染结束（${badge.label}），请查看 Actions 日志`, "error");
    }
  }, [activeRuns, runs, ghToken, ghUser?.login, repoName, onNotify]);

  // Post-trigger grace polling (every 4s up to 30s) & active run polling (every 8s)
  useEffect(() => {
    if (!ghToken || !ghUser?.login || mode !== "github" || !step2Done) return;
    const targetRepo = repoName.trim() || "my-maimai-b50-video";

    if (awaitingTriggerAt !== null) {
      const id = window.setInterval(() => {
        if (Date.now() - awaitingTriggerAt >= 30_000) {
          setAwaitingTriggerAt(null);
          return;
        }
        void refreshStatus(ghToken, ghUser.login, targetRepo).catch(() => {});
      }, 4000);
      return () => window.clearInterval(id);
    }

    if (isRunActive) {
      const id = window.setInterval(() => {
        void refreshStatus(ghToken, ghUser.login, targetRepo).catch(() => {});
      }, 8000);
      return () => window.clearInterval(id);
    }
  }, [awaitingTriggerAt, isRunActive, step2Done, ghToken, ghUser?.login, mode, repoName, refreshStatus]);

  // === Cloud Render (Mac mini M4 Edge Node) ===
  const refreshCloudState = useCallback(
    async (tok: string, opts?: { notifyError?: boolean }) => {
      const seq = ++cloudSeqRef.current;
      setCloudRefreshing(true);
      try {
        const cleanTok = tok.trim();
        const statusPromise = adapter.getCloudStatus(cleanTok || undefined).catch(() => null);
        if (!cleanTok) {
          const st = await statusPromise;
          if (seq !== cloudSeqRef.current) return;
          if (st) setCloudStatus(st);
          setCloudUser(null);
          setCloudQuota(null);
          setCloudJobs([]);
          return;
        }

        const [st, meRes, jobsRes] = await Promise.all([
          statusPromise,
          adapter.getCloudMe(cleanTok).catch((err: Error & { status?: number }) => {
            if (err.status === 401) return { unauthorized: true as const };
            return null;
          }),
          adapter.listCloudJobs(cleanTok).catch((err: Error & { status?: number }) => {
            if (err.status === 401) return { unauthorized: true as const };
            return null;
          }),
        ]);
        if (seq !== cloudSeqRef.current) return;
        if (st) setCloudStatus(st);

        if (
          (meRes && "unauthorized" in meRes) ||
          (jobsRes && "unauthorized" in jobsRes)
        ) {
          onSetCloudToken?.("");
          setCloudUser(null);
          setCloudQuota(null);
          setCloudJobs([]);
          onNotify("云端渲染登录已失效，请重新登录 maimai score hub", "info");
          return;
        }

        if (meRes) {
          setCloudUser(meRes.user);
          setCloudQuota(meRes.quota);
        }
        if (Array.isArray(jobsRes)) {
          setCloudJobs(jobsRes);
          setCloudEtaSyncedAt(Date.now());
          setCloudEtaElapsedSec(0);
        }
      } catch (err) {
        if (opts?.notifyError) {
          onNotify((err as Error).message || String(err), "error");
        }
      } finally {
        if (seq === cloudSeqRef.current) {
          setCloudRefreshing(false);
        }
      }
    },
    [adapter, onNotify, onSetCloudToken],
  );

  useEffect(() => {
    if (mode !== "cloud") return;
    void refreshCloudState(cloudToken);
  }, [mode, cloudToken, refreshCloudState]);

  useEffect(() => {
    if (mode !== "cloud") return;
    const triggerRefresh = () => {
      const now = Date.now();
      if (now - cloudFocusRefreshRef.current < 2500) return;
      cloudFocusRefreshRef.current = now;
      void refreshCloudState(cloudToken);
    };
    const onFocus = () => triggerRefresh();
    const onVisibility = () => {
      if (document.visibilityState === "visible") triggerRefresh();
    };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [mode, cloudToken, refreshCloudState]);

  const activeCloudJob = useMemo(
    () =>
      cloudJobs.find(
        (j) => j.status === "queued" || j.status === "running" || j.status === "uploading",
      ) ?? null,
    [cloudJobs],
  );

  const completedCloudJobs = useMemo(
    () => cloudJobs.filter((j) => j.status === "completed"),
    [cloudJobs],
  );

  const recentEndedCloudJobs = useMemo(
    () => cloudJobs.filter((j) => j.status === "failed" || j.status === "cancelled").slice(0, 2),
    [cloudJobs],
  );

  const activeCloudJobId = activeCloudJob?.id ?? null;

  // Smooth 1s client-side countdown for active cloud job ETA (resynced on every SSE/fetch update)
  useEffect(() => {
    if (mode !== "cloud" || !activeCloudJobId) {
      setCloudEtaElapsedSec(0);
      return;
    }
    const id = window.setInterval(() => {
      const nextElapsed = Math.max(0, Math.floor((Date.now() - cloudEtaSyncedAt) / 1000));
      setCloudEtaElapsedSec((prev) => (prev === nextElapsed ? prev : nextElapsed));
    }, 500);
    return () => window.clearInterval(id);
  }, [mode, activeCloudJobId, cloudEtaSyncedAt]);

  // Live SSE subscription for the active Cloud Render job (auto-recovers across reloads / devices)
  useEffect(() => {
    cloudSseUnsubRef.current?.();
    cloudSseUnsubRef.current = null;
    if (mode !== "cloud" || !cloudToken.trim() || !activeCloudJobId) {
      return;
    }

    cloudTrackedJobIdRef.current = activeCloudJobId;
    const unsub = adapter.subscribeCloudJob(
      cloudToken.trim(),
      activeCloudJobId,
      (updated) => {
        setCloudEtaSyncedAt(Date.now());
        setCloudEtaElapsedSec(0);
        setCloudJobs((prev) => {
          const exists = prev.some((j) => j.id === updated.id);
          return exists
            ? prev.map((j) => (j.id === updated.id ? updated : j))
            : [updated, ...prev];
        });

        if (
          cloudTrackedJobIdRef.current === updated.id &&
          (updated.status === "completed" ||
            updated.status === "failed" ||
            updated.status === "cancelled")
        ) {
          cloudTrackedJobIdRef.current = null;
          if (updated.status === "completed") {
            onNotify("云端渲染已完成，可立即下载 MP4", "success");
          } else if (updated.status === "failed") {
            onNotify(updated.error || "云端渲染失败，请稍后重试", "error");
          } else {
            onNotify("已取消云端渲染任务", "info");
          }
          void refreshCloudState(cloudToken);
        }
      },
      (msg) => onNotify(msg, "info"),
    );
    cloudSseUnsubRef.current = unsub;
    return () => {
      unsub();
      if (cloudSseUnsubRef.current === unsub) {
        cloudSseUnsubRef.current = null;
      }
    };
  }, [mode, cloudToken, activeCloudJobId, adapter, onNotify, refreshCloudState]);

  const handleStartCloudMshLogin = async () => {
    setCloudLoggingIn(true);
    try {
      const loginMode = await startMshOAuthLogin("cloud");
      if (loginMode === "external") {
        setCloudLoggingIn(false);
        onNotify("已在默认浏览器中打开 maimai score hub 授权页，完成后将自动同步", "info");
      }
    } catch (err) {
      setCloudLoggingIn(false);
      onNotify((err as Error).message || String(err), "error");
    }
  };

  const handleLogoutCloud = async () => {
    const tok = cloudToken.trim();
    cloudSseUnsubRef.current?.();
    cloudSseUnsubRef.current = null;
    cloudTrackedJobIdRef.current = null;
    onSetCloudToken?.("");
    setCloudUser(null);
    setCloudQuota(null);
    setCloudJobs([]);
    await adapter.logoutCloudSession(tok);
    onNotify("已退出 maimai score hub 登录", "info");
  };

  const handleStartCloudRender = async () => {
    const tok = cloudToken.trim();
    if (!tok || !cloudUser) {
      onNotify("请先登录 maimai score hub", "error");
      return;
    }
    setCloudSubmitting(true);
    try {
      let skinZipBase64: string | undefined;
      if (customSkinZip) {
        onNotify(`正在打包皮肤 ${customSkinZip.name}...`, "info");
        skinZipBase64 = await blobToBase64(customSkinZip.blob);
      }
      const job = await adapter.startCloudRender(tok, {
        b50: data,
        skinZipBase64,
        resolution: settings.height <= 720 ? "720p" : "1080p",
        fps: settings.fps <= 30 ? 30 : 60,
      });
      setCloudJobs((prev) => [job, ...prev.filter((j) => j.id !== job.id)]);
      setCloudEtaSyncedAt(Date.now());
      setCloudEtaElapsedSec(0);
      onNotify("已提交云端渲染任务", "success");
      void refreshCloudState(tok);
    } catch (err) {
      onNotify((err as Error).message || String(err), "error");
    } finally {
      setCloudSubmitting(false);
    }
  };

  const handleCancelCloudJob = async (jobId: string) => {
    const tok = cloudToken.trim();
    if (!tok) return;
    setCloudCancellingId(jobId);
    try {
      const updated = await adapter.cancelCloudJob(tok, jobId);
      if (updated) {
        setCloudJobs((prev) => prev.map((j) => (j.id === updated.id ? updated : j)));
      }
      onNotify("已提交取消请求", "info");
      void refreshCloudState(tok);
    } catch (err) {
      onNotify((err as Error).message || String(err), "error");
    } finally {
      setCloudCancellingId(null);
    }
  };

  const triggerAttachmentDownload = (url: string) => {
    // export-cdn responds with Content-Disposition: attachment; top-level
    // navigation avoids Safari's async target="_blank" popup blocker without
    // unloading the SPA.
    window.location.assign(url);
  };

  const handleCopyCloudLink = async (url: string) => {
    const copied = await copyTextToClipboard(url);
    if (copied) {
      onNotify(
        inAppBrowser
          ? "已复制 30 分钟下载链接，请粘贴到 Safari 或系统浏览器打开下载"
          : "已复制下载链接（30 分钟内有效，仅限当前网络 IP）",
        "success",
      );
    } else {
      onNotify("自动复制受限，请长按下方链接输入框全选复制", "error");
    }
  };

  const handleDownloadCloudMp4 = async (job: CloudJobView) => {
    const cached = signedCloudLinks[job.id];
    if (cached && cached.expiresAtMs - Date.now() > 15_000) {
      if (inAppBrowser) {
        setExpandedLinkJobIds((prev) => ({ ...prev, [job.id]: true }));
        await handleCopyCloudLink(cached.url);
        return;
      }
      triggerAttachmentDownload(cached.url);
      onNotify("已复用有效下载链接重新开始下载（不重复扣次）", "success");
      return;
    }

    const tok = cloudToken.trim();
    if (!tok) return;
    setCloudDownloadingId(job.id);
    try {
      const res = await adapter.requestCloudDownloadUrl(tok, job.id);
      const effectiveInApp = res.inAppBrowser ?? inAppBrowser;
      if (res.inAppBrowser && res.inAppBrowser !== inAppBrowser) {
        setInAppBrowser(res.inAppBrowser);
      }
      const parsedExp = res.expiresAt ? Date.parse(res.expiresAt) : Number.NaN;
      const expiresAtMs = Number.isFinite(parsedExp)
        ? parsedExp
        : Date.now() + 30 * 60 * 1000;
      const filename = job.outputFilename || "b50.mp4";
      setSignedCloudLinks((prev) => ({
        ...prev,
        [job.id]: { url: res.url, expiresAtMs, filename },
      }));
      setCloudJobs((prev) =>
        prev.map((j) =>
          j.id === job.id
            ? {
                ...j,
                remainingDownloads: res.remainingDownloads,
                downloadCount: res.downloadCount ?? (res.reused ? j.downloadCount : j.downloadCount + 1),
              }
            : j,
        ),
      );

      if (effectiveInApp) {
        setExpandedLinkJobIds((prev) => ({ ...prev, [job.id]: true }));
        const copied = await copyTextToClipboard(res.url);
        const appLabel = effectiveInApp === "wechat" ? "微信" : "QQ";
        onNotify(
          copied
            ? `检测到${appLabel}内置浏览器，已复制 30 分钟下载链接，请粘贴到系统浏览器下载`
            : `检测到${appLabel}内置浏览器，请点击下方「复制链接」后粘贴到系统浏览器下载`,
          "success",
        );
        return;
      }

      triggerAttachmentDownload(res.url);
      onNotify(
        res.reused
          ? "已复用 30 分钟内有效下载链接（不重复扣次），如未自动开始可点击下方直链"
          : "已开始下载（如未自动开始，可点击下方直链或复制链接，30 分钟内有效）",
        "success",
      );
    } catch (err) {
      onNotify((err as Error).message || String(err), "error");
    } finally {
      setCloudDownloadingId(null);
    }
  };

  const downloadJson = () => {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `b50-${data.user.username || data.user.displayName || "export"}.json`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify("已下载 b50.json 配置文件", "success");
  };

  // === Desktop Local Render ===
  const handleStartLocalRender = async () => {
    setLocalBusy(true);
    unsubRef.current?.();
    try {
      let skinZipBase64: string | undefined;
      if (customSkinZip) {
        onNotify(`正在打包皮肤 ${customSkinZip.name}...`, "info");
        skinZipBase64 = await blobToBase64(customSkinZip.blob);
      }
      const startRes = await adapter.startLocalRender({
        b50: data,
        skinZipBase64,
        encoder,
        concurrency,
        outputDir: outputDir.trim() || undefined,
      });

      setLocalJob({
        jobId: startRes.jobId,
        status: "running",
        phase: "intro",
        completedSteps: 0,
        totalSteps: startRes.totalSteps,
        percent: 0,
        currentTask: "初始化渲染流水线...",
        encoder: startRes.encoder,
        concurrency: startRes.concurrency,
        startedAt: new Date().toISOString(),
        outputDir: startRes.outputDir,
        outputPath: startRes.outputPath,
      });

      unsubRef.current = adapter.subscribeLocalRender(
        startRes.jobId,
        (st) => {
          setLocalJob(st);
          if (st.status === "completed") {
            setLocalBusy(false);
            onNotify(`本地渲染完成：${st.outputPath}`, "success");
          } else if (st.status === "failed") {
            setLocalBusy(false);
            onNotify(st.error || "本地渲染失败，请查看日志", "error");
          } else if (st.status === "cancelled") {
            setLocalBusy(false);
            onNotify("已取消本地渲染任务", "info");
          }
        },
        (msg) => onNotify(msg, "info"),
      );
    } catch (err) {
      setLocalBusy(false);
      onNotify((err as Error).message || String(err), "error");
    }
  };

  const handleCancelLocalRender = async () => {
    if (!localJob || localJob.status !== "running") return;
    await adapter.cancelLocalRender(localJob.jobId).catch(() => {});
  };

  const handleOpenOutputFolder = async () => {
    try {
      await adapter.openLocalFolder(localJob?.outputPath || outputDir || desktopStatus?.defaultOutputDir);
    } catch (err) {
      onNotify((err as Error).message || String(err), "error");
    }
  };

  // === GitHub OAuth & Actions ===
  const handleStartGitHubOAuth = async () => {
    const nonce =
      typeof crypto !== "undefined" && crypto.randomUUID
        ? crypto.randomUUID().replace(/-/g, "")
        : `${Date.now()}${Math.random().toString(36).slice(2)}`;

    if (adapter.kind === "desktop") {
      const localPort = window.location.port || "9075";
      const state = `desktop.${localPort}.${nonce}`;
      const redirectUri = "https://b50.bakapiano.com/";
      sessionStorage.setItem(GH_OAUTH_STATE_KEY, state);
      sessionStorage.setItem(GH_OAUTH_OPEN_EXPORT_KEY, "1");
      try {
        await launchDesktopSystemBrowserOAuth({
          provider: "github",
          state,
          authorizeUrl: buildGitHubOAuthUrl(redirectUri, state),
          redirectUri,
          localApiBase: adapter.localApiBaseUrl,
        });
        onNotify("已在默认浏览器中打开 GitHub 登录页，完成后将自动同步回桌面端", "info");
      } catch (err) {
        onNotify((err as Error).message || String(err), "error");
      }
      return;
    }

    const state = nonce;
    sessionStorage.setItem(GH_OAUTH_STATE_KEY, state);
    sessionStorage.setItem(GH_OAUTH_OPEN_EXPORT_KEY, "1");
    const redirectUri = adapter.getOAuthRedirectUri();
    window.location.href = buildGitHubOAuthUrl(redirectUri, state);
  };

  const handleApplyManualPat = async () => {
    const tok = manualPat.trim();
    if (!tok) return;
    setBusy(true);
    try {
      const user = await getGitHubUser(tok);
      localStorage.setItem(GH_TOKEN_STORAGE, tok);
      onSetGhAuth(tok, user);
      setManualPat("");
      setShowStep1Pat(false);
      setManualGhStep(null);
      onNotify(`已连接 GitHub @${user.login}`, "success");
    } catch (err) {
      onNotify((err as Error).message || String(err), "error");
    } finally {
      setBusy(false);
    }
  };

  const handleLogoutGitHub = () => {
    localStorage.removeItem(GH_TOKEN_STORAGE);
    onSetGhAuth("", null);
    setRepos([]);
    setRuns([]);
    setRunJobsMap({});
    setReleases([]);
    setAppInstall(null);
    setWorkflowCheck(null);
    setAwaitingTriggerAt(null);
    trackedActiveRunIdsRef.current.clear();
    setManualGhStep(null);
    onNotify("已退出 GitHub 登录", "info");
  };

  const prepareDataWithUploadedSkin = async (): Promise<B50Data> => {
    if (!customSkinZip) return data;
    onNotify(`正在上传皮肤 ${customSkinZip.name}...`, "info");
    const skinRes = await adapter.uploadSkinZip(customSkinZip.blob, customSkinZip.name);
    return {
      ...data,
      skin: {
        id: customSkinZip.skinId,
        url: skinRes.url,
      },
    } as B50Data;
  };

  const handleCloudRender = async () => {
    const activeToken = ghToken.trim();
    if (!activeToken) {
      onNotify("请先登录 GitHub", "error");
      return;
    }
    const targetRepo = repoName.trim() || "my-maimai-b50-video";
    setBusy(true);
    try {
      localStorage.setItem(GH_REPO_STORAGE, targetRepo);
      const user = ghUser ?? (await getGitHubUser(activeToken));
      if (!ghUser) onSetGhAuth(activeToken, user);

      const finalData = await prepareDataWithUploadedSkin();
      await ensureRepoFromTemplate(activeToken, user.login, targetRepo, false);

      onNotify("正在上传 24h 配置快照...", "info");
      const snap = await adapter.uploadSnapshot(finalData);
      await triggerWorkflowDispatch(activeToken, user.login, targetRepo, {
        b50_url: snap.url,
        resolution: finalData.settings.height <= 720 ? "720p" : "1080p",
        fps: finalData.settings.fps <= 30 ? "30" : "60",
        clip_duration: String(finalData.settings.clipDurationSec || 12),
        hi_speed: String(finalData.settings.hiSpeed || 7.0),
      });
      onNotify("已触发 GitHub Actions 并行渲染", "success");

      setAwaitingTriggerAt(Date.now());
      setManualGhStep(3);
      await new Promise((r) => setTimeout(r, 1500));
      await refreshStatus(activeToken, user.login, targetRepo);
    } catch (err) {
      onNotify((err as Error).message || String(err), "error");
    } finally {
      setBusy(false);
    }
  };

  const handleCheckRuns = async () => {
    if (!ghToken.trim()) return;
    setRefreshingRuns(true);
    try {
      const user = ghUser ?? (await getGitHubUser(ghToken.trim()));
      if (!ghUser) onSetGhAuth(ghToken.trim(), user);
      await refreshStatus(ghToken.trim(), user.login, repoName.trim() || "my-maimai-b50-video");
      onNotify("已刷新渲染进度", "info");
    } catch (err) {
      onNotify((err as Error).message || String(err), "error");
    } finally {
      setRefreshingRuns(false);
    }
  };

  const showLocalSpecsAndFooter = mode === "local" && isDesktop;
  const localStartDisabled =
    localBusy || (desktopStatus !== null && !desktopStatus.ffmpegAvailable);
  const resLabel: "1080p" | "720p" = settings.height <= 720 ? "720p" : "1080p";
  const cleanRepoDisplay = repoName.trim() || "my-maimai-b50-video";

  const visibleSongCount = useMemo(() => {
    const all = [...(data.b35 ?? []), ...(data.b15 ?? [])];
    return all.filter((e) => !e.hidden).length;
  }, [data.b35, data.b15]);

  const preSubmitCloudEta = useMemo(() => {
    if (!cloudStatus || cloudStatus.onlineWorkers === 0 || !cloudStatus.egressAvailable) {
      return null;
    }
    const factor = getPixelRateFactor(resLabel, settings.fps);
    const secPerSong = cloudStatus.secPerSong1080p60 ?? 4.5;
    const overhead = cloudStatus.fixedOverheadSec ?? 12;
    const renderSec = Math.max(1, Math.round(visibleSongCount * secPerSong * factor + overhead));
    const waitSec = Math.max(0, Math.round(cloudStatus.estimatedQueueWaitSec ?? 0));
    return {
      songCount: visibleSongCount,
      waitSec,
      renderSec,
      totalSec: waitSec + renderSec,
    };
  }, [cloudStatus, resLabel, settings.fps, visibleSongCount]);

  const activeCloudEta = useMemo(() => {
    if (!activeCloudJob) return null;
    const elapsedSec = cloudEtaElapsedSec;
    if (activeCloudJob.status === "queued") {
      const waitSec =
        activeCloudJob.estimatedWaitSec != null
          ? Math.max(0, Math.round(activeCloudJob.estimatedWaitSec) - elapsedSec)
          : null;
      const renderSec =
        activeCloudJob.estimatedRenderSec != null
          ? Math.max(0, Math.round(activeCloudJob.estimatedRenderSec))
          : null;
      const totalSec =
        waitSec != null && renderSec != null
          ? waitSec + renderSec
          : activeCloudJob.estimatedTotalSec != null
            ? Math.max(0, Math.round(activeCloudJob.estimatedTotalSec) - elapsedSec)
            : null;
      return { waitSec, renderSec, totalSec, remainingSec: null as number | null };
    }
    const baseRemaining = activeCloudJob.estimatedRenderSec ?? activeCloudJob.estimatedTotalSec;
    const remainingSec =
      baseRemaining != null ? Math.max(0, Math.round(baseRemaining) - elapsedSec) : null;
    return { waitSec: 0, renderSec: remainingSec, totalSec: remainingSec, remainingSec };
  }, [activeCloudJob, cloudEtaElapsedSec]);

  const ghSteps: Array<{
    num: GhStepNum;
    title: string;
    done: boolean;
    summary: string;
  }> = [
    {
      num: 1,
      title: "登录 GitHub",
      done: step1Done,
      summary: ghOAuthLoading
        ? "登录中..."
        : isLoggedIn && ghUser
          ? `@${ghUser.login}`
          : "未登录",
    },
    {
      num: 2,
      title: "准备仓库",
      done: step2Done,
      summary: checkingInstall
        ? "检测中..."
        : step2Done && ghUser
          ? `${ghUser.login}/${cleanRepoDisplay}`
          : appAuthReady && workflowCheck && !workflowCheck.hasRenderWorkflow
            ? "缺少 render-b50.yml"
            : "从模板创建并授权 App",
    },
    {
      num: 3,
      title: "开始渲染",
      done: Boolean(step2Done && !isRunActive && latestMp4),
      summary: isRunActive
        ? "渲染进行中"
        : latestMp4
          ? "最新成品可下载"
          : `${resLabel} ${settings.fps}fps`,
    },
  ];

  return (
    <div
      data-testid="export-page"
      className="flex h-dvh w-screen flex-col overflow-hidden bg-background text-foreground"
    >
      {/* Top Studio Header */}
      <header className="flex h-12 shrink-0 items-center justify-between gap-3 border-b border-border bg-card px-3 sm:px-4">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            data-testid="export-back-to-editor-btn"
            onClick={onBackToEditor}
            className="inline-flex shrink-0 items-center gap-1 rounded-[5px] border border-border bg-background px-2.5 py-1 text-xs font-medium text-foreground hover:bg-secondary transition-colors cursor-pointer"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
            <span>返回</span>
          </button>
          <span className="h-4 w-px shrink-0 bg-border" />
          <div className="inline-flex items-center gap-2 min-w-0" data-testid="export-header-brand">
            <img
              src={`${import.meta.env.BASE_URL}favicon.webp`}
              alt="maimai score hub"
              className="h-6 w-6 shrink-0 rounded-md object-cover"
            />
            <span className="truncate text-sm font-semibold text-foreground">
              B50 Studio - 导出视频
            </span>
          </div>
        </div>

        <Button
          variant="ghost"
          size="icon"
          onClick={onToggleUiTheme}
          title={uiTheme === "dark" ? "切换至清爽亮色模式" : "切换至炭黑专业模式"}
          data-testid="theme-toggle-btn"
        >
          {uiTheme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
        </Button>
      </header>

      {/* Centered Single-Column Studio Panel */}
      <main className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden">
        <div className="mx-auto flex w-full max-w-[520px] flex-col items-stretch px-3 py-4 sm:px-0 sm:py-8">
          <div
            data-testid="export-panel-card"
            className="flex w-full flex-col overflow-hidden rounded-lg border border-border bg-card shadow-xs"
          >
            {/* 3-Tab Equal-Width Segmented Mode Bar */}
            <div className="border-b border-border p-2.5 sm:p-3">
              <div
                data-testid="export-mode-tabs"
                className="grid grid-cols-3 gap-1 rounded-md border border-border bg-background p-1"
              >
                {(
                  [
                    { id: "local", label: "本地渲染", Icon: Monitor },
                    { id: "github", label: "GitHub", Icon: Github },
                    { id: "cloud", label: "云端渲染", Icon: Cloud },
                  ] as const
                ).map(({ id, label, Icon }) => {
                  const active = mode === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      data-testid={`export-tab-${id}`}
                      data-active={active}
                      onClick={() => setMode(id)}
                      className={`flex h-8 min-w-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-[4px] px-2 text-xs font-medium transition-colors cursor-pointer ${
                        active
                          ? "bg-primary text-primary-foreground"
                          : "text-muted-foreground hover:bg-accent hover:text-foreground"
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5 shrink-0" />
                      <span>{label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Panel Body */}
            <div className="divide-y divide-border">
              {/* TAB 1: Local Render */}
              {mode === "local" && (
                <section data-testid="export-section-local" className="space-y-3 p-4">
                  {isDesktop ? (
                    <>
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                        <Cpu className="h-3.5 w-3.5 text-muted-foreground" />
                        <span>本机硬件</span>
                      </div>

                      <div className="grid grid-cols-3 gap-2">
                        <div className="col-span-2 space-y-1">
                          <label className="text-[11px] text-muted-foreground">编码器</label>
                          <Select value={encoder} disabled={localBusy} onValueChange={setEncoder}>
                            <SelectTrigger className="h-8 text-xs" data-testid="local-encoder-select">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="auto">自动选择（优先硬编）</SelectItem>
                              {(desktopStatus?.encoderDetails ?? []).map((enc) => (
                                <SelectItem key={enc.id} value={enc.id} disabled={!enc.available}>
                                  {enc.label} {enc.hardware ? "(硬编)" : "(软编)"}
                                  {!enc.available ? " [不可用]" : ""}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                        <div className="space-y-1">
                          <label className="text-[11px] text-muted-foreground">并行数</label>
                          <Input
                            type="number"
                            min={1}
                            max={Math.max(8, desktopStatus?.cpuCores ?? 8)}
                            disabled={localBusy}
                            value={concurrency}
                            onChange={(e) => setConcurrency(Math.max(1, Number(e.target.value) || 1))}
                            className="h-8 font-mono text-xs"
                          />
                        </div>
                      </div>

                      <div className="space-y-1">
                        <label className="text-[11px] text-muted-foreground">输出目录</label>
                        <div className="flex gap-1.5">
                          <Input
                            disabled={localBusy}
                            placeholder={desktopStatus?.defaultOutputDir || "默认输出目录"}
                            value={outputDir}
                            onChange={(e) => setOutputDir(e.target.value)}
                            className="h-8 flex-1 min-w-0 font-mono text-xs"
                          />
                          <button
                            type="button"
                            data-testid="local-open-folder-btn"
                            onClick={handleOpenOutputFolder}
                            title="打开输出文件夹"
                            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[5px] border border-border bg-background text-foreground hover:bg-secondary transition-colors cursor-pointer"
                          >
                            <FolderOpen className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>

                      {localJob && (
                        <div className="space-y-2 rounded-md border border-border bg-background p-3">
                          <div className="flex items-center justify-between text-xs">
                            <span className="truncate font-medium text-foreground">
                              {localJob.phase} ({localJob.completedSteps}/{localJob.totalSteps})
                            </span>
                            <span className="font-mono font-semibold text-foreground">
                              {Math.round(localJob.percent)}%
                            </span>
                          </div>
                          <div className="h-1.5 overflow-hidden rounded-full bg-secondary">
                            <div
                              className="h-full bg-primary transition-all duration-300"
                              style={{ width: `${Math.max(0, Math.min(100, localJob.percent))}%` }}
                            />
                          </div>
                          <div className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
                            <span className="truncate">{localJob.currentTask}</span>
                            {localJob.elapsedSec != null && (
                              <span className="shrink-0 font-mono">{localJob.elapsedSec.toFixed(1)}s</span>
                            )}
                          </div>
                          {localJob.logs && localJob.logs.length > 0 && (
                            <pre className="max-h-24 overflow-y-auto rounded border border-border bg-card p-2 font-mono text-[10px] text-muted-foreground whitespace-pre-wrap break-all">
                              {localJob.logs.slice(-5).join("\n")}
                            </pre>
                          )}
                        </div>
                      )}
                    </>
                  ) : (
                    <div data-testid="local-web-guide" className="space-y-3">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                          <Monitor className="h-3.5 w-3.5 text-muted-foreground" />
                          <span>桌面端本地渲染</span>
                        </div>
                        <span className="rounded-[4px] bg-secondary px-1.5 py-0.5 text-[11px] text-muted-foreground">
                          Windows
                        </span>
                      </div>
                      <p className="text-xs leading-relaxed text-muted-foreground">
                        下载桌面端即可直接调用本机显卡高速出片，下载配置文件后在桌面端导入即可无缝衔接。
                      </p>
                      <div className="grid grid-cols-2 gap-2">
                        <a
                          href={DESKTOP_SETUP_EXE_URL}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex h-8 items-center justify-center gap-1.5 rounded-[5px] bg-primary px-3 text-xs font-medium text-primary-foreground hover:opacity-90 transition-opacity"
                        >
                          <Download className="h-3.5 w-3.5" />
                          <span>安装版 (.exe)</span>
                        </a>
                        <a
                          href={DESKTOP_PORTABLE_ZIP_URL}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex h-8 items-center justify-center gap-1.5 rounded-[5px] border border-border bg-background px-3 text-xs font-medium text-foreground hover:bg-secondary transition-colors"
                        >
                          <Download className="h-3.5 w-3.5" />
                          <span>便携版 (.zip)</span>
                        </a>
                      </div>
                      <div className="flex items-center justify-end">
                        <a
                          href={DESKTOP_GITHUB_RELEASES_URL}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-[11px] text-muted-foreground hover:text-foreground transition-colors"
                        >
                          <span>GitHub Releases 备用下载</span>
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      </div>
                    </div>
                  )}
                </section>
              )}

              {/* TAB 2: GitHub Actions — Style A Vertical Collapsible 4-Step Stepper */}
              {mode === "github" && (
                <section data-testid="export-section-github" className="p-4">
                  <div className="space-y-0" data-testid="gh-stepper-accordion">
                    {ghSteps.map((step, idx) => {
                      const active = activeGhStep === step.num;
                      const locked = step.num > maxUnlockedGhStep;
                      const isLast = idx === ghSteps.length - 1;

                      return (
                        <div
                          key={step.num}
                          data-testid={`gh-step-${step.num}`}
                          data-active={active}
                          data-done={step.done}
                          className="flex gap-3"
                        >
                          {/* Step Circle + Vertical Connector */}
                          <div className="flex flex-col items-center">
                            {step.done && !active ? (
                              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                                <Check className="h-3.5 w-3.5" />
                              </span>
                            ) : active ? (
                              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-semibold tabular-nums text-primary-foreground">
                                {step.num}
                              </span>
                            ) : (
                              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-border text-xs font-medium tabular-nums text-muted-foreground">
                                {step.num}
                              </span>
                            )}
                            {!isLast && (
                              <div
                                className={`my-1 min-h-[14px] w-px flex-1 ${
                                  step.done ? "bg-emerald-500/50" : "bg-border"
                                }`}
                              />
                            )}
                          </div>

                          {/* Step Header + Collapsible Body */}
                          <div className={`min-w-0 flex-1 ${isLast ? "" : "pb-3.5"}`}>
                            <button
                              type="button"
                              data-testid={`gh-step-header-${step.num}`}
                              disabled={locked}
                              onClick={() => {
                                if (!locked) setManualGhStep(step.num);
                              }}
                              className={`flex w-full items-center justify-between gap-2 rounded py-0.5 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 ${
                                locked ? "opacity-45 cursor-not-allowed" : "cursor-pointer"
                              }`}
                            >
                              <span
                                className={`text-xs font-semibold ${
                                  active ? "text-foreground" : "text-muted-foreground"
                                }`}
                              >
                                {step.title}
                              </span>
                              {step.num === 3 && (isRunActive || awaitingTriggerAt !== null) ? (
                                <span
                                  data-testid="gh-step3-active-pill"
                                  className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-sky-500/40 bg-sky-500/15 px-2 py-0.5 text-[11px] font-medium text-sky-600 dark:text-sky-400"
                                >
                                  <span className="h-1.5 w-1.5 rounded-full bg-sky-500 animate-pulse" />
                                  <span>渲染进行中</span>
                                </span>
                              ) : !active && step.num === 3 && latestMp4 ? (
                                <span
                                  data-testid="gh-step3-release-pill"
                                  className="inline-flex shrink-0 items-center rounded-full border border-emerald-500/35 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-600 dark:text-emerald-400"
                                >
                                  最新成品可下载
                                </span>
                              ) : !active ? (
                                <span
                                  className={`truncate text-xs ${
                                    step.done
                                      ? "text-emerald-600 dark:text-emerald-400"
                                      : "text-muted-foreground"
                                  }`}
                                >
                                  {step.summary}
                                </span>
                              ) : null}
                            </button>

                            {/* STEP 1 BODY: Login GitHub */}
                            {active && step.num === 1 && (
                              <div className="mt-2.5 space-y-2.5" data-testid="gh-step-body-1">
                                <div
                                  data-testid="gh-account-card"
                                  className="rounded-lg border border-border bg-background/70 p-3"
                                >
                                  {ghOAuthLoading ? (
                                    <div className="flex items-center gap-2.5 text-xs text-muted-foreground">
                                      <Loader2 className="h-4 w-4 animate-spin text-foreground" />
                                      <span>正在登录 GitHub...</span>
                                    </div>
                                  ) : isLoggedIn && ghUser ? (
                                    <div className="flex items-center justify-between gap-3">
                                      <div className="flex items-center gap-2.5 min-w-0">
                                        <img
                                          src={ghUser.avatar_url}
                                          alt={ghUser.login}
                                          data-testid="gh-user-avatar"
                                          className="h-9 w-9 shrink-0 rounded-full border border-border bg-secondary object-cover"
                                        />
                                        <div className="min-w-0">
                                          <div className="truncate text-xs font-semibold text-foreground">
                                            @{ghUser.login}
                                          </div>
                                          <div className="text-[11px] text-emerald-600 dark:text-emerald-400">
                                            已连接 GitHub 账号
                                          </div>
                                        </div>
                                      </div>
                                      <Button
                                        key="gh-logout"
                                        variant="secondary"
                                        size="sm"
                                        className="h-7 shrink-0 px-2.5 text-xs"
                                        onClick={handleLogoutGitHub}
                                      >
                                        退出登录
                                      </Button>
                                    </div>
                                  ) : (
                                    <div className="space-y-2.5">
                                      <p className="text-xs leading-relaxed text-muted-foreground">
                                        使用你自己的 GitHub Actions 免费算力并行渲染，生成后直接下载成品 MP4。
                                      </p>
                                      <Button
                                        key="gh-login"
                                        variant="default"
                                        size="sm"
                                        className="h-9 w-full justify-center text-xs font-semibold"
                                        data-testid="gh-oauth-login-btn"
                                        onClick={handleStartGitHubOAuth}
                                      >
                                        <Github className="h-4 w-4" />
                                        <span>使用 GitHub 登录</span>
                                      </Button>
                                      <div className="flex justify-end">
                                        <button
                                          type="button"
                                          onClick={() => setShowStep1Pat((v) => !v)}
                                          className="text-[11px] text-muted-foreground hover:text-foreground cursor-pointer"
                                        >
                                          {showStep1Pat ? "收起 PAT 输入" : "使用 PAT 登录"}
                                        </button>
                                      </div>
                                      {showStep1Pat && (
                                        <div className="flex gap-1.5 pt-0.5">
                                          <Input
                                            type="password"
                                            value={manualPat}
                                            onChange={(e) => setManualPat(e.target.value)}
                                            placeholder="ghp_... / github_pat_..."
                                            className="h-8 flex-1 font-mono text-xs"
                                          />
                                          <Button
                                            variant="secondary"
                                            size="sm"
                                            className="h-8"
                                            disabled={busy || !manualPat.trim()}
                                            onClick={handleApplyManualPat}
                                          >
                                            连接
                                          </Button>
                                        </div>
                                      )}
                                    </div>
                                  )}
                                </div>
                              </div>
                            )}

                            {/* STEP 2 BODY: S3 Side-by-Side Dual Control Bar + Compact Status Strip */}
                            {active && step.num === 2 && (
                              <div className="mt-2.5" data-testid="gh-step-body-2">
                                <p
                                  data-testid="gh-step2-guide-text"
                                  className="mb-2.5 text-xs leading-relaxed text-muted-foreground"
                                >
                                  首次使用请先点击「模板新建」从模板创建个人渲染仓库，再安装并授权 GitHub App 访问该仓库（后续复用同一仓库无需重复操作）。
                                </p>
                                <div className="flex items-center gap-2">
                                  <button
                                    type="button"
                                    data-testid="gh-open-repo-picker-btn"
                                    onClick={() => {
                                      setRepoSearch("");
                                      setRepoPickerOpen(true);
                                    }}
                                    className="flex h-9 min-w-0 flex-1 items-center justify-between gap-2 rounded-lg border border-border bg-card px-3 hover:bg-secondary transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
                                  >
                                    <span className="flex min-w-0 items-center gap-2">
                                      <Github className="h-4 w-4 shrink-0 text-muted-foreground" />
                                      <span className="truncate font-mono text-xs font-medium text-foreground">
                                        {repoName.trim() || "请选择仓库"}
                                      </span>
                                    </span>
                                    <ChevronDown className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                                  </button>

                                  <a
                                    href={buildTemplateCreateUrl(repoName)}
                                    target="_blank"
                                    rel="noreferrer"
                                    data-testid="gh-create-template-link"
                                    className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border border-border bg-card px-3 text-xs font-medium text-foreground hover:bg-secondary transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
                                  >
                                    <Plus className="h-3.5 w-3.5 shrink-0" />
                                    <span>模板新建</span>
                                    <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                                  </a>
                                </div>

                                <div
                                  data-testid="gh-step2-status-bar"
                                  className="mt-2 divide-y divide-border rounded-lg border border-border bg-secondary/50"
                                >
                                  {/* Row 1: GitHub App Authorization */}
                                  <div
                                    data-testid="gh-status-row-auth"
                                    className="flex items-center justify-between gap-2 px-3 py-2 text-xs"
                                  >
                                    <div className="flex min-w-0 items-center gap-2">
                                      {checkingInstall ? (
                                        <>
                                          <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-muted-foreground" />
                                          <span className="truncate text-muted-foreground">
                                            正在检测 GitHub App 授权...
                                          </span>
                                        </>
                                      ) : appAuthReady ? (
                                        <>
                                          <Check className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                                          <span
                                            data-testid="gh-auth-ok-badge"
                                            className="truncate font-medium text-emerald-600 dark:text-emerald-400"
                                          >
                                            GitHub App 授权：已授权
                                          </span>
                                        </>
                                      ) : (
                                        <>
                                          <span className="h-2 w-2 shrink-0 rounded-full bg-amber-500" />
                                          <span
                                            data-testid="gh-needs-auth-text"
                                            className="truncate font-medium text-amber-600 dark:text-amber-400"
                                          >
                                            GitHub App 授权：未授权
                                          </span>
                                        </>
                                      )}
                                    </div>

                                    {!appAuthReady && (
                                      <div className="flex shrink-0 items-center gap-1.5">
                                        <button
                                          type="button"
                                          data-testid="gh-auth-row-refresh-btn"
                                          disabled={checkingInstall || !ghUser}
                                          title="刷新授权状态"
                                          aria-label="刷新授权状态"
                                          onClick={() =>
                                            ghUser &&
                                            void runRepoAndWorkflowCheck(
                                              ghToken,
                                              ghUser.login,
                                              repoName,
                                              { alsoRefreshRepos: true, notifyResult: true },
                                            )
                                          }
                                          className="inline-flex h-6 w-6 items-center justify-center rounded-md border border-border bg-card text-muted-foreground hover:bg-secondary hover:text-foreground disabled:opacity-45 cursor-pointer transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
                                        >
                                          <RefreshCw
                                            className={`h-3 w-3 ${checkingInstall ? "animate-spin" : ""}`}
                                          />
                                        </button>
                                        {!checkingInstall && (
                                          <a
                                            href={appManageUrl}
                                            target="_blank"
                                            rel="noreferrer"
                                            data-testid="gh-install-app-link"
                                            className="inline-flex h-6 items-center gap-1 rounded-md bg-primary px-2 text-[11px] font-medium text-primary-foreground hover:opacity-90 transition-opacity"
                                          >
                                            <span>去授权</span>
                                            <ExternalLink className="h-3 w-3 shrink-0" />
                                          </a>
                                        )}
                                      </div>
                                    )}

                                    {!checkingInstall && appAuthReady && appInstall?.installationId && (
                                      <a
                                        href={appManageUrl}
                                        target="_blank"
                                        rel="noreferrer"
                                        data-testid="gh-manage-app-link"
                                        className="inline-flex shrink-0 items-center gap-1 text-[11px] text-muted-foreground hover:text-foreground transition-colors"
                                      >
                                        <span>修改 / 取消授权</span>
                                        <ExternalLink className="h-3 w-3 shrink-0" />
                                      </a>
                                    )}
                                  </div>

                                  {/* Row 2: Render Workflow (render-b50.yml) */}
                                  <div
                                    data-testid="gh-status-row-workflow"
                                    className="flex items-center justify-between gap-2 px-3 py-2 text-xs"
                                  >
                                    <div className="flex min-w-0 items-center gap-2">
                                      {checkingInstall ? (
                                        <>
                                          <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-muted-foreground" />
                                          <span className="truncate text-muted-foreground">
                                            正在检测 render-b50.yml...
                                          </span>
                                        </>
                                      ) : hasRenderWorkflow ? (
                                        <>
                                          <Check className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                                          <span
                                            data-testid="gh-step2-ready-badge"
                                            className="truncate font-medium text-emerald-600 dark:text-emerald-400"
                                          >
                                            已检测到 render-b50.yml
                                          </span>
                                        </>
                                      ) : (
                                        <>
                                          <span className="h-2 w-2 shrink-0 rounded-full bg-amber-500" />
                                          <span
                                            data-testid="gh-missing-workflow-alert"
                                            className="font-medium leading-relaxed text-amber-600 dark:text-amber-400"
                                          >
                                            未检测到 render-b50.yml，请更换 repo 或从模板新建 repo
                                          </span>
                                        </>
                                      )}
                                    </div>
                                  </div>
                                </div>

                                <div className="mt-2 flex items-center justify-between gap-2">
                                  <button
                                    type="button"
                                    data-testid="gh-check-auth-btn"
                                    disabled={checkingInstall || !ghUser}
                                    title="重新检测"
                                    aria-label="重新检测"
                                    onClick={() =>
                                      ghUser &&
                                      void runRepoAndWorkflowCheck(
                                        ghToken,
                                        ghUser.login,
                                        repoName,
                                        { alsoRefreshRepos: true, notifyResult: true },
                                      )
                                    }
                                    className="inline-flex h-7 items-center gap-1.5 rounded-md border border-border bg-card px-2.5 text-xs font-medium text-muted-foreground hover:bg-secondary hover:text-foreground disabled:opacity-45 cursor-pointer transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
                                  >
                                    <RefreshCw
                                      className={`h-3 w-3 ${checkingInstall ? "animate-spin" : ""}`}
                                    />
                                    <span>重新检测</span>
                                  </button>

                                  {step2Done && (
                                    <Button
                                      variant="default"
                                      size="sm"
                                      className="h-7 px-3.5 text-xs"
                                      onClick={() => setManualGhStep(3)}
                                    >
                                      下一步
                                    </Button>
                                  )}
                                </div>
                              </div>
                            )}

                            {/* STEP 3 BODY (Merged): Specs + Start Render + Live Tasks & Releases MP4 */}
                            {active && step.num === 3 && (
                              <div className="mt-2.5 space-y-3" data-testid="gh-step-body-3">
                                {onUpdateSettings && (
                                  <div
                                    data-testid="export-render-specs"
                                    className="grid grid-cols-2 gap-2"
                                  >
                                    <div className="space-y-1">
                                      <label className="text-[11px] text-muted-foreground">
                                        分辨率
                                      </label>
                                      <Select
                                        value={resLabel}
                                        disabled={busy}
                                        onValueChange={(v) =>
                                          onUpdateSettings(
                                            v === "720p"
                                              ? { width: 1280, height: 720 }
                                              : { width: 1920, height: 1080 },
                                          )
                                        }
                                      >
                                        <SelectTrigger className="h-8 text-xs">
                                          <SelectValue />
                                        </SelectTrigger>
                                        <SelectContent>
                                          <SelectItem value="1080p">1080p</SelectItem>
                                          <SelectItem value="720p">720p</SelectItem>
                                        </SelectContent>
                                      </Select>
                                    </div>
                                    <div className="space-y-1">
                                      <label className="text-[11px] text-muted-foreground">
                                        帧率
                                      </label>
                                      <Select
                                        value={String(settings.fps)}
                                        disabled={busy}
                                        onValueChange={(v) =>
                                          onUpdateSettings({ fps: Number(v) })
                                        }
                                      >
                                        <SelectTrigger className="h-8 text-xs">
                                          <SelectValue />
                                        </SelectTrigger>
                                        <SelectContent>
                                          <SelectItem value="60">60 fps</SelectItem>
                                          <SelectItem value="30">30 fps</SelectItem>
                                        </SelectContent>
                                      </Select>
                                    </div>
                                  </div>
                                )}

                                <Button
                                  variant="default"
                                  data-testid="gh-start-render-btn"
                                  disabled={busy || !step2Done}
                                  onClick={() => void handleCloudRender()}
                                  className="h-9 w-full justify-center text-xs font-semibold"
                                >
                                  {busy ? (
                                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                  ) : (
                                    <Play className="h-3.5 w-3.5" />
                                  )}
                                  <span>{busy ? "正在提交..." : "开始渲染"}</span>
                                </Button>

                                {/* Merged Render Tasks & Releases Section */}
                                <div
                                  data-testid="gh-runs-and-releases"
                                  className="space-y-2.5 border-t border-border pt-3"
                                >
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="text-xs font-semibold text-foreground">
                                      渲染任务与成品
                                    </span>
                                    <button
                                      type="button"
                                      data-testid="gh-refresh-runs-btn"
                                      disabled={refreshingRuns}
                                      onClick={handleCheckRuns}
                                      className="inline-flex shrink-0 items-center gap-1 rounded-md border border-border bg-card px-2 py-1 text-[11px] font-medium text-muted-foreground hover:bg-secondary hover:text-foreground disabled:opacity-45 cursor-pointer transition-colors"
                                    >
                                      <RefreshCw
                                        className={`h-3 w-3 ${refreshingRuns ? "animate-spin" : ""}`}
                                      />
                                      <span>刷新</span>
                                    </button>
                                  </div>

                                  {/* Post-Trigger Waiting Banner */}
                                  {awaitingTriggerAt !== null && (
                                    <div
                                      data-testid="gh-awaiting-run-banner"
                                      className="flex items-center gap-2 rounded-lg border border-sky-500/35 bg-sky-500/10 px-3 py-2 text-xs text-sky-700 dark:text-sky-300"
                                    >
                                      <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" />
                                      <span>已触发渲染，正在等待 GitHub Actions 启动任务...</span>
                                    </div>
                                  )}

                                  {/* Active Run Card(s) — Always Prioritized First */}
                                  {activeRuns.map((run) => {
                                    const jobs = runJobsMap[run.id];
                                    const pct =
                                      jobs && jobs.total > 0
                                        ? Math.round((jobs.completed / jobs.total) * 100)
                                        : 0;
                                    const relTime = formatRelativeCreatedAt(run.created_at);
                                    return (
                                      <div
                                        key={run.id}
                                        data-testid="gh-active-run-card"
                                        className="space-y-2 rounded-lg border border-sky-500/40 bg-sky-500/10 p-3 text-xs"
                                      >
                                        <div className="flex items-center justify-between gap-2">
                                          <span className="inline-flex items-center gap-2 min-w-0 font-medium text-foreground">
                                            <span className="h-2 w-2 shrink-0 rounded-full bg-sky-500 animate-pulse" />
                                            <span className="truncate">
                                              {run.status === "in_progress"
                                                ? "GitHub Actions 并行渲染中"
                                                : "排队等待 Runner 启动"}
                                            </span>
                                          </span>
                                          <a
                                            href={run.html_url}
                                            target="_blank"
                                            rel="noreferrer"
                                            className="inline-flex shrink-0 items-center gap-1 text-[11px] font-medium text-sky-600 hover:underline dark:text-sky-400"
                                          >
                                            <span>查看日志</span>
                                            <ExternalLink className="h-3 w-3" />
                                          </a>
                                        </div>

                                        {jobs && jobs.total > 0 ? (
                                          <div className="space-y-1.5">
                                            <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                                              <span
                                                data-testid="gh-active-run-progress"
                                                className="font-mono font-medium text-foreground"
                                              >
                                                {jobs.completed} / {jobs.total} 任务
                                              </span>
                                              <span className="tabular-nums">
                                                {pct}%{relTime ? ` (${relTime})` : ""}
                                              </span>
                                            </div>
                                            <div className="h-1.5 overflow-hidden rounded-full bg-secondary">
                                              <div
                                                className="h-full rounded-full bg-sky-500 transition-all duration-300"
                                                style={{ width: `${Math.max(4, pct)}%` }}
                                              />
                                            </div>
                                          </div>
                                        ) : (
                                          <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                                            <span>正在拉取分片任务进度...</span>
                                            {relTime && <span className="tabular-nums">{relTime}</span>}
                                          </div>
                                        )}
                                      </div>
                                    );
                                  })}

                                  {/* Latest Published Releases (MP4 Downloads) */}
                                  {releases.slice(0, 2).map((rel) => {
                                    const mp4 = rel.assets.find((a) => a.name.endsWith(".mp4"));
                                    return (
                                      <div
                                        key={rel.tag_name}
                                        data-testid="gh-release-card"
                                        className="space-y-2 rounded-lg border border-emerald-500/35 bg-emerald-500/10 p-3 text-xs"
                                      >
                                        <div className="flex items-center justify-between gap-2">
                                          <span className="truncate font-semibold text-foreground">
                                            {mp4?.name || rel.name || rel.tag_name}
                                          </span>
                                          {mp4 && (
                                            <span className="shrink-0 font-mono text-[11px] text-muted-foreground">
                                              {(mp4.size / 1048576).toFixed(1)} MB
                                            </span>
                                          )}
                                        </div>
                                        <a
                                          href={mp4 ? mp4.browser_download_url : rel.html_url}
                                          target="_blank"
                                          rel="noreferrer"
                                          className="inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-md bg-primary px-3 text-xs font-semibold text-primary-foreground hover:opacity-90 transition-opacity"
                                        >
                                          <Download className="h-3.5 w-3.5" />
                                          <span>
                                            {mp4 ? "下载成品视频 (MP4)" : "前往 Release 查看"}
                                          </span>
                                        </a>
                                      </div>
                                    );
                                  })}

                                  {/* Concise Recent render-b50.yml Runs List */}
                                  {inactiveRuns.length > 0 && (
                                    <div
                                      data-testid="gh-recent-runs-list"
                                      className="divide-y divide-border rounded-lg border border-border bg-secondary/35"
                                    >
                                      {inactiveRuns.slice(0, 4).map((run) => {
                                        const badge = getRunStatusBadge(run);
                                        const relTime = formatRelativeCreatedAt(run.created_at);
                                        return (
                                          <div
                                            key={run.id}
                                            className="flex items-center justify-between gap-2 px-3 py-2 text-xs"
                                          >
                                            <div className="flex min-w-0 items-center gap-2">
                                              <span
                                                className={`inline-flex shrink-0 items-center rounded-[4px] border px-1.5 py-0.5 text-[10px] font-medium ${badge.className}`}
                                              >
                                                {badge.label}
                                              </span>
                                              {relTime && (
                                                <span className="truncate text-[11px] tabular-nums text-muted-foreground">
                                                  {relTime}
                                                </span>
                                              )}
                                            </div>
                                            <a
                                              href={run.html_url}
                                              target="_blank"
                                              rel="noreferrer"
                                              className="inline-flex shrink-0 items-center gap-1 text-[11px] text-muted-foreground hover:text-foreground transition-colors"
                                            >
                                              <span>日志</span>
                                              <ExternalLink className="h-3 w-3" />
                                            </a>
                                          </div>
                                        );
                                      })}
                                    </div>
                                  )}

                                  {awaitingTriggerAt === null &&
                                    runs.length === 0 &&
                                    releases.length === 0 && (
                                      <div className="rounded-lg border border-border bg-secondary/30 px-3 py-3 text-center text-[11px] text-muted-foreground">
                                        暂无渲染记录，点击上方「开始渲染」触发云端出片
                                      </div>
                                    )}

                                  {ghUser && (
                                    <div className="flex items-center justify-between gap-2 pt-0.5 text-[11px] text-muted-foreground">
                                      <a
                                        href={`https://github.com/${ghUser.login}/${cleanRepoDisplay}/actions/workflows/render-b50.yml`}
                                        target="_blank"
                                        rel="noreferrer"
                                        className="inline-flex items-center gap-1 hover:text-foreground transition-colors"
                                      >
                                        <span>Actions 列表</span>
                                        <ExternalLink className="h-3 w-3" />
                                      </a>
                                      <a
                                        href={`https://github.com/${ghUser.login}/${cleanRepoDisplay}/releases`}
                                        target="_blank"
                                        rel="noreferrer"
                                        className="inline-flex items-center gap-1 hover:text-foreground transition-colors"
                                      >
                                        <span>全部 Releases</span>
                                        <ExternalLink className="h-3 w-3" />
                                      </a>
                                    </div>
                                  )}
                                </div>
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>
              )}

              {/* TAB 3: Cloud Render (Mac mini M4 Edge Node) */}
              {mode === "cloud" && (
                <section data-testid="export-section-cloud" className="space-y-3 p-4">
                  {/* 1. Account Card */}
                  <div
                    data-testid="cloud-account-card"
                    className="rounded-lg border border-border bg-background/70 p-3"
                  >
                    {cloudAuthLoading ? (
                      <div className="flex items-center gap-2.5 text-xs text-muted-foreground">
                        <Loader2 className="h-4 w-4 animate-spin text-foreground" />
                        <span>正在登录 maimai score hub...</span>
                      </div>
                    ) : cloudToken && cloudUser ? (
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex min-w-0 items-center gap-2.5">
                          <img
                            src={cloudUser.avatarUrl || `${import.meta.env.BASE_URL}favicon.webp`}
                            alt={cloudUser.displayName || cloudUser.username}
                            className="h-9 w-9 shrink-0 rounded-full border border-border bg-secondary object-cover"
                          />
                          <div className="min-w-0">
                            <div
                              data-testid="cloud-user-name"
                              className="truncate text-xs font-semibold text-foreground"
                            >
                              {cloudUser.displayName || cloudUser.username}
                            </div>
                            <div
                              data-testid="cloud-user-quota"
                              className="text-[11px] text-emerald-600 dark:text-emerald-400 tabular-nums"
                            >
                              今日剩余 {cloudQuota?.dailyRemaining ?? cloudStatus?.dailyLimit ?? 3}/
                              {cloudQuota?.dailyLimit ?? cloudStatus?.dailyLimit ?? 3} 次
                            </div>
                          </div>
                        </div>
                        <Button
                          key="cloud-logout"
                          variant="secondary"
                          size="sm"
                          data-testid="cloud-logout-btn"
                          className="h-7 shrink-0 px-2.5 text-xs"
                          onClick={() => void handleLogoutCloud()}
                        >
                          退出登录
                        </Button>
                      </div>
                    ) : (
                      <div className="space-y-2.5">
                        <p className="text-xs leading-relaxed text-muted-foreground">
                          使用 maimai score hub 账号登录即可提交云端渲染，支持刷新页面与跨设备追踪进度并下载 24 小时内有效成品。
                        </p>
                        <Button
                          key="cloud-login"
                          variant="default"
                          size="sm"
                          disabled={cloudLoggingIn}
                          data-testid="cloud-msh-login-btn"
                          className="h-9 w-full justify-center text-xs font-semibold"
                          onClick={() => void handleStartCloudMshLogin()}
                        >
                          {cloudLoggingIn ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <LogIn className="h-3.5 w-3.5" />
                          )}
                          <span>{cloudLoggingIn ? "跳转中..." : "登录 maimai score hub"}</span>
                        </Button>
                      </div>
                    )}
                  </div>

                  {/* 2. Node & Queue Status Strip */}
                  <div
                    data-testid="cloud-node-status"
                    className="flex items-center justify-between gap-2 rounded-lg border border-border bg-secondary/50 px-3 py-2 text-xs"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex min-w-0 items-center gap-2">
                        {cloudStatus === null ? (
                          <>
                            <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-muted-foreground" />
                            <span className="truncate text-muted-foreground">
                              正在检测云端渲染节点...
                            </span>
                          </>
                        ) : cloudStatus.onlineWorkers === 0 ? (
                          <>
                            <span className="h-2 w-2 shrink-0 rounded-full bg-muted-foreground/60" />
                            <span className="truncate text-muted-foreground">
                              云端节点暂时离线，请使用本地渲染或 GitHub
                            </span>
                          </>
                        ) : !cloudStatus.egressAvailable ? (
                          <>
                            <span className="h-2 w-2 shrink-0 rounded-full bg-amber-500" />
                            <span className="truncate text-amber-600 dark:text-amber-400">
                              今日云端下载流量已达上限，请改用本地渲染或 GitHub
                            </span>
                          </>
                        ) : (
                          <>
                            <span className="h-2 w-2 shrink-0 rounded-full bg-emerald-500" />
                            <span className="truncate font-medium text-foreground">
                              {cloudStatus.queuedCount > 0
                                ? `云端节点在线（当前排队 ${cloudStatus.queuedCount} / ${cloudStatus.maxQueue}）`
                                : (cloudStatus.busyWorkers ?? 0) > 0
                                  ? `云端节点在线（渲染中，当前排队 0 / ${cloudStatus.maxQueue}）`
                                  : "云端节点在线（空闲）"}
                            </span>
                          </>
                        )}
                      </div>
                      {cloudStatus &&
                        cloudStatus.onlineWorkers > 0 &&
                        cloudStatus.egressAvailable &&
                        (cloudStatus.estimatedQueueWaitSec ?? 0) > 0 && (
                          <div
                            data-testid="cloud-status-wait-eta"
                            className="pl-4 text-[11px] tabular-nums text-muted-foreground"
                          >
                            新任务预计等待约 {formatEtaDuration(cloudStatus.estimatedQueueWaitSec!)}
                          </div>
                        )}
                    </div>
                    <button
                      type="button"
                      data-testid="cloud-refresh-btn"
                      disabled={cloudRefreshing}
                      title="刷新云端状态"
                      aria-label="刷新云端状态"
                      onClick={() => void refreshCloudState(cloudToken, { notifyError: true })}
                      className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-border bg-card text-muted-foreground hover:bg-secondary hover:text-foreground disabled:opacity-45 cursor-pointer transition-colors"
                    >
                      <RefreshCw
                        className={`h-3 w-3 ${cloudRefreshing ? "animate-spin" : ""}`}
                      />
                    </button>
                  </div>

                  {/* 3. Output Specs (Resolution & FPS ONLY) + Pre-Submit ETA + Primary Start Render */}
                  {onUpdateSettings && (
                    <div
                      data-testid="export-render-specs"
                      className="grid grid-cols-2 gap-2"
                    >
                      <div className="space-y-1">
                        <label className="text-[11px] text-muted-foreground">分辨率</label>
                        <Select
                          value={resLabel}
                          disabled={cloudSubmitting || Boolean(activeCloudJob)}
                          onValueChange={(v) =>
                            onUpdateSettings(
                              v === "720p"
                                ? { width: 1280, height: 720 }
                                : { width: 1920, height: 1080 },
                            )
                          }
                        >
                          <SelectTrigger className="h-8 text-xs">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="1080p">1080p</SelectItem>
                            <SelectItem value="720p">720p</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="space-y-1">
                        <label className="text-[11px] text-muted-foreground">帧率</label>
                        <Select
                          value={String(settings.fps)}
                          disabled={cloudSubmitting || Boolean(activeCloudJob)}
                          onValueChange={(v) => onUpdateSettings({ fps: Number(v) })}
                        >
                          <SelectTrigger className="h-8 text-xs">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="60">60 fps</SelectItem>
                            <SelectItem value="30">30 fps</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                    </div>
                  )}

                  <div
                    data-testid="cloud-bitrate-hint"
                    className="rounded-lg border border-border bg-secondary/40 px-3 py-2 text-[11px] leading-relaxed text-muted-foreground"
                  >
                    <span>
                      云端渲染采用约{" "}
                      <span className="font-medium text-foreground">5.0 Mbps</span>{" "}
                      均衡码率（1080p 60fps 整片约 380 MB）。如需更高画质与码率，推荐使用{" "}
                    </span>
                    <button
                      type="button"
                      onClick={() => setMode("github")}
                      className="font-medium text-foreground underline underline-offset-2 hover:text-primary cursor-pointer"
                    >
                      GitHub Actions
                    </button>
                    <span> 或下载 </span>
                    <button
                      type="button"
                      onClick={() => setMode("local")}
                      className="font-medium text-foreground underline underline-offset-2 hover:text-primary cursor-pointer"
                    >
                      Windows 桌面端 (.exe)
                    </button>
                    <span> 自行渲染。</span>
                  </div>

                  {preSubmitCloudEta && !activeCloudJob && (
                    <div
                      data-testid="cloud-presubmit-eta"
                      className="text-[11px] leading-relaxed tabular-nums text-muted-foreground"
                    >
                      {preSubmitCloudEta.waitSec > 0
                        ? `共 ${preSubmitCloudEta.songCount} 首，前方排队约 ${formatEtaDuration(preSubmitCloudEta.waitSec)}，预计总耗时约 ${formatEtaDuration(preSubmitCloudEta.totalSec)}`
                        : `共 ${preSubmitCloudEta.songCount} 首，预计渲染约 ${formatEtaDuration(preSubmitCloudEta.renderSec)}`}
                    </div>
                  )}

                  <Button
                    variant="default"
                    data-testid="cloud-start-render-btn"
                    disabled={
                      !cloudToken ||
                      !cloudUser ||
                      cloudSubmitting ||
                      !cloudStatus ||
                      cloudStatus.onlineWorkers === 0 ||
                      !cloudStatus.egressAvailable ||
                      Boolean(activeCloudJob) ||
                      (cloudQuota !== null && cloudQuota.dailyRemaining <= 0)
                    }
                    onClick={() => void handleStartCloudRender()}
                    className="h-9 w-full justify-center text-xs font-semibold"
                  >
                    {cloudSubmitting ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Play className="h-3.5 w-3.5" />
                    )}
                    <span>
                      {cloudSubmitting
                        ? "正在提交..."
                        : activeCloudJob
                          ? "当前已有渲染任务进行中"
                          : cloudQuota !== null && cloudQuota.dailyRemaining <= 0
                            ? "今日云端次数已用完"
                            : "开始渲染"}
                    </span>
                  </Button>

                  {/* 4. Active Job Live Progress Card */}
                  {activeCloudJob && (
                    <div
                      data-testid="cloud-active-job-card"
                      className="space-y-2 rounded-lg border border-sky-500/40 bg-sky-500/10 p-3 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex min-w-0 items-center gap-2 font-medium text-foreground">
                          <span className="h-2 w-2 shrink-0 rounded-full bg-sky-500 animate-pulse" />
                          <span data-testid="cloud-active-job-phase" className="truncate">
                            {activeCloudJob.status === "queued"
                              ? `排队第 ${activeCloudJob.queuePosition ?? 1} 位（前方 ${activeCloudJob.aheadCount} 个任务）`
                              : activeCloudJob.status === "uploading"
                                ? "正在上传成品视频..."
                                : formatCloudPhaseLabel(activeCloudJob.phase)}
                          </span>
                        </span>
                        <button
                          type="button"
                          data-testid="cloud-cancel-job-btn"
                          disabled={
                            cloudCancellingId === activeCloudJob.id ||
                            Boolean(activeCloudJob.cancelRequested)
                          }
                          onClick={() => void handleCancelCloudJob(activeCloudJob.id)}
                          className="inline-flex h-6 shrink-0 items-center gap-1 rounded-md border border-border bg-card px-2 text-[11px] font-medium text-muted-foreground hover:bg-secondary hover:text-foreground disabled:opacity-45 cursor-pointer transition-colors"
                        >
                          <Square className="h-2.5 w-2.5" />
                          <span>{activeCloudJob.cancelRequested ? "取消中" : "取消"}</span>
                        </button>
                      </div>

                      {activeCloudJob.status === "queued" ? (
                        <div
                          data-testid="cloud-active-job-eta"
                          className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[11px] tabular-nums text-muted-foreground"
                        >
                          <span>
                            {activeCloudEta?.waitSec != null
                              ? `预计等待约 ${formatEtaDuration(activeCloudEta.waitSec)}`
                              : "等待云端节点空闲接单..."}
                          </span>
                          {activeCloudEta?.totalSec != null && (
                            <span className="font-medium text-foreground">
                              预计总耗时约 {formatEtaDuration(activeCloudEta.totalSec)}
                            </span>
                          )}
                        </div>
                      ) : (
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
                            <span className="truncate">
                              {activeCloudJob.currentTask || "正在处理..."}
                            </span>
                            <span
                              data-testid="cloud-active-job-percent"
                              className="shrink-0 font-mono font-semibold tabular-nums text-foreground"
                            >
                              {activeCloudJob.totalSteps > 0
                                ? `${activeCloudJob.completedSteps}/${activeCloudJob.totalSteps} (${activeCloudJob.percent}%)`
                                : `${activeCloudJob.percent}%`}
                            </span>
                          </div>
                          <div className="h-1.5 overflow-hidden rounded-full bg-secondary">
                            <div
                              className="h-full rounded-full bg-sky-500 transition-all duration-300"
                              style={{
                                width: `${Math.max(4, Math.min(100, activeCloudJob.percent))}%`,
                              }}
                            />
                          </div>
                          {activeCloudEta?.remainingSec != null && (
                            <div
                              data-testid="cloud-active-job-eta"
                              className="flex justify-end text-[11px] tabular-nums text-muted-foreground"
                            >
                              {activeCloudEta.remainingSec < 10
                                ? "即将完成"
                                : `预计剩余约 ${formatEtaDuration(activeCloudEta.remainingSec)}`}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  {/* 5. Recent Completed Videos (24h Valid) */}
                  {completedCloudJobs.length > 0 && (
                    <div
                      data-testid="cloud-completed-list"
                      className="space-y-2 border-t border-border pt-3"
                    >
                      <div className="text-xs font-semibold text-foreground">
                        最近成品（24 小时内有效）
                      </div>
                      {inAppBrowser && (
                        <div
                          data-testid="cloud-inapp-browser-warning"
                          className="rounded-md border border-amber-500/40 bg-amber-500/10 px-2.5 py-2 text-[11px] leading-relaxed text-amber-800 dark:text-amber-200"
                        >
                          当前为{inAppBrowserLabel}内置浏览器，直接打开视频链接只会在线播放而无法保存。请点右上角菜单选择「在浏览器中打开」，或点击下方按钮获取 30 分钟直链后复制到 Safari / 系统浏览器下载。
                        </div>
                      )}
                      {completedCloudJobs.map((job) => {
                        const expired = Boolean(
                          job.expiresAt && !Number.isNaN(Date.parse(job.expiresAt)) && Date.parse(job.expiresAt) < Date.now(),
                        );
                        const relTime = formatRelativeCreatedAt(job.createdAt);
                        const sizeStr = formatBytesMb(job.outputSizeBytes);
                        const rawCachedLink = signedCloudLinks[job.id];
                        const activeSignedLink =
                          rawCachedLink && rawCachedLink.expiresAtMs - Date.now() > 15_000
                            ? rawCachedLink
                            : null;
                        const downloadDisabled =
                          expired ||
                          (!activeSignedLink && job.remainingDownloads <= 0) ||
                          !cloudStatus?.egressAvailable ||
                          cloudDownloadingId === job.id;

                        return (
                          <div
                            key={job.id}
                            data-testid={`cloud-job-card-${job.id}`}
                            className="space-y-2 rounded-lg border border-emerald-500/35 bg-emerald-500/10 p-3 text-xs"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="truncate font-semibold text-foreground">
                                {job.outputFilename || "b50.mp4"}
                              </span>
                              {sizeStr && (
                                <span className="shrink-0 font-mono text-[11px] text-muted-foreground">
                                  {sizeStr}
                                </span>
                              )}
                            </div>

                            <div className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
                              <span className="tabular-nums">
                                {relTime ? `${relTime} 完成` : "已完成"} ({job.resolution} {job.fps}fps)
                              </span>
                              <span
                                data-testid={`cloud-job-remaining-${job.id}`}
                                className="shrink-0 tabular-nums"
                              >
                                {expired
                                  ? "已过期"
                                  : `可下载 ${job.remainingDownloads}/${job.maxDownloads} 次`}
                              </span>
                            </div>

                            <Button
                              variant="default"
                              size="sm"
                              data-testid={`cloud-download-btn-${job.id}`}
                              disabled={downloadDisabled}
                              onClick={() => void handleDownloadCloudMp4(job)}
                              className="h-8 w-full justify-center text-xs font-semibold"
                            >
                              {cloudDownloadingId === job.id ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : inAppBrowser ? (
                                <Copy className="h-3.5 w-3.5" />
                              ) : (
                                <Download className="h-3.5 w-3.5" />
                              )}
                              <span>
                                {expired
                                  ? "成品已过期"
                                  : !activeSignedLink && job.remainingDownloads <= 0
                                    ? "下载次数已用完"
                                    : cloudDownloadingId === job.id
                                      ? "正在签发下载链接..."
                                      : inAppBrowser
                                        ? activeSignedLink
                                          ? "复制下载直链（不扣次）"
                                          : "获取 30 分钟下载直链"
                                        : activeSignedLink
                                          ? "重新下载 MP4（不扣次）"
                                          : "下载 MP4"}
                              </span>
                            </Button>

                            {activeSignedLink && !expired && (
                              <div
                                data-testid={`cloud-download-fallback-${job.id}`}
                                className="space-y-1.5 rounded-md border border-emerald-500/25 bg-background/60 px-2.5 py-2 text-[11px]"
                              >
                                <div className="flex items-center justify-between gap-2 text-[10px] text-muted-foreground">
                                  <span className="truncate">
                                    有效期至 {formatExpiryClock(activeSignedLink.expiresAtMs)}（仅当前网络可用）
                                  </span>
                                  {!inAppBrowser && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setExpandedLinkJobIds((prev) => ({
                                          ...prev,
                                          [job.id]: !prev[job.id],
                                        }))
                                      }
                                      className="shrink-0 text-muted-foreground underline underline-offset-2 hover:text-foreground"
                                    >
                                      {expandedLinkJobIds[job.id] ? "收起" : "查看链接"}
                                    </button>
                                  )}
                                </div>
                                {inAppBrowser ? (
                                  <>
                                    <div className="flex items-center justify-between gap-2">
                                      <span className="truncate text-[11px] font-medium text-foreground">
                                        请粘贴到 Safari 或系统浏览器下载
                                      </span>
                                      <button
                                        type="button"
                                        onClick={() => void handleCopyCloudLink(activeSignedLink.url)}
                                        className="inline-flex shrink-0 items-center gap-1 rounded border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 text-[11px] font-medium text-emerald-700 transition hover:bg-emerald-500/25 dark:text-emerald-300"
                                      >
                                        <Copy className="h-3 w-3" />
                                        <span>复制链接</span>
                                      </button>
                                    </div>
                                    <input
                                      type="text"
                                      readOnly
                                      value={activeSignedLink.url}
                                      onFocus={(e) => e.currentTarget.select()}
                                      className="w-full rounded border border-border bg-background px-2 py-1 font-mono text-[10px] text-muted-foreground focus:outline-none"
                                    />
                                  </>
                                ) : (
                                  <>
                                    <div className="flex items-center justify-between gap-2">
                                      <a
                                        href={activeSignedLink.url}
                                        download={activeSignedLink.filename}
                                        className="inline-flex min-w-0 items-center gap-1 font-medium text-emerald-600 underline underline-offset-2 hover:text-emerald-500 dark:text-emerald-400"
                                      >
                                        <Download className="h-3 w-3 shrink-0" />
                                        <span className="truncate">手动点击下载 MP4（直链）</span>
                                      </a>
                                      <button
                                        type="button"
                                        onClick={() => void handleCopyCloudLink(activeSignedLink.url)}
                                        className="inline-flex shrink-0 items-center gap-1 rounded border border-border bg-secondary/70 px-2 py-0.5 text-[11px] text-foreground transition hover:bg-secondary"
                                      >
                                        <Copy className="h-3 w-3" />
                                        <span>复制链接</span>
                                      </button>
                                    </div>
                                    {expandedLinkJobIds[job.id] && (
                                      <input
                                        type="text"
                                        readOnly
                                        value={activeSignedLink.url}
                                        onFocus={(e) => e.currentTarget.select()}
                                        className="w-full rounded border border-border bg-background px-2 py-1 font-mono text-[10px] text-muted-foreground focus:outline-none"
                                      />
                                    )}
                                  </>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* Concise Recent Failed / Cancelled History */}
                  {recentEndedCloudJobs.length > 0 && (
                    <div className="divide-y divide-border rounded-lg border border-border bg-secondary/35">
                      {recentEndedCloudJobs.map((job) => (
                        <div
                          key={job.id}
                          className="flex items-center justify-between gap-2 px-3 py-2 text-xs"
                        >
                          <div className="flex min-w-0 items-center gap-2">
                            <span
                              className={`inline-flex shrink-0 items-center rounded-[4px] border px-1.5 py-0.5 text-[10px] font-medium ${
                                job.status === "failed"
                                  ? "border-destructive/40 bg-destructive/10 text-destructive"
                                  : "border-border bg-secondary text-muted-foreground"
                              }`}
                            >
                              {job.status === "failed" ? "失败" : "已取消"}
                            </span>
                            <span className="truncate text-[11px] text-muted-foreground">
                              {job.error || formatRelativeCreatedAt(job.createdAt)}
                            </span>
                          </div>
                          <span className="shrink-0 text-[11px] tabular-nums text-muted-foreground">
                            {formatRelativeCreatedAt(job.createdAt)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              )}

              {/* Local Render Output Specs (Resolution & FPS ONLY) */}
              {showLocalSpecsAndFooter && onUpdateSettings && (
                <section data-testid="export-render-specs" className="space-y-3 p-4">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                    <SlidersHorizontal className="h-3.5 w-3.5 text-muted-foreground" />
                    <span>输出规格</span>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div className="space-y-1">
                      <label className="text-[11px] text-muted-foreground">分辨率</label>
                      <Select
                        value={resLabel}
                        disabled={localBusy}
                        onValueChange={(v) =>
                          onUpdateSettings(
                            v === "720p"
                              ? { width: 1280, height: 720 }
                              : { width: 1920, height: 1080 },
                          )
                        }
                      >
                        <SelectTrigger className="h-8 text-xs">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="1080p">1080p</SelectItem>
                          <SelectItem value="720p">720p</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1">
                      <label className="text-[11px] text-muted-foreground">帧率</label>
                      <Select
                        value={String(settings.fps)}
                        disabled={localBusy}
                        onValueChange={(v) => onUpdateSettings({ fps: Number(v) })}
                      >
                        <SelectTrigger className="h-8 text-xs">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="60">60 fps</SelectItem>
                          <SelectItem value="30">30 fps</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                </section>
              )}
            </div>

            {/* Local Render Primary Action Footer */}
            {showLocalSpecsAndFooter && (
              <div className="shrink-0 border-t border-border bg-card p-4">
                {localBusy ? (
                  <div className="flex gap-2">
                    <Button variant="default" disabled className="h-9 flex-1 justify-center">
                      <span>正在渲染...</span>
                    </Button>
                    <Button variant="outline" className="h-9" onClick={handleCancelLocalRender}>
                      <Square className="h-3.5 w-3.5" />
                      <span>取消</span>
                    </Button>
                  </div>
                ) : (
                  <Button
                    variant="default"
                    data-testid="local-start-render-btn"
                    disabled={localStartDisabled}
                    onClick={handleStartLocalRender}
                    className="h-9 w-full justify-center"
                  >
                    <Play className="h-3.5 w-3.5" />
                    <span>开始渲染</span>
                  </Button>
                )}
              </div>
            )}
          </div>

          <div className="mt-3 flex justify-center">
            <button
              type="button"
              data-testid="export-download-json-btn"
              onClick={downloadJson}
              className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
            >
              <FileJson className="h-3.5 w-3.5 shrink-0" />
              <span>下载 b50.json</span>
            </button>
          </div>
        </div>
      </main>

      {/* Repo Picker Modal (Centered on Desktop, Full-Screen on Mobile <640px) */}
      <Dialog open={repoPickerOpen} onOpenChange={setRepoPickerOpen}>
        <DialogContent
          data-testid="gh-repo-picker-modal"
          className="max-w-[460px] max-sm:h-[100dvh] max-sm:max-h-[100dvh] max-sm:w-screen max-sm:max-w-none max-sm:rounded-none max-sm:border-0"
        >
          <DialogHeader>
            <DialogTitle>选择渲染仓库</DialogTitle>
          </DialogHeader>

          <div className="flex items-center gap-2 border-b border-border px-4 py-3 shrink-0">
            <div className="relative flex-1 min-w-0">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input
                data-testid="gh-repo-search-input"
                value={repoSearch}
                onChange={(e) => setRepoSearch(e.target.value)}
                placeholder="搜索仓库..."
                className="h-8 pl-8 text-xs"
              />
            </div>
            <Button
              variant="secondary"
              size="sm"
              className="h-8 shrink-0 text-xs"
              data-testid="gh-repo-refresh-btn"
              disabled={refreshingRepos}
              onClick={handleRefreshRepoList}
            >
              <RefreshCw className={`h-3.5 w-3.5 ${refreshingRepos ? "animate-spin" : ""}`} />
              <span>刷新</span>
            </Button>
          </div>

          <div
            data-testid="gh-repo-picker-list"
            className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden p-2 space-y-1 max-h-[380px] max-sm:max-h-none"
          >
            {sortedPickerRepos.length === 0 ? (
              <div className="py-10 text-center text-xs text-muted-foreground">
                未找到匹配的仓库
              </div>
            ) : (
              sortedPickerRepos.map((item) => {
                const selected = repoName.trim().toLowerCase() === item.name.toLowerCase();
                const relTime = formatRelativeCreatedAt(item.createdAt);
                return (
                  <button
                    key={item.name}
                    type="button"
                    data-testid={`gh-repo-option-${item.name}`}
                    onClick={() => {
                      setRepoName(item.name);
                      localStorage.setItem(GH_REPO_STORAGE, item.name);
                      setRepoPickerOpen(false);
                      if (ghToken && ghUser?.login) {
                        void runRepoAndWorkflowCheck(ghToken, ghUser.login, item.name);
                      }
                    }}
                    className={`flex w-full items-center justify-between gap-2.5 rounded-lg px-3 py-2.5 text-left text-xs transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 ${
                      selected
                        ? "bg-accent font-semibold text-foreground"
                        : "text-foreground hover:bg-secondary"
                    }`}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      {item.isPrivate ? (
                        <Lock className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                      ) : (
                        <Globe className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                      )}
                      <span className="truncate font-mono">{item.name}</span>
                    </span>
                    <span className="flex shrink-0 items-center gap-2">
                      {relTime && (
                        <span className="text-[11px] font-normal tabular-nums text-muted-foreground">
                          {relTime}
                        </span>
                      )}
                      <span className="rounded-[4px] border border-border bg-secondary/70 px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                        {item.isPrivate ? "Private" : "Public"}
                      </span>
                      {selected && (
                        <Check className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                      )}
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
