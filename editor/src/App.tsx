import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Check,
  Disc3,
  Download,
  HelpCircle,
  Moon,
  Palette,
  SlidersHorizontal,
  Sun,
  Upload,
} from "lucide-react";
import {
  DEFAULT_SETTINGS,
  DEFAULT_THEME,
  buildPlaybackOrder,
  createDefaultTextSlide,
  resolveSlideBgmKind,
  type B50Data,
  type B50Entry,
  type B50RenderSettings,
  type MirrorModeOption,
  type SlideCardConfig,
  type ThemePresetId,
  type TimelineItemRef,
} from "@shared-types";
import { getBuiltinSkinManifest } from "@skin-renderer";
import type { SkinLoadedAssets, SkinManifest } from "@skin-types";
import {
  detectStudioAdapterSync,
  subscribeDesktopAdapter,
  type CloudAuthUser,
  type StudioAdapter,
} from "./adapter";
import { AccountMenu, type CloudSyncStatus } from "./components/AccountMenu";
import { MshSyncWaitModal, type PendingMshSyncState } from "./components/MshSyncWaitModal";
import {
  GH_OAUTH_OPEN_EXPORT_KEY,
  GH_OAUTH_STATE_KEY,
  GH_TOKEN_STORAGE,
  type CustomSkinZipHandle,
  type ExportPageView,
} from "./export-constants";
import { MobileVinylDock } from "./components/MobileVinylDock";
import type { TourStepId } from "./components/OnboardingTour";
import { SlideEditorSection } from "./components/SlideEditorSection";
import { StagePreview } from "./components/StagePreview";
import { TimelineSidebar, getEntryKey } from "./components/TimelineSidebar";
import { BufferedCommentField } from "./components/ui/buffered-input";
import { Input } from "./components/ui/input";
import { Button } from "./components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "./components/ui/select";
import { Slider } from "./components/ui/slider";
import { Switch } from "./components/ui/switch";
import { ToastBar, type ToastMessage, type ToastTone } from "./components/ui/toast-bar";
import type { GitHubUser } from "./github-api";
import {
  DESKTOP_OAUTH_EVENT,
  MSH_CLOUD_SESSION_KEY,
  MSH_OAUTH_INTENT_KEY,
  MSH_OAUTH_STATE_KEY,
  buildEditorTimeline,
  clearMshOAuthSession,
  exchangeMshOAuthCode,
  fetchMshOAuthB50,
  hasB50Songs,
  importFromUrl,
  type DesktopOAuthCallbackDetail,
  normalizeB50Json,
  smartMergeB50,
  startMshOAuthLogin,
} from "./importers";
import {
  ensureBuiltinSkinAssetsForView,
  resolveBuiltinSkinId,
  type LoadedBrowserSkin,
  type SkinViewRequirement,
} from "./skin-pack";

const ExportPage = lazy(() =>
  import("./components/ExportPage").then((m) => ({ default: m.ExportPage })),
);
const ImportModal = lazy(() =>
  import("./components/ImportModal").then((m) => ({ default: m.ImportModal })),
);
const SequencePreviewModal = lazy(() =>
  import("./components/SequencePreviewModal").then((m) => ({
    default: m.SequencePreviewModal,
  })),
);
const OnboardingTour = lazy(() =>
  import("./components/OnboardingTour").then((m) => ({ default: m.OnboardingTour })),
);

const DRAFT_STORAGE_KEY = "msh_b50_video_studio_draft_v2";
const UI_THEME_STORAGE_KEY = "msh_b50_ui_theme_v1";
const PANE_WIDTHS_STORAGE_KEY = "msh_b50_pane_widths_v1";
const ONBOARDING_SEEN_KEY = "msh_b50_onboarding_seen";
const TOUR_DONE_KEY = "msh_b50_tour_done";
const DEFAULT_LEFT_PANE_W = 372;
const DEFAULT_RIGHT_PANE_W = 340;
const MIN_SIDE_PANE_W = 280;
const MAX_SIDE_PANE_W = 540;
const MIN_CENTER_PANE_W = 420;
const EMPTY_SKIN_ASSETS: SkinLoadedAssets = {};

function clampPaneWidths(
  left: number,
  right: number,
  viewportW: number,
  anchor: "left" | "right" | "both" = "both",
): { left: number; right: number } {
  const safeViewport = Math.max(viewportW, MIN_SIDE_PANE_W * 2 + MIN_CENTER_PANE_W);
  const maxCombined = Math.max(MIN_SIDE_PANE_W * 2, safeViewport - MIN_CENTER_PANE_W);
  let l = Math.round(Math.min(MAX_SIDE_PANE_W, Math.max(MIN_SIDE_PANE_W, left)));
  let r = Math.round(Math.min(MAX_SIDE_PANE_W, Math.max(MIN_SIDE_PANE_W, right)));

  if (l + r > maxCombined) {
    if (anchor === "left") {
      l = Math.max(MIN_SIDE_PANE_W, Math.min(MAX_SIDE_PANE_W, maxCombined - r));
    } else if (anchor === "right") {
      r = Math.max(MIN_SIDE_PANE_W, Math.min(MAX_SIDE_PANE_W, maxCombined - l));
    } else {
      const excess = l + r - maxCombined;
      const shrinkR = Math.min(r - MIN_SIDE_PANE_W, Math.ceil(excess / 2));
      r -= shrinkR;
      const shrinkL = Math.min(l - MIN_SIDE_PANE_W, excess - shrinkR);
      l -= shrinkL;
    }
  }
  return { left: l, right: r };
}

function loadInitialPaneWidths(): { left: number; right: number } {
  const vw = typeof window !== "undefined" ? window.innerWidth : 1440;
  try {
    const raw = typeof window !== "undefined" ? localStorage.getItem(PANE_WIDTHS_STORAGE_KEY) : null;
    if (raw) {
      const parsed = JSON.parse(raw) as { left?: unknown; right?: unknown };
      if (typeof parsed.left === "number" && typeof parsed.right === "number") {
        return clampPaneWidths(parsed.left, parsed.right, vw, "both");
      }
    }
  } catch {
    // ignore corrupted storage
  }
  return clampPaneWidths(DEFAULT_LEFT_PANE_W, DEFAULT_RIGHT_PANE_W, vw, "both");
}

function isReturningFromMshCloudOAuth(): boolean {
  if (typeof window === "undefined") return false;
  const params = new URLSearchParams(window.location.search);
  const hasCode = Boolean(params.get("code"));
  const isMsh = Boolean(sessionStorage.getItem(MSH_OAUTH_STATE_KEY));
  const isCloudIntent = sessionStorage.getItem(MSH_OAUTH_INTENT_KEY) === "cloud";
  return hasCode && isMsh && isCloudIntent;
}

function isReturningFromGhInstall(): boolean {
  if (typeof window === "undefined") return false;
  const params = new URLSearchParams(window.location.search);
  return params.has("installation_id") || params.has("setup_action");
}

function isReturningFromGhOAuth(): boolean {
  if (typeof window === "undefined") return false;
  const params = new URLSearchParams(window.location.search);
  const isMsh = Boolean(sessionStorage.getItem(MSH_OAUTH_STATE_KEY));
  if (isMsh) return false;
  if (isReturningFromGhInstall()) return true;
  const hasCode = Boolean(params.get("code"));
  const openExport = sessionStorage.getItem(GH_OAUTH_OPEN_EXPORT_KEY) === "1";
  return hasCode && openExport;
}

function isExchangingGhCodeOnLoad(): boolean {
  if (typeof window === "undefined") return false;
  const params = new URLSearchParams(window.location.search);
  const hasCode = Boolean(params.get("code"));
  const isMsh = Boolean(sessionStorage.getItem(MSH_OAUTH_STATE_KEY));
  if (!hasCode || isMsh) return false;
  return (
    isReturningFromGhInstall() ||
    sessionStorage.getItem(GH_OAUTH_OPEN_EXPORT_KEY) === "1"
  );
}

function hasOAuthOrAutoImportParams(): boolean {
  if (typeof window === "undefined") return false;
  const params = new URLSearchParams(window.location.search);
  return (
    params.has("code") ||
    params.has("error") ||
    params.has("installation_id") ||
    params.has("setup_action") ||
    params.has("importUrl")
  );
}

function shouldOpenOnboardingOnLoad(): boolean {
  if (typeof window === "undefined") return false;
  const params = new URLSearchParams(window.location.search);
  if (params.get("onboarding") === "1") return true;
  if (params.get("tour") === "1") return false;
  if (isReturningFromGhOAuth() || isReturningFromMshCloudOAuth() || hasOAuthOrAutoImportParams()) {
    return false;
  }
  try {
    if (localStorage.getItem(MSH_CLOUD_SESSION_KEY)) return false;
    if (localStorage.getItem(DRAFT_STORAGE_KEY)) return false;
    if (localStorage.getItem(ONBOARDING_SEEN_KEY) === "1") return false;
  } catch {
    return false;
  }
  return true;
}

function shouldAutoStartTourParam(): boolean {
  if (typeof window === "undefined") return false;
  const params = new URLSearchParams(window.location.search);
  return params.get("tour") === "1";
}

function loadSavedDraftSync(): B50Data | null {
  if (typeof window === "undefined") return null;
  try {
    const saved = localStorage.getItem(DRAFT_STORAGE_KEY);
    if (!saved) return null;
    const normalized = normalizeB50Json(JSON.parse(saved));
    // Ignore corrupted/empty 0-song drafts saved before empty-B50 OAuth guard
    return hasB50Songs(normalized) ? normalized : null;
  } catch {
    return null;
  }
}

type UiTheme = "dark" | "light";

const FLAGSHIP_SKINS: Array<{
  id: ThemePresetId;
  name: string;
}> = [
  {
    id: "maigen-circle",
    name: "maimai CiRCLE 风格",
  },
  {
    id: "maigen-prism",
    name: "maimai PRiSM 风格",
  },
  {
    id: "scorehub-card",
    name: "maimai score hub 网站风格",
  },
];

function useIsMobileViewport(): boolean {
  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== "undefined" ? window.matchMedia("(max-width: 1023px)").matches : false,
  );
  useEffect(() => {
    if (typeof window === "undefined") return;
    const mq = window.matchMedia("(max-width: 1023px)");
    const onChange = (e: MediaQueryListEvent) => setIsMobile(e.matches);
    setIsMobile(mq.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);
  return isMobile;
}

export default function App() {
  const isMobile = useIsMobileViewport();
  const [uiTheme, setUiTheme] = useState<UiTheme>(() => {
    const saved = typeof window !== "undefined" ? localStorage.getItem(UI_THEME_STORAGE_KEY) : null;
    return saved === "light" ? "light" : "dark";
  });

  const [adapter, setAdapter] = useState<StudioAdapter>(() => detectStudioAdapterSync());
  const [data, setData] = useState<B50Data | null>(() => loadSavedDraftSync());
  const [selectedKey, setSelectedKey] = useState<string>("");
  const [selectedSlideId, setSelectedSlideId] = useState<string | null>(null);
  const [isStagePlaying, setIsStagePlaying] = useState(false);
  const [isOnboardingImport, setIsOnboardingImport] = useState<boolean>(() =>
    shouldOpenOnboardingOnLoad(),
  );
  const [showImport, setShowImport] = useState<boolean>(() => shouldOpenOnboardingOnLoad());
  const [showTour, setShowTour] = useState(false);
  const tourStartTimerRef = useRef<number | null>(null);
  const tourAutoParamHandledRef = useRef(false);
  const [showExport, setShowExport] = useState<boolean>(
    () => isReturningFromGhOAuth() || isReturningFromMshCloudOAuth(),
  );
  const [exportInitialView, setExportInitialView] = useState<ExportPageView>(() =>
    isReturningFromMshCloudOAuth() ? "cloud" : isReturningFromGhOAuth() ? "github" : "select",
  );
  const [showSequencePreview, setShowSequencePreview] = useState(false);
  const [, setSaveStatus] = useState("加载中...");
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const toastIdRef = useRef(0);

  // GitHub OAuth session state
  const [ghToken, setGhToken] = useState(() => localStorage.getItem(GH_TOKEN_STORAGE) || "");
  const [ghUser, setGhUser] = useState<GitHubUser | null>(null);
  const [ghOAuthLoading, setGhOAuthLoading] = useState<boolean>(() => isExchangingGhCodeOnLoad());

  // Cloud Render & Unified Account (maimai score hub BFF JWT + Cloud Draft Sync)
  const [cloudToken, setCloudToken] = useState(
    () => localStorage.getItem(MSH_CLOUD_SESSION_KEY) || "",
  );
  const [cloudUser, setCloudUser] = useState<CloudAuthUser | null>(null);
  const [cloudAuthLoading, setCloudAuthLoading] = useState<boolean>(() =>
    isReturningFromMshCloudOAuth(),
  );
  const [cloudSyncStatus, setCloudSyncStatus] = useState<CloudSyncStatus>("idle");
  const [cloudLastSyncedAt, setCloudLastSyncedAt] = useState<string | null>(null);
  const [cloudConflict, setCloudConflict] = useState<{
    version: number;
    updatedAt: string | null;
    b50: B50Data | null;
  } | null>(null);
  const [resolvingConflict, setResolvingConflict] = useState(false);
  const [pendingMshSync, setPendingMshSync] = useState<PendingMshSyncState | null>(() => {
    if (!import.meta.env.DEV || typeof window === "undefined") return null;
    const flag = new URLSearchParams(window.location.search).get("previewEmptySync");
    if (!flag) return null;
    return {
      accessToken: "dev-preview-token",
      intent: "login",
      userName: "新用户演示账号",
      sessionToken: "",
      initialSyncStatus: flag === "empty" ? "never_synced" : "syncing",
      devSimulateEmpty: true,
    };
  });
  const cloudDraftVersionRef = useRef<number | undefined>(undefined);
  const cloudSaveTimerRef = useRef<number | null>(null);
  const suppressNextCloudSaveRef = useRef(false);
  const oauthCallbackInFlightRef = useRef(false);
  const cloudTokenRef = useRef(cloudToken);
  cloudTokenRef.current = cloudToken;
  const cloudUserRef = useRef(cloudUser);
  cloudUserRef.current = cloudUser;

  // Custom .zip Skin Pack + Built-in static Skin Pack assets state
  const [customSkin, setCustomSkin] = useState<LoadedBrowserSkin | null>(null);
  const [customSkinZip, setCustomSkinZip] = useState<CustomSkinZipHandle | null>(null);
  const [builtinBundle, setBuiltinBundle] = useState<{
    id: string;
    manifest: SkinManifest;
    assets: SkinLoadedAssets;
  } | null>(null);
  const [skinVersion, setSkinVersion] = useState(0);
  const [commentFontDraft, setCommentFontDraft] = useState<string | null>(null);
  const [clipDurationDraft, setClipDurationDraft] = useState<string | null>(null);
  const [paneWidths, setPaneWidths] = useState<{ left: number; right: number }>(() =>
    loadInitialPaneWidths(),
  );
  const [viewportWidth, setViewportWidth] = useState<number>(() =>
    typeof window !== "undefined" ? window.innerWidth : 1440,
  );
  const [draggingDivider, setDraggingDivider] = useState<"left" | "right" | null>(null);
  const dividerDragRef = useRef<{
    side: "left" | "right";
    pointerId: number;
    startX: number;
    startLeft: number;
    startRight: number;
  } | null>(null);
  const latestPaneWidthsRef = useRef(paneWidths);
  latestPaneWidthsRef.current = paneWidths;
  const customSkinCleanupRef = useRef<(() => void) | null>(null);

  // Debounced localStorage draft persistence refs (zero sync stringify on keystroke!)
  const latestDataRef = useRef<B50Data | null>(null);
  const draftDirtyRef = useRef(false);
  const draftTimerRef = useRef<number | null>(null);
  const hydratedRef = useRef(false);

  // Clear any pending tour-start timer on unmount
  useEffect(() => {
    return () => {
      if (tourStartTimerRef.current !== null) {
        window.clearTimeout(tourStartTimerRef.current);
        tourStartTimerRef.current = null;
      }
    };
  }, []);

  const scheduleTourIfNeeded = useCallback((force = false) => {
    if (tourStartTimerRef.current !== null) {
      window.clearTimeout(tourStartTimerRef.current);
      tourStartTimerRef.current = null;
    }
    if (!force) {
      try {
        if (localStorage.getItem(TOUR_DONE_KEY) === "1") return;
      } catch {
        // ignore
      }
    }
    tourStartTimerRef.current = window.setTimeout(() => {
      tourStartTimerRef.current = null;
      setShowTour(true);
    }, 250);
  }, []);

  const markOnboardingSeen = useCallback(() => {
    try {
      localStorage.setItem(ONBOARDING_SEEN_KEY, "1");
    } catch {
      // ignore
    }
    setIsOnboardingImport(false);
  }, []);

  const handleCloseImportModal = useCallback(() => {
    const wasOnboarding = isOnboardingImport;
    setShowImport(false);
    if (wasOnboarding) {
      markOnboardingSeen();
      scheduleTourIfNeeded(false);
    }
  }, [isOnboardingImport, markOnboardingSeen, scheduleTourIfNeeded]);

  const handleTourEnterStep = useCallback(
    (stepId: TourStepId) => {
      if (stepId === "stage" || stepId === "clip-track") {
        // Ensure a song (not a text slide) is selected so audio/clip track is rendered & highlighted
        if (selectedSlideIdRef.current !== null) {
          setSelectedSlideId(null);
          if (!activeEntryRef.current && latestDataRef.current) {
            const firstSong =
              latestDataRef.current.b15[0] ?? latestDataRef.current.b35[0] ?? null;
            if (firstSong) {
              setSelectedKey(getEntryKey(firstSong));
            }
          }
        }
      }
    },
    [],
  );

  const handleCloseTour = useCallback(() => {
    setShowTour(false);
    try {
      localStorage.setItem(TOUR_DONE_KEY, "1");
    } catch {
      // ignore
    }
  }, []);

  // Support explicit ?tour=1 query param once workspace data is hydrated (React StrictMode safe)
  useEffect(() => {
    if (!data || showExport || tourAutoParamHandledRef.current) return;
    if (!shouldAutoStartTourParam()) return;
    const timer = window.setTimeout(() => {
      tourAutoParamHandledRef.current = true;
      setShowTour(true);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [data, showExport]);

  // Sync Dark / Light theme class on <html>
  useEffect(() => {
    const root = document.documentElement;
    root.classList.remove("dark", "light");
    root.classList.add(uiTheme);
    try {
      localStorage.setItem(UI_THEME_STORAGE_KEY, uiTheme);
    } catch {
      // ignore
    }
  }, [uiTheme]);

  // Keep desktop split panes cleanly clamped on window resize
  useEffect(() => {
    if (typeof window === "undefined") return;
    const onResize = () => {
      setViewportWidth(window.innerWidth);
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  const effectivePaneWidths = useMemo(
    () => clampPaneWidths(paneWidths.left, paneWidths.right, viewportWidth, "both"),
    [paneWidths.left, paneWidths.right, viewportWidth],
  );

  const persistPaneWidths = useCallback((next: { left: number; right: number }) => {
    try {
      localStorage.setItem(PANE_WIDTHS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  }, []);

  const handleDividerPointerDown = useCallback(
    (side: "left" | "right", e: React.PointerEvent<HTMLDivElement>) => {
      if (e.button !== 0 && e.pointerType === "mouse") return;
      e.preventDefault();
      const cur = clampPaneWidths(
        latestPaneWidthsRef.current.left,
        latestPaneWidthsRef.current.right,
        window.innerWidth,
        "both",
      );
      dividerDragRef.current = {
        side,
        pointerId: e.pointerId,
        startX: e.clientX,
        startLeft: cur.left,
        startRight: cur.right,
      };
      setDraggingDivider(side);
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // ignore
      }
    },
    [],
  );

  const handleDividerPointerMove = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dividerDragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    const dx = e.clientX - drag.startX;
    const next =
      drag.side === "left"
        ? clampPaneWidths(drag.startLeft + dx, drag.startRight, window.innerWidth, "left")
        : clampPaneWidths(drag.startLeft, drag.startRight - dx, window.innerWidth, "right");
    latestPaneWidthsRef.current = next;
    setPaneWidths(next);
  }, []);

  const handleDividerPointerUp = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const drag = dividerDragRef.current;
      if (!drag || drag.pointerId !== e.pointerId) return;
      dividerDragRef.current = null;
      setDraggingDivider(null);
      try {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
      } catch {
        // ignore
      }
      persistPaneWidths(latestPaneWidthsRef.current);
    },
    [persistPaneWidths],
  );

  const handleDividerDoubleClick = useCallback(
    (side: "left" | "right") => {
      const cur = latestPaneWidthsRef.current;
      const next =
        side === "left"
          ? clampPaneWidths(DEFAULT_LEFT_PANE_W, cur.right, window.innerWidth, "left")
          : clampPaneWidths(cur.left, DEFAULT_RIGHT_PANE_W, window.innerWidth, "right");
      latestPaneWidthsRef.current = next;
      setPaneWidths(next);
      persistPaneWidths(next);
    },
    [persistPaneWidths],
  );

  // Reactively watch for Desktop WebView bridge
  useEffect(() => {
    return subscribeDesktopAdapter(adapter, (detected) => {
      setAdapter(detected);
    });
  }, [adapter]);

  useEffect(() => {
    return () => {
      customSkinCleanupRef.current?.();
    };
  }, []);

  const notify = useCallback((text: string, tone: ToastTone = "info") => {
    toastIdRef.current += 1;
    setToast({ id: toastIdRef.current, text, tone });
  }, []);

  const applyCloudDraftToWorkspace = useCallback(
    (rawDraft: B50Data, version: number, updatedAt: string | null) => {
      const normalized = normalizeB50Json(rawDraft);
      cloudDraftVersionRef.current = version;
      setCloudLastSyncedAt(updatedAt);
      setCloudSyncStatus("synced");
      setCloudConflict(null);
      suppressNextCloudSaveRef.current = true;
      setData(normalized);
      setSelectedSlideId(null);
      setSelectedKey("");
      try {
        localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(normalized));
      } catch {
        // ignore storage quota errors
      }
    },
    [],
  );

  const pushDraftToCloudNow = useCallback(
    async (
      draftData: B50Data,
      opts?: { tokenOverride?: string; force?: boolean },
    ): Promise<boolean> => {
      // Never overwrite cloud draft with an empty 0-song payload
      if (!hasB50Songs(draftData)) {
        return false;
      }
      const token = (opts?.tokenOverride ?? cloudTokenRef.current).trim() || undefined;
      setCloudSyncStatus("syncing");
      try {
        const res = await adapter.saveCloudDraft(draftData, {
          sessionToken: token,
          expectedVersion: opts?.force ? undefined : cloudDraftVersionRef.current,
          force: opts?.force,
        });
        if (res.ok) {
          cloudDraftVersionRef.current = res.version;
          setCloudLastSyncedAt(res.updatedAt);
          setCloudSyncStatus("synced");
          setCloudConflict(null);
          return true;
        }
        setCloudSyncStatus("conflict");
        setCloudConflict({
          version: res.version,
          updatedAt: res.updatedAt,
          b50: res.b50,
        });
        return false;
      } catch (err) {
        const status = (err as Error & { status?: number }).status;
        if (status === 401) {
          try {
            localStorage.removeItem(MSH_CLOUD_SESSION_KEY);
          } catch {
            // ignore
          }
          setCloudToken("");
          setCloudUser(null);
          setCloudSyncStatus("idle");
          setCloudConflict(null);
          cloudDraftVersionRef.current = undefined;
          notify("登录状态已失效，已切换至离线模式", "info");
          return false;
        }
        setCloudSyncStatus("error");
        return false;
      }
    },
    [adapter, notify],
  );

  // Hydrate unified BFF session + cloud draft on load (Bearer JWT OR same-origin HttpOnly cookie)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const hasMshCallback = Boolean(sessionStorage.getItem(MSH_OAUTH_STATE_KEY) && params.get("code"));
    if (hasMshCallback || oauthCallbackInFlightRef.current || cloudUserRef.current) return;

    const tok = cloudToken.trim();
    if (!tok && adapter.kind !== "web-official") return;

    let cancelled = false;
    (async () => {
      try {
        const me = await adapter.getCloudMe(tok || undefined);
        if (cancelled) return;
        setCloudUser(me.user);
        if (me.hasDraft === false) {
          cloudDraftVersionRef.current = 0;
          setCloudSyncStatus("idle");
          if (hasB50Songs(latestDataRef.current)) {
            setShowImport(false);
            setIsOnboardingImport(false);
          } else {
            setIsOnboardingImport(false);
            setShowImport(true);
          }
          return;
        }
        const draft = await adapter.getCloudDraft(tok || undefined);
        if (cancelled) return;
        if (draft.exists && draft.b50 && hasB50Songs(draft.b50)) {
          setShowImport(false);
          setIsOnboardingImport(false);
          applyCloudDraftToWorkspace(draft.b50, draft.version, draft.updatedAt);
          setSaveStatus("已恢复云端草稿");
        } else {
          cloudDraftVersionRef.current = 0;
          setCloudSyncStatus("idle");
          if (hasB50Songs(latestDataRef.current)) {
            setShowImport(false);
            setIsOnboardingImport(false);
          } else {
            setIsOnboardingImport(false);
            setShowImport(true);
          }
        }
      } catch (err) {
        if (cancelled) return;
        const status = (err as Error & { status?: number }).status;
        if (status === 401 && tok) {
          try {
            localStorage.removeItem(MSH_CLOUD_SESSION_KEY);
          } catch {
            // ignore
          }
          setCloudToken("");
          setCloudUser(null);
          setCloudSyncStatus("idle");
          cloudDraftVersionRef.current = undefined;
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [adapter, cloudToken, applyCloudDraftToWorkspace]);

  const handleLogoutCloud = useCallback(async () => {
    const tok = cloudTokenRef.current;
    if (cloudSaveTimerRef.current !== null) {
      window.clearTimeout(cloudSaveTimerRef.current);
      cloudSaveTimerRef.current = null;
    }
    await adapter.logoutCloudSession(tok || undefined);
    try {
      localStorage.removeItem(MSH_CLOUD_SESSION_KEY);
    } catch {
      // ignore
    }
    setCloudToken("");
    setCloudUser(null);
    setCloudSyncStatus("idle");
    setCloudLastSyncedAt(null);
    setCloudConflict(null);
    cloudDraftVersionRef.current = undefined;
    notify("已退出登录，当前为离线模式", "info");
  }, [adapter, notify]);

  const handleSyncLatestB50 = useCallback(() => {
    void startMshOAuthLogin("sync")
      .then((mode) => {
        if (mode === "external") {
          notify("已在默认浏览器中打开 maimai score hub 授权页，完成后将自动同步", "info");
        }
      })
      .catch((err) => {
        notify((err as Error).message || String(err), "error");
      });
  }, [notify]);

  const handleResolveConflictLoadCloud = useCallback(() => {
    if (!cloudConflict?.b50) {
      setCloudConflict(null);
      return;
    }
    applyCloudDraftToWorkspace(cloudConflict.b50, cloudConflict.version, cloudConflict.updatedAt);
    notify("已加载云端最新草稿", "success");
  }, [cloudConflict, applyCloudDraftToWorkspace, notify]);

  const handleResolveConflictOverwriteCloud = useCallback(async () => {
    if (!latestDataRef.current) return;
    setResolvingConflict(true);
    try {
      const ok = await pushDraftToCloudNow(latestDataRef.current, { force: true });
      if (ok) {
        notify("已使用本地草稿覆盖云端", "success");
      }
    } finally {
      setResolvingConflict(false);
    }
  }, [pushDraftToCloudNow, notify]);

  const applyFetchedMshB50 = useCallback(
    async (
      fresh: B50Data,
      label: string,
      opts: { intent: "login" | "sync" | "import"; sessionToken: string },
    ) => {
      if (opts.intent === "sync") {
        let baseData = latestDataRef.current ?? loadSavedDraftSync();
        if (!baseData && opts.sessionToken) {
          const remote = await adapter.getCloudDraft(opts.sessionToken).catch(() => null);
          if (remote?.exists && remote.b50 && hasB50Songs(remote.b50)) {
            baseData = normalizeB50Json(remote.b50);
            cloudDraftVersionRef.current = remote.version;
          }
        }
        const { merged, stats } = baseData
          ? smartMergeB50(baseData, fresh)
          : {
              merged: fresh,
              stats: {
                matchedSongs: 0,
                customizedPreserved: 0,
                addedSongs: fresh.b35.length + fresh.b15.length,
                removedSongs: 0,
              },
            };
        suppressNextCloudSaveRef.current = true;
        setData(merged);
        setSelectedSlideId(null);
        setSelectedKey("");
        try {
          localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(merged));
        } catch {
          // ignore
        }
        if (opts.sessionToken) {
          await pushDraftToCloudNow(merged, { tokenOverride: opts.sessionToken });
        }
        const okMsg =
          stats.customizedPreserved > 0
            ? `已同步最新 B50（保留 ${stats.customizedPreserved} 首单曲微调，新增 ${stats.addedSongs} 首）`
            : `已同步最新 B50（更新 ${stats.matchedSongs} 首，新增 ${stats.addedSongs} 首）`;
        setSaveStatus(okMsg);
        notify(okMsg, "success");
        return;
      }

      const localDraft = loadSavedDraftSync();
      const finalData = localDraft ? smartMergeB50(localDraft, fresh).merged : fresh;
      suppressNextCloudSaveRef.current = Boolean(opts.sessionToken);
      setData(finalData);
      setSelectedSlideId(null);
      setSelectedKey("");
      try {
        localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(finalData));
      } catch {
        // ignore
      }
      if (opts.sessionToken) {
        await pushDraftToCloudNow(finalData, { tokenOverride: opts.sessionToken, force: true });
      }
      const okMsg =
        opts.intent === "login"
          ? `已登录并导入 ${label} 的 B50 成绩`
          : `已从 maimai score hub 导入 ${label} 的 B50 成绩`;
      setSaveStatus(okMsg);
      notify(okMsg, "success");
      markOnboardingSeen();
      scheduleTourIfNeeded(false);
    },
    [adapter, markOnboardingSeen, notify, pushDraftToCloudNow, scheduleTourIfNeeded],
  );

  const processMshOAuthCallback = useCallback(
    (code: string | null, returnedState: string | null, oauthError: string | null, oauthErrorDesc: string | null) => {
      const rawIntent = sessionStorage.getItem(MSH_OAUTH_INTENT_KEY);
      const isCloudIntent = rawIntent === "cloud";

      if (oauthError) {
        clearMshOAuthSession();
        setCloudAuthLoading(false);
        const msg =
          oauthError === "access_denied"
            ? "已取消 maimai score hub 授权"
            : `maimai score hub 授权失败: ${oauthErrorDesc || oauthError}`;
        setSaveStatus(msg);
        notify(msg, "error");
        return;
      }

      if (!code) return;

      oauthCallbackInFlightRef.current = true;
      if (isCloudIntent) {
        setExportInitialView("cloud");
        setShowExport(true);
        setCloudAuthLoading(true);
        setSaveStatus("正在登录云端渲染服务...");
      } else if (rawIntent === "sync") {
        setSaveStatus("正在同步主站最新 B50 成绩...");
      } else {
        setSaveStatus("正在登录 maimai score hub 并同步数据...");
      }

      exchangeMshOAuthCode(code, returnedState)
        .then(async ({ accessToken, intent }) => {
          // Exchange MSH token for independent 30-day B50 Studio BFF HS256 JWT
          let sessionToken = "";
          let signedUser: CloudAuthUser | null = null;
          try {
            const session = await adapter.exchangeCloudSession(accessToken);
            sessionToken = session.token;
            signedUser = session.user;
            localStorage.setItem(MSH_CLOUD_SESSION_KEY, session.token);
            setCloudToken(session.token);
            setCloudUser(session.user);
          } catch (sessionErr) {
            if (intent === "cloud") {
              throw sessionErr;
            }
          }

          setShowImport(false);
          setIsOnboardingImport(false);

          const userName = signedUser?.displayName || signedUser?.username || "maimai score hub";

          if (intent === "cloud") {
            setSaveStatus(`已登录云端渲染：${userName}`);
            notify(`已登录 maimai score hub（${userName}）`, "success");
            return;
          }

          if (intent === "login" && sessionToken) {
            const draft = await adapter.getCloudDraft(sessionToken).catch(() => null);
            if (draft?.exists && draft.b50 && hasB50Songs(draft.b50)) {
              applyCloudDraftToWorkspace(draft.b50, draft.version, draft.updatedAt);
              const msg = `已登录并恢复云端草稿（${userName}）`;
              setSaveStatus(msg);
              notify(msg, "success");
              markOnboardingSeen();
              scheduleTourIfNeeded(false);
              return;
            }

            const { data: fresh, label, syncStatus } = await fetchMshOAuthB50(accessToken);
            if (!hasB50Songs(fresh)) {
              setPendingMshSync({
                accessToken,
                intent: "login",
                userName: label || userName,
                sessionToken,
                initialSyncStatus: syncStatus,
              });
              setSaveStatus("正在等待主站同步 B50 成绩...");
              return;
            }
            await applyFetchedMshB50(fresh, label, { intent: "login", sessionToken });
            return;
          }

          if (intent === "sync") {
            const { data: fresh, label, syncStatus } = await fetchMshOAuthB50(accessToken);
            if (!hasB50Songs(fresh)) {
              setPendingMshSync({
                accessToken,
                intent: "sync",
                userName: label || userName,
                sessionToken,
                initialSyncStatus: syncStatus,
              });
              setSaveStatus("主站暂未查到 B50 成绩，等待同步中...");
              return;
            }
            await applyFetchedMshB50(fresh, label, { intent: "sync", sessionToken });
            return;
          }

          // Standard import intent
          const { data: imported, label, syncStatus } = await fetchMshOAuthB50(accessToken);
          if (!hasB50Songs(imported)) {
            setPendingMshSync({
              accessToken,
              intent: "import",
              userName: label || userName,
              sessionToken,
              initialSyncStatus: syncStatus,
            });
            setSaveStatus("主站暂未查到 B50 成绩，等待同步中...");
            return;
          }
          await applyFetchedMshB50(imported, label, { intent: "import", sessionToken });
        })
        .catch((err) => {
          const errMsg = (err as Error).message || String(err);
          setSaveStatus(errMsg);
          notify(errMsg, "error");
        })
        .finally(() => {
          oauthCallbackInFlightRef.current = false;
          if (isCloudIntent) setCloudAuthLoading(false);
        });
    },
    [
      adapter,
      applyCloudDraftToWorkspace,
      applyFetchedMshB50,
      markOnboardingSeen,
      notify,
      scheduleTourIfNeeded,
    ],
  );

  const processGitHubOAuthCallback = useCallback(
    (opts: {
      code: string | null;
      returnedState: string | null;
      redirectUri: string;
      isGhInstallReturn: boolean;
      error?: string | null;
      errorDescription?: string | null;
    }) => {
      const expectedState = sessionStorage.getItem(GH_OAUTH_STATE_KEY);
      sessionStorage.removeItem(GH_OAUTH_STATE_KEY);
      const shouldOpenExport =
        opts.isGhInstallReturn || sessionStorage.getItem(GH_OAUTH_OPEN_EXPORT_KEY) === "1";
      sessionStorage.removeItem(GH_OAUTH_OPEN_EXPORT_KEY);

      if (shouldOpenExport) {
        setExportInitialView("github");
        setShowExport(true);
      }

      if (opts.error) {
        setGhOAuthLoading(false);
        const msg =
          opts.error === "access_denied"
            ? "已取消 GitHub 授权"
            : `GitHub 登录失败: ${opts.errorDescription || opts.error}`;
        setSaveStatus(msg);
        notify(msg, "error");
        return;
      }

      if (!opts.code) return;

      if (expectedState && opts.returnedState && expectedState !== opts.returnedState) {
        setGhOAuthLoading(false);
        setSaveStatus("GitHub OAuth state 校验失败");
        notify("GitHub 登录校验失败，请重试", "error");
        return;
      }

      setGhOAuthLoading(true);
      setSaveStatus("正在完成 GitHub 登录...");
      adapter
        .exchangeGitHubOAuth(opts.code, opts.redirectUri)
        .then(async (res) => {
          if (!res.access_token) {
            throw new Error(res.error_description || res.error || "GitHub OAuth 未返回 access_token");
          }
          const tok = res.access_token;
          localStorage.setItem(GH_TOKEN_STORAGE, tok);
          setGhToken(tok);
          const { getGitHubUser } = await import("./github-api");
          const user = await getGitHubUser(tok);
          setGhUser(user);
          setSaveStatus(`已连接 @${user.login}`);
          notify(
            opts.isGhInstallReturn ? "GitHub App 授权已更新" : `已登录 GitHub @${user.login}`,
            "success",
          );
        })
        .catch((err) => {
          const msg = `GitHub 登录失败: ${(err as Error).message}`;
          setSaveStatus(msg);
          notify(msg, "error");
        })
        .finally(() => {
          setGhOAuthLoading(false);
        });
    },
    [adapter, notify],
  );

  // Listen for system-browser OAuth callbacks relayed by desktop local bridge
  useEffect(() => {
    const onDesktopOAuth = (ev: Event) => {
      const detail = (ev as CustomEvent<DesktopOAuthCallbackDetail>).detail;
      if (!detail) return;
      if (detail.provider === "msh") {
        processMshOAuthCallback(
          detail.code ?? null,
          detail.state ?? null,
          detail.error ?? null,
          detail.errorDescription ?? null,
        );
      } else if (detail.provider === "github") {
        processGitHubOAuthCallback({
          code: detail.code ?? null,
          returnedState: detail.state ?? null,
          redirectUri: detail.redirectUri || "https://b50.bakapiano.com/",
          isGhInstallReturn: Boolean(detail.installationId || detail.setupAction),
          error: detail.error ?? null,
          errorDescription: detail.errorDescription ?? null,
        });
      }
    };
    window.addEventListener(DESKTOP_OAUTH_EVENT, onDesktopOAuth);
    return () => window.removeEventListener(DESKTOP_OAUTH_EVENT, onDesktopOAuth);
  }, [processMshOAuthCallback, processGitHubOAuthCallback]);

  // Handle OAuth `?code=...` / `?error=...` callbacks on page load:
  // 1) Relay desktop GitHub OAuth callbacks (`state=desktop.<port>.<nonce>`) from web to localhost
  // 2) Disambiguate maimai score hub PKCE OAuth before falling through to GitHub OAuth.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const code = params.get("code");
    const oauthError = params.get("error");
    const rawState = params.get("state") || "";

    // Relay Desktop GitHub OAuth callback from https://b50.bakapiano.com/ -> http://127.0.0.1:<port>/local-api/oauth/callback
    const desktopRelayMatch = rawState.match(/^desktop\.(\d{2,5})\.[A-Za-z0-9_-]{8,128}$/);
    if (
      desktopRelayMatch &&
      (code || oauthError) &&
      adapter.kind !== "desktop" &&
      window.location.hostname !== "127.0.0.1" &&
      window.location.hostname !== "localhost"
    ) {
      const targetPort = Number(desktopRelayMatch[1]);
      if (targetPort >= 1024 && targetPort <= 65535) {
        const relayParams = new URLSearchParams();
        if (code) relayParams.set("code", code);
        if (oauthError) relayParams.set("error", oauthError);
        const errDesc = params.get("error_description");
        if (errDesc) relayParams.set("error_description", errDesc);
        relayParams.set("state", rawState);
        const instId = params.get("installation_id");
        if (instId) relayParams.set("installation_id", instId);
        const setupAction = params.get("setup_action");
        if (setupAction) relayParams.set("setup_action", setupAction);
        window.location.replace(
          `http://127.0.0.1:${targetPort}/local-api/oauth/callback?${relayParams.toString()}`,
        );
        return;
      }
    }

    const hasMshPending = Boolean(sessionStorage.getItem(MSH_OAUTH_STATE_KEY));
    if (hasMshPending && (code || oauthError)) {
      const cleanUrl = `${window.location.origin}${window.location.pathname}`;
      window.history.replaceState({}, "", cleanUrl);
      processMshOAuthCallback(code, params.get("state"), oauthError, params.get("error_description"));
      return;
    }

    const isGhInstallReturn = params.has("installation_id") || params.has("setup_action");

    if (!code) {
      setGhOAuthLoading(false);
      if (isGhInstallReturn) {
        const cleanUrl = `${window.location.origin}${window.location.pathname.replace(/\/auth\/github\/callback$/, "/")}`;
        window.history.replaceState({}, "", cleanUrl);
        setExportInitialView("github");
        setShowExport(true);
        notify("GitHub App 授权已更新", "success");
      }
      const savedTok = localStorage.getItem(GH_TOKEN_STORAGE);
      if (savedTok) {
        void import("./github-api")
          .then(({ getGitHubUser }) => getGitHubUser(savedTok))
          .then((u) => setGhUser(u))
          .catch(() => {});
      }
      return;
    }

    const redirectUri = adapter.getOAuthRedirectUri();
    const cleanUrl = `${window.location.origin}${window.location.pathname.replace(/\/auth\/github\/callback$/, "/")}`;
    window.history.replaceState({}, "", cleanUrl);
    processGitHubOAuthCallback({
      code,
      returnedState: params.get("state"),
      redirectUri,
      isGhInstallReturn,
      error: oauthError,
      errorDescription: params.get("error_description"),
    });
  }, [adapter, notify, processGitHubOAuthCallback, processMshOAuthCallback]);

  const loadSampleData = async () => {
    const sampleUrl = `${import.meta.env.BASE_URL.replace(/\/+$/, "")}/sample-b50.json`;
    const res = await fetch(sampleUrl);
    const normalized = normalizeB50Json(await res.json());
    if (!normalized.skin?.id && !normalized.skin?.url) {
      normalized.skin = { id: "maigen-prism" };
      normalized.theme = { ...DEFAULT_THEME, ...(normalized.theme ?? {}), preset: "maigen-prism" };
    }
    setData(normalized);
    setSaveStatus("已加载演示数据");
  };

  useEffect(() => {
    const boot = async () => {
      const params = new URLSearchParams(window.location.search);
      const urlParam = params.get("importUrl");
      if (urlParam) {
        try {
          const imported = await importFromUrl(urlParam);
          setData(imported);
          setSaveStatus("已从 URL 自动导入");
          return;
        } catch {
          // fallback below
        }
      }

      const saved = localStorage.getItem(DRAFT_STORAGE_KEY);
      if (saved) {
        try {
          const parsed = normalizeB50Json(JSON.parse(saved));
          if (hasB50Songs(parsed)) {
            setData(parsed);
            setSaveStatus("已恢复本地草稿");
            return;
          }
        } catch {
          // ignore corrupted draft
        }
      }

      await loadSampleData();
    };
    void boot();
  }, []);

  // Debounced localStorage persistence (600ms) + synchronous flush on tab hide/close
  const flushDraftToStorage = useCallback((updateLabel: boolean) => {
    if (draftTimerRef.current !== null) {
      window.clearTimeout(draftTimerRef.current);
      draftTimerRef.current = null;
    }
    if (!draftDirtyRef.current || !latestDataRef.current) return;
    draftDirtyRef.current = false;
    try {
      localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(latestDataRef.current));
      if (updateLabel) {
        setSaveStatus(`已保存 ${new Date().toLocaleTimeString()}`);
      }
    } catch {
      if (updateLabel) {
        setSaveStatus("存储空间不足");
      }
    }
  }, []);

  useEffect(() => {
    const handleUnload = () => flushDraftToStorage(false);
    const handleVisibility = () => {
      if (document.visibilityState === "hidden") flushDraftToStorage(false);
    };
    window.addEventListener("beforeunload", handleUnload);
    document.addEventListener("visibilitychange", handleVisibility);
    return () => {
      window.removeEventListener("beforeunload", handleUnload);
      document.removeEventListener("visibilitychange", handleVisibility);
      flushDraftToStorage(false);
    };
  }, [flushDraftToStorage]);

  // 2-second debounced cloud draft auto-save while signed in
  useEffect(() => {
    if (!data || !cloudUser) return;
    if (!hydratedRef.current) return;
    if (suppressNextCloudSaveRef.current) {
      suppressNextCloudSaveRef.current = false;
      return;
    }
    if (cloudConflict) return;

    if (cloudSaveTimerRef.current !== null) {
      window.clearTimeout(cloudSaveTimerRef.current);
    }
    cloudSaveTimerRef.current = window.setTimeout(() => {
      cloudSaveTimerRef.current = null;
      if (!latestDataRef.current) return;
      void pushDraftToCloudNow(latestDataRef.current);
    }, 2000);

    return () => {
      if (cloudSaveTimerRef.current !== null) {
        window.clearTimeout(cloudSaveTimerRef.current);
        cloudSaveTimerRef.current = null;
      }
    };
  }, [data, cloudUser, cloudConflict, pushDraftToCloudNow]);

  useEffect(() => {
    latestDataRef.current = data;
    if (!data) return;
    if (!hydratedRef.current) {
      hydratedRef.current = true;
      return;
    }
    draftDirtyRef.current = true;
    if (draftTimerRef.current !== null) {
      window.clearTimeout(draftTimerRef.current);
    }
    draftTimerRef.current = window.setTimeout(() => {
      flushDraftToStorage(true);
    }, 600);
  }, [data, flushDraftToStorage]);

  const entryKey = getEntryKey;
  const playbackItems = useMemo(() => (data ? buildPlaybackOrder(data) : []), [data]);
  const timelineItems = useMemo(() => (data ? buildEditorTimeline(data) : []), [data]);
  const timelineItemsRef = useRef(timelineItems);
  timelineItemsRef.current = timelineItems;

  const allEntriesInOrder = useMemo(() => {
    if (!data) return [];
    const b35 = [...data.b35].sort((a, b) => b.rank - a.rank);
    const b15 = [...data.b15].sort((a, b) => b.rank - a.rank);
    return [...b35, ...b15];
  }, [data]);

  useEffect(() => {
    if (!data || selectedKey) return;
    const first = data.b15[0] ?? data.b35[0];
    if (first) setSelectedKey(entryKey(first));
  }, [data, selectedKey]);

  const activeEntry = useMemo(() => {
    return (
      allEntriesInOrder.find((e) => entryKey(e) === selectedKey) ??
      allEntriesInOrder[allEntriesInOrder.length - 1] ??
      null
    );
  }, [allEntriesInOrder, selectedKey]);
  const activeEntryRef = useRef<B50Entry | null>(null);
  activeEntryRef.current = activeEntry;
  const selectedSlideIdRef = useRef<string | null>(null);
  selectedSlideIdRef.current = selectedSlideId;

  const activePlayback = useMemo(() => {
    if (!activeEntry) return null;
    return playbackItems.find((p) => entryKey(p.entry) === entryKey(activeEntry)) ?? null;
  }, [activeEntry, playbackItems]);

  const updateEntry = useCallback((target: B50Entry, patch: Partial<B50Entry>) => {
    const targetKey = getEntryKey(target);
    const listKey = target.section;
    setData((prev) => {
      if (!prev) return prev;
      const updated = prev[listKey].map((item) =>
        getEntryKey(item) === targetKey ? { ...item, ...patch } : item,
      );
      return { ...prev, [listKey]: updated };
    });
  }, []);

  const handleUpdateSettings = useCallback((patch: Partial<B50RenderSettings>) => {
    setData((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        settings: { ...prev.settings, ...patch },
      };
    });
  }, []);

  const handleReorderTimeline = useCallback(
    (srcItemId: string, dstItemId: string, position: "before" | "after") => {
      if (srcItemId === dstItemId) return;
      setData((prev) => {
        if (!prev) return prev;
        const list = buildEditorTimeline(prev);
        const fromIdx = list.findIndex((it) => it.itemId === srcItemId);
        if (fromIdx < 0) return prev;
        const [moved] = list.splice(fromIdx, 1);
        const toIdx = list.findIndex((it) => it.itemId === dstItemId);
        if (toIdx < 0) return prev;
        const insertIdx = position === "after" ? toIdx + 1 : toIdx;
        list.splice(insertIdx, 0, moved);
        const nextTimeline: TimelineItemRef[] = list.map((it) => it.ref);
        return {
          ...prev,
          timeline: nextTimeline,
        };
      });
    },
    [],
  );

  const handleUpdateSlide = useCallback(
    (slideId: string, updater: (prev: SlideCardConfig) => SlideCardConfig) => {
      setData((prev) => {
        if (!prev) return prev;
        const slides = (prev.slides ?? []).map((s) =>
          s.id === slideId ? updater(s) : s,
        );
        return { ...prev, slides };
      });
    },
    [],
  );

  const handleSelectSong = useCallback((key: string) => {
    setSelectedSlideId(null);
    setSelectedKey(key);
  }, []);

  const handleSelectSlide = useCallback((slideId: string) => {
    setSelectedSlideId(slideId);
  }, []);

  const handleAddTextSlide = useCallback(() => {
    const newSlide = createDefaultTextSlide();
    const newId = newSlide.id!;
    setData((prev) => {
      if (!prev) return prev;
      const curItems = buildEditorTimeline(prev);
      const curSelectedItemId = selectedSlideIdRef.current
        ? `slide:${selectedSlideIdRef.current}`
        : activeEntryRef.current
          ? `song:${getEntryKey(activeEntryRef.current)}`
          : null;
      const curIdx = curSelectedItemId
        ? curItems.findIndex((it) => it.itemId === curSelectedItemId)
        : -1;
      const refs: TimelineItemRef[] = curItems.map((it) => it.ref);
      const insertAt = curIdx >= 0 ? curIdx + 1 : 0;
      refs.splice(insertAt, 0, { type: "slide", slideId: newId });
      return {
        ...prev,
        slides: [...(prev.slides ?? []), newSlide],
        timeline: refs,
      };
    });
    setSelectedSlideId(newId);
  }, []);

  const handleDeleteSlide = useCallback((slideId: string) => {
    setData((prev) => {
      if (!prev) return prev;
      const nextSlides = (prev.slides ?? []).filter((s) => s.id !== slideId);
      const nextTimeline = (prev.timeline ?? []).filter(
        (ref) => !(ref.type === "slide" && ref.slideId === slideId),
      );
      return {
        ...prev,
        slides: nextSlides,
        timeline: nextTimeline,
      };
    });
    setSelectedSlideId((prev) => (prev === slideId ? null : prev));
  }, []);

  const handleToggleHidden = useCallback(
    (entry: B50Entry) => {
      updateEntry(entry, { hidden: !entry.hidden });
    },
    [updateEntry],
  );

  const handleChangeClipStart = useCallback(
    (sec: number | undefined) => {
      if (activeEntryRef.current) {
        updateEntry(activeEntryRef.current, { clipStartSec: sec });
      }
    },
    [updateEntry],
  );

  const handleCommitComment = useCallback(
    (nextComment: string) => {
      if (activeEntryRef.current) {
        updateEntry(activeEntryRef.current, { comment: nextComment });
      }
    },
    [updateEntry],
  );

  const clearCustomSkin = () => {
    customSkinCleanupRef.current?.();
    customSkinCleanupRef.current = null;
    setCustomSkin(null);
    setCustomSkinZip(null);
    setSkinVersion((v) => v + 1);
  };

  // Hydrate built-in skin static assets progressively and strictly on-demand for the active clip/slide
  const activeBuiltinSkinId = customSkin
    ? null
    : resolveBuiltinSkinId(data?.skin?.id || data?.theme?.preset);
  const activeUserRating = data?.user?.rating;

  const ensureActiveSkinForView = useCallback(
    (req: SkinViewRequirement) => {
      if (!activeBuiltinSkinId) return;
      const targetId = activeBuiltinSkinId;
      const applyBundle = (bundle: { manifest: SkinManifest; assets: SkinLoadedAssets }) => {
        setBuiltinBundle({ id: targetId, ...bundle });
        setSkinVersion((v) => v + 1);
      };
      void ensureBuiltinSkinAssetsForView(targetId, req, applyBundle);
    },
    [activeBuiltinSkinId],
  );

  useEffect(() => {
    if (!activeBuiltinSkinId) return;
    let cancelled = false;
    let applied = false;
    const targetId = activeBuiltinSkinId;
    const applyBundle = (bundle: { manifest: SkinManifest; assets: SkinLoadedAssets }) => {
      if (cancelled) return;
      applied = true;
      setBuiltinBundle({ id: targetId, ...bundle });
      setSkinVersion((v) => v + 1);
    };
    void ensureBuiltinSkinAssetsForView(
      targetId,
      {
        entry: selectedSlideId ? null : activeEntry,
        needsIntroBg: Boolean(selectedSlideId),
        userRating: activeUserRating,
      },
      applyBundle,
    ).then((bundle) => {
      if (cancelled || applied) return;
      applyBundle(bundle);
    });
    return () => {
      cancelled = true;
    };
  }, [activeBuiltinSkinId, activeEntry, selectedSlideId, activeUserRating]);

  const activeSlide = useMemo(() => {
    if (!selectedSlideId || !data) return null;
    return (data.slides ?? []).find((s) => s.id === selectedSlideId) ?? null;
  }, [selectedSlideId, data]);

  const activeSlidePreview = useMemo(
    () => (activeSlide ? { kind: "op" as const, slide: activeSlide } : null),
    [activeSlide],
  );

  const activeSongKey = activeEntry ? entryKey(activeEntry) : null;

  useEffect(() => {
    setClipDurationDraft(null);
  }, [activeSongKey, data?.settings.clipDurationSec]);

  // Auto-dismiss unified site-wide toast banner
  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 4500);
    return () => window.clearTimeout(t);
  }, [toast]);

  if (!data) {
    return (
      <div className="flex h-screen w-screen items-center justify-center bg-background text-xs text-muted-foreground">
        正在初始化 maimai DX B50 Video Studio...
      </div>
    );
  }

  const theme = { ...DEFAULT_THEME, ...(data.theme ?? {}) };
  const settings = { ...DEFAULT_SETTINGS, ...data.settings };
  const activeSkinId = customSkin
    ? customSkin.manifest.id
    : resolveBuiltinSkinId(data.skin?.id || theme.preset);
  const activeSkinManifest =
    customSkin?.manifest ??
    (builtinBundle?.id === activeSkinId
      ? builtinBundle.manifest
      : getBuiltinSkinManifest(activeSkinId));
  const activeSkinAssets =
    customSkin?.assets ??
    (builtinBundle?.id === activeSkinId ? builtinBundle.assets : EMPTY_SKIN_ASSETS);

  // === Reusable Panel Sections ===

  const renderSongInspector = () => {
    if (!activeEntry) return null;

    const stepBtnClass =
      "flex h-10 items-center justify-center rounded-lg border border-border bg-secondary/80 font-mono text-xs font-semibold tabular-nums text-foreground transition-colors hover:bg-secondary active:scale-95 cursor-pointer select-none";

    const adjustClipStart = (deltaSec: number) => {
      const liveAutoStart =
        typeof window !== "undefined" &&
        typeof window.__B50_STAGE_DEBUG__?.clipStartSec === "number" &&
        Number.isFinite(window.__B50_STAGE_DEBUG__.clipStartSec)
          ? window.__B50_STAGE_DEBUG__.clipStartSec
          : 0;
      const base = activeEntry.clipStartSec ?? liveAutoStart;
      const next = Math.max(0, Math.round((base + deltaSec) * 10) / 10);
      updateEntry(activeEntry, { clipStartSec: next });
    };

    const adjustClipDuration = (deltaSec: number) => {
      const cur = activeEntry.clipDurationSec ?? settings.clipDurationSec;
      const next = Math.min(30, Math.max(3, Math.round(cur + deltaSec)));
      setClipDurationDraft(null);
      updateEntry(activeEntry, {
        clipDurationSec: next === settings.clipDurationSec ? undefined : next,
      });
    };

    return (
      <div className="space-y-3.5">
        {isMobile ? (
          <div className="space-y-3" data-testid="mobile-clip-stepper">
            {/* Row 1: 起点（秒） */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label className="text-[11px] font-medium text-muted-foreground">起点（秒）</label>
                <button
                  type="button"
                  data-testid="mobile-auto-clip-btn"
                  disabled={activeEntry.clipStartSec === undefined}
                  onClick={() => updateEntry(activeEntry, { clipStartSec: undefined })}
                  className="text-[11px] font-medium text-sky-600 transition-opacity hover:underline disabled:opacity-40 dark:text-sky-400 cursor-pointer disabled:cursor-default"
                  title="恢复按 Note 密度自动裁剪起点"
                >
                  自动裁剪
                </button>
              </div>
              <div className="grid grid-cols-[44px_44px_minmax(0,1fr)_44px_44px] gap-1.5">
                <button
                  type="button"
                  data-testid="mobile-start-minus5"
                  onClick={() => adjustClipStart(-5)}
                  className={stepBtnClass}
                >
                  -5
                </button>
                <button
                  type="button"
                  data-testid="mobile-start-minus1"
                  onClick={() => adjustClipStart(-1)}
                  className={stepBtnClass}
                >
                  -1
                </button>
                <Input
                  type="number"
                  step="0.5"
                  min="0"
                  placeholder="自动裁剪"
                  data-testid="mobile-start-input"
                  className="h-10 text-center font-mono tabular-nums"
                  value={activeEntry.clipStartSec ?? ""}
                  onChange={(e) =>
                    updateEntry(activeEntry, {
                      clipStartSec:
                        e.target.value === ""
                          ? undefined
                          : Math.max(0, Math.round(Number(e.target.value) * 10) / 10),
                    })
                  }
                />
                <button
                  type="button"
                  data-testid="mobile-start-plus1"
                  onClick={() => adjustClipStart(1)}
                  className={stepBtnClass}
                >
                  +1
                </button>
                <button
                  type="button"
                  data-testid="mobile-start-plus5"
                  onClick={() => adjustClipStart(5)}
                  className={stepBtnClass}
                >
                  +5
                </button>
              </div>
            </div>

            {/* Row 2: 时长（秒） */}
            <div className="space-y-1.5">
              <label className="text-[11px] font-medium text-muted-foreground">时长（秒）</label>
              <div className="grid grid-cols-[44px_44px_minmax(0,1fr)_44px_44px] gap-1.5">
                <button
                  type="button"
                  data-testid="mobile-dur-minus5"
                  onClick={() => adjustClipDuration(-5)}
                  className={stepBtnClass}
                >
                  -5
                </button>
                <button
                  type="button"
                  data-testid="mobile-dur-minus1"
                  onClick={() => adjustClipDuration(-1)}
                  className={stepBtnClass}
                >
                  -1
                </button>
                <Input
                  type="number"
                  step="1"
                  min="3"
                  max="30"
                  data-testid="song-clip-duration-input"
                  className="h-10 text-center font-mono tabular-nums"
                  value={clipDurationDraft ?? String(activeEntry.clipDurationSec ?? settings.clipDurationSec)}
                  onChange={(e) => {
                    const raw = e.target.value;
                    setClipDurationDraft(raw);
                    if (raw.trim() === "") return;
                    const parsed = Number(raw);
                    if (!Number.isFinite(parsed)) return;
                    if (parsed >= 3 && parsed <= 30) {
                      updateEntry(activeEntry, {
                        clipDurationSec: parsed === settings.clipDurationSec ? undefined : parsed,
                      });
                    }
                  }}
                  onBlur={() => {
                    if (clipDurationDraft !== null) {
                      if (clipDurationDraft.trim() === "") {
                        updateEntry(activeEntry, { clipDurationSec: undefined });
                      } else {
                        const parsed = Number(clipDurationDraft);
                        if (Number.isFinite(parsed)) {
                          const clamped = Math.min(30, Math.max(3, Math.round(parsed)));
                          updateEntry(activeEntry, {
                            clipDurationSec: clamped === settings.clipDurationSec ? undefined : clamped,
                          });
                        }
                      }
                      setClipDurationDraft(null);
                    }
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.currentTarget.blur();
                    }
                  }}
                />
                <button
                  type="button"
                  data-testid="mobile-dur-plus1"
                  onClick={() => adjustClipDuration(1)}
                  className={stepBtnClass}
                >
                  +1
                </button>
                <button
                  type="button"
                  data-testid="mobile-dur-plus5"
                  onClick={() => adjustClipDuration(5)}
                  className={stepBtnClass}
                >
                  +5
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-2.5">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-1">
                <label className="text-[11px] font-medium text-muted-foreground">起点</label>
                <button
                  type="button"
                  disabled={activeEntry.clipStartSec === undefined}
                  onClick={() => updateEntry(activeEntry, { clipStartSec: undefined })}
                  className="text-[10.5px] font-medium text-sky-600 transition-opacity hover:underline disabled:opacity-40 dark:text-sky-400 cursor-pointer disabled:cursor-default"
                  title="恢复按 Note 密度自动裁剪起点"
                >
                  自动裁剪
                </button>
              </div>
              <Input
                type="number"
                step="0.5"
                min="0"
                placeholder="自动裁剪"
                value={activeEntry.clipStartSec ?? ""}
                onChange={(e) =>
                  updateEntry(activeEntry, {
                    clipStartSec: e.target.value === "" ? undefined : Number(e.target.value),
                  })
                }
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-[11px] font-medium text-muted-foreground">时长（秒）</label>
              <Input
                type="number"
                step="1"
                min="3"
                max="30"
                data-testid="song-clip-duration-input"
                value={clipDurationDraft ?? String(activeEntry.clipDurationSec ?? settings.clipDurationSec)}
                onChange={(e) => {
                  const raw = e.target.value;
                  setClipDurationDraft(raw);
                  if (raw.trim() === "") return;
                  const parsed = Number(raw);
                  if (!Number.isFinite(parsed)) return;
                  if (parsed >= 3 && parsed <= 30) {
                    updateEntry(activeEntry, {
                      clipDurationSec: parsed === settings.clipDurationSec ? undefined : parsed,
                    });
                  }
                }}
                onBlur={() => {
                  if (clipDurationDraft !== null) {
                    if (clipDurationDraft.trim() === "") {
                      updateEntry(activeEntry, { clipDurationSec: undefined });
                    } else {
                      const parsed = Number(clipDurationDraft);
                      if (Number.isFinite(parsed)) {
                        const clamped = Math.min(30, Math.max(3, Math.round(parsed)));
                        updateEntry(activeEntry, {
                          clipDurationSec: clamped === settings.clipDurationSec ? undefined : clamped,
                        });
                      }
                    }
                    setClipDurationDraft(null);
                  }
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.currentTarget.blur();
                  }
                }}
              />
            </div>
          </div>
        )}

        <BufferedCommentField
          syncKey={entryKey(activeEntry)}
          value={activeEntry.comment ?? ""}
          onCommit={handleCommitComment}
        />

        <div
          className="space-y-2 rounded-lg border border-border bg-secondary p-3"
          data-testid="comment-font-size-control"
        >
          <div className="flex items-center justify-between gap-2 text-[11px]">
            <span className="font-medium text-muted-foreground">评语字号</span>
            <div className="flex items-center gap-1">
              <input
                type="number"
                min={12}
                max={96}
                step={1}
                aria-label="评语字号"
                data-testid="comment-font-size-input"
                value={commentFontDraft ?? String(theme.commentFontSize ?? 22)}
                onChange={(e) => {
                  const raw = e.target.value;
                  setCommentFontDraft(raw);
                  if (raw.trim() === "") return;
                  const parsed = Number(raw);
                  if (!Number.isFinite(parsed)) return;
                  if (parsed >= 12 && parsed <= 96) {
                    setData({ ...data, theme: { ...theme, commentFontSize: Math.round(parsed) } });
                  }
                }}
                onBlur={() => {
                  if (commentFontDraft !== null) {
                    const parsed = Number(commentFontDraft);
                    if (Number.isFinite(parsed) && commentFontDraft.trim() !== "") {
                      const clamped = Math.min(96, Math.max(12, Math.round(parsed)));
                      setData({ ...data, theme: { ...theme, commentFontSize: clamped } });
                    }
                    setCommentFontDraft(null);
                  }
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.currentTarget.blur();
                  }
                }}
                className="h-7 sm:h-6 w-16 sm:w-14 rounded-[4px] border border-input bg-background px-1.5 text-right font-mono text-[11px] font-semibold tabular-nums text-foreground focus:outline-none focus:ring-1 focus:ring-ring"
              />
              <span className="font-mono text-[11px] text-muted-foreground">px</span>
            </div>
          </div>
          <Slider
            min={14}
            max={80}
            step={1}
            value={[Math.min(80, Math.max(14, theme.commentFontSize ?? 22))]}
            onValueChange={([v]) => {
              setCommentFontDraft(null);
              setData({ ...data, theme: { ...theme, commentFontSize: v } });
            }}
          />
        </div>

        <div className="space-y-2 rounded-lg border border-border bg-secondary p-3">
          <div className="flex items-center justify-between text-[11px]">
            <span className="font-medium text-muted-foreground">note 流速</span>
            <span className="font-mono font-semibold text-foreground">
              {(activeEntry.hiSpeed ?? settings.hiSpeed).toFixed(2)}
            </span>
          </div>
          <Slider
            min={4}
            max={9.5}
            step={0.25}
            value={[activeEntry.hiSpeed ?? settings.hiSpeed]}
            onValueChange={([val]) => updateEntry(activeEntry, { hiSpeed: val })}
          />
        </div>

        <div className="flex items-center justify-between rounded-lg border border-border bg-secondary px-3 py-2.5 text-xs">
          <span>隐藏此曲</span>
          <Switch
            checked={Boolean(activeEntry.hidden)}
            onCheckedChange={(checked) => updateEntry(activeEntry, { hidden: checked })}
          />
        </div>
      </div>
    );
  };

  const renderSkinInspector = () => (
    <div className="space-y-3.5">
      <div className="space-y-2.5" data-testid="skin-selector-list">
        {FLAGSHIP_SKINS.map((preset) => {
          const active = !customSkin && activeSkinId === preset.id;
          return (
            <button
              key={preset.id}
              type="button"
              data-testid={`skin-card-${preset.id}`}
              className={`group w-full overflow-hidden rounded-lg border text-left transition-all cursor-pointer ${
                active
                  ? "border-foreground ring-1 ring-foreground/25 bg-accent"
                  : "border-border bg-secondary/60 hover:border-[var(--border-strong)] hover:bg-secondary"
              }`}
              onClick={() => {
                clearCustomSkin();
                setData({
                  ...data,
                  theme: { ...theme, preset: preset.id },
                  skin: { id: preset.id },
                });
              }}
            >
              <div className="relative aspect-video w-full overflow-hidden bg-zinc-900">
                <img
                  src={`${import.meta.env.BASE_URL}skins/previews/${preset.id}.webp`}
                  alt={preset.name}
                  draggable={false}
                  loading="lazy"
                  data-testid={`skin-preview-${preset.id}`}
                  className="block h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.02]"
                />
              </div>
              <div className="flex items-center justify-between gap-2 px-2.5 py-2">
                <span className="truncate text-xs font-semibold text-foreground">{preset.name}</span>
                <span
                  className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${
                    active
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-[var(--border-strong)]"
                  }`}
                >
                  {active && <Check className="h-2.5 w-2.5" />}
                </span>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );

  const activeSlideTimelineIndex = selectedSlideId
    ? timelineItems.findIndex(
        (it) => it.kind === "slide" && it.slideId === selectedSlideId,
      )
    : -1;

  const activeSlideBgmKind = activeSlide
    ? resolveSlideBgmKind(activeSlide, activeSlideTimelineIndex, timelineItems.length)
    : "opening";

  const activeSlideAutoBgmKind = activeSlide
    ? resolveSlideBgmKind(
        { ...activeSlide, bgm: "auto" },
        activeSlideTimelineIndex,
        timelineItems.length,
      )
    : "opening";

  const stageElement = (
    <StagePreview
      adapter={adapter}
      data={data}
      activeEntry={activeEntry}
      orderIndex={activePlayback?.orderIndex ?? 1}
      totalVisible={playbackItems.length}
      previewSlide={activeSlidePreview}
      slideBgmKind={activeSlideBgmKind}
      skinManifest={activeSkinManifest}
      skinAssets={activeSkinAssets}
      skinVersion={skinVersion}
      compact={isMobile}
      onChangeClipStart={handleChangeClipStart}
      onPlayingChange={setIsStagePlaying}
    />
  );

  const inspectorWaterfall = (
    <div
      className="divide-y divide-border"
      data-testid="right-inspector-waterfall"
    >
      {/* Section 1: Contextual Selection (Song OR Text Slide) */}
      <section className="p-4 space-y-3" data-testid="inspector-section-selection">
        {activeSlide && selectedSlideId ? (
          <SlideEditorSection
            slideId={selectedSlideId}
            slide={activeSlide}
            autoResolvedBgm={activeSlideAutoBgmKind}
            onUpdateSlide={handleUpdateSlide}
            onDeleteSlide={handleDeleteSlide}
          />
        ) : (
          <>
            <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
              <Disc3 className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
              <span>单曲设置</span>
            </div>
            {renderSongInspector()}
          </>
        )}
      </section>

      {/* Section 2: Skin Appearance */}
      <section className="p-4 space-y-3" data-testid="inspector-section-skin">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
          <Palette className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
          <span>皮肤外观</span>
        </div>
        {renderSkinInspector()}
      </section>

      {/* Section 3: Chart & Audio Effects (Live Preview + Export Settings) */}
      <section className="p-4 space-y-3" data-testid="inspector-section-chart-audio">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
          <SlidersHorizontal className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
          <span>谱面与音效</span>
        </div>

        <div className="space-y-3">
          <div className="space-y-1.5">
            <label className="text-[11px] font-medium text-muted-foreground">谱面镜像</label>
            <Select
              value={settings.mirrorMode ?? "none"}
              onValueChange={(v) => handleUpdateSettings({ mirrorMode: v as MirrorModeOption })}
            >
              <SelectTrigger className="h-8 text-xs" data-testid="inspector-mirror-select">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">关闭（原谱）</SelectItem>
                <SelectItem value="horizontal">左右镜像</SelectItem>
                <SelectItem value="vertical">上下镜像</SelectItem>
                <SelectItem value="rotate180">旋转 180°</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2 rounded-lg border border-border bg-secondary p-3">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-medium text-muted-foreground">音频偏移</span>
              <span className="font-mono font-semibold text-foreground tabular-nums">
                {(settings.musicOffsetMs ?? 0) > 0
                  ? `+${settings.musicOffsetMs}`
                  : settings.musicOffsetMs ?? 0}
                ms
              </span>
            </div>
            <Slider
              min={-200}
              max={200}
              step={5}
              value={[settings.musicOffsetMs ?? 0]}
              onValueChange={([v]) => handleUpdateSettings({ musicOffsetMs: v })}
            />
          </div>

          <div className="space-y-2.5 rounded-lg border border-border bg-secondary p-3">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-medium text-muted-foreground">原曲音量</span>
                <span className="font-mono font-semibold text-foreground tabular-nums">
                  {Math.round(settings.musicVolume * 100)}%
                </span>
              </div>
              <Slider
                min={0}
                max={1}
                step={0.05}
                value={[settings.musicVolume]}
                onValueChange={([v]) => handleUpdateSettings({ musicVolume: v })}
              />
            </div>
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-medium text-muted-foreground">打击音</span>
                <span className="font-mono font-semibold text-foreground tabular-nums">
                  {Math.round(settings.sfxVolume * 100)}%
                </span>
              </div>
              <Slider
                min={0}
                max={1}
                step={0.05}
                value={[settings.sfxVolume]}
                onValueChange={([v]) => handleUpdateSettings({ sfxVolume: v })}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between rounded-lg border border-border bg-secondary px-3 py-2 text-xs">
              <span>Touch 烟花</span>
              <Switch
                checked={settings.showFireworks !== false}
                onCheckedChange={(v) => handleUpdateSettings({ showFireworks: v })}
              />
            </div>
            <div className="flex items-center justify-between rounded-lg border border-border bg-secondary px-3 py-2 text-xs">
              <span>打击光效</span>
              <Switch
                checked={settings.showHitEffect !== false}
                onCheckedChange={(v) => handleUpdateSettings({ showHitEffect: v })}
              />
            </div>
            <div className="flex items-center justify-between rounded-lg border border-border bg-secondary px-3 py-2 text-xs">
              <span>粉色星头</span>
              <Switch
                checked={Boolean(settings.pinkSlideStart)}
                onCheckedChange={(v) => handleUpdateSettings({ pinkSlideStart: v })}
              />
            </div>
          </div>
        </div>
      </section>
    </div>
  );

  if (showExport) {
    return (
      <>
        <Suspense
          fallback={
            <div className="flex h-dvh w-screen items-center justify-center bg-background text-xs text-muted-foreground">
              正在加载导出页面...
            </div>
          }
        >
          <ExportPage
            adapter={adapter}
            data={data}
            customSkinZip={customSkinZip}
            ghToken={ghToken}
            ghUser={ghUser}
            ghOAuthLoading={ghOAuthLoading}
            cloudToken={cloudToken}
            cloudAuthLoading={cloudAuthLoading}
            uiTheme={uiTheme}
            initialView={exportInitialView}
            onToggleUiTheme={() => setUiTheme((t) => (t === "dark" ? "light" : "dark"))}
            onSetGhAuth={(tok, user) => {
              setGhToken(tok);
              setGhUser(user);
            }}
            onSetCloudToken={(tok) => {
              if (tok) {
                localStorage.setItem(MSH_CLOUD_SESSION_KEY, tok);
              } else {
                localStorage.removeItem(MSH_CLOUD_SESSION_KEY);
                setCloudUser(null);
                setCloudSyncStatus("idle");
                setCloudLastSyncedAt(null);
                setCloudConflict(null);
                cloudDraftVersionRef.current = undefined;
              }
              setCloudToken(tok);
            }}
            onUpdateSettings={handleUpdateSettings}
            onNotify={notify}
            onBackToEditor={() => setShowExport(false)}
          />
        </Suspense>
        <ToastBar toast={toast} onClose={() => setToast(null)} />
      </>
    );
  }

  return (
    <div className="flex h-dvh w-screen flex-col overflow-hidden bg-background text-foreground">
      {/* Top Pro Studio Header (Desktop + Mobile adaptive) */}
      <header className="flex h-12 shrink-0 items-center justify-between gap-2 border-b border-border bg-card px-3 lg:px-4">
        <div
          className="inline-flex items-center gap-2.5 min-w-0"
          data-testid="header-brand-title"
        >
          <img
            src={`${import.meta.env.BASE_URL}favicon.webp`}
            alt="maimai score hub"
            data-testid="header-brand-logo"
            className="h-8 w-8 shrink-0 rounded-lg object-cover"
          />
          <span className="truncate text-[15px] font-bold tracking-tight text-foreground">
            <span className="hidden lg:inline">maimai score hub - </span>
            B50 Studio
          </span>
        </div>

        <div className="flex items-center gap-1 sm:gap-1.5" data-testid="header-actions">
          <Button
            variant="ghost"
            size="icon"
            className="h-7 w-7 sm:h-8 sm:w-8"
            onClick={() => setUiTheme((t) => (t === "dark" ? "light" : "dark"))}
            title={uiTheme === "dark" ? "切换至清爽亮色模式" : "切换至炭黑专业模式"}
            data-testid="theme-toggle-btn"
          >
            {uiTheme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </Button>

          <Button
            variant="ghost"
            size="icon"
            className="h-7 w-7 sm:h-8 sm:w-8"
            onClick={() => {
              setShowImport(false);
              setShowTour(true);
            }}
            title="使用引导"
            aria-label="使用引导"
            data-testid="tour-replay-btn"
          >
            <HelpCircle className="h-4 w-4" />
          </Button>

          {cloudUser ? (
            <AccountMenu
              user={cloudUser}
              syncStatus={cloudSyncStatus}
              lastSyncedAt={cloudLastSyncedAt}
              onSyncLatestB50={handleSyncLatestB50}
              onOpenImport={() => {
                setIsOnboardingImport(false);
                setShowImport(true);
              }}
              onLogout={() => void handleLogoutCloud()}
            />
          ) : (
            <Button
              variant="outline"
              size="sm"
              className="px-2 sm:px-2.5 lg:w-[96px] justify-center"
              onClick={() => {
                setIsOnboardingImport(false);
                setShowImport(true);
              }}
              data-testid="open-import-btn"
            >
              <Upload className="h-3.5 w-3.5" />
              <span>导入数据</span>
            </Button>
          )}

          <Button
            variant="default"
            size="sm"
            className="px-2 sm:px-2.5 lg:w-[96px] justify-center"
            onClick={() => {
              setExportInitialView("select");
              setShowExport(true);
            }}
            data-testid="open-export-btn"
            data-tour="export-btn"
          >
            <Download className="h-3.5 w-3.5" />
            <span>导出视频</span>
          </Button>
        </div>
      </header>

      {/* Main Workspace: Desktop 3-Pane (Resizable) vs Mobile Carousel Dock */}
      {!isMobile ? (
        <div
          className={`flex flex-1 min-h-0 overflow-hidden ${
            draggingDivider ? "select-none cursor-col-resize" : ""
          }`}
        >
          {/* Left Unified Timeline */}
          <aside
            data-testid="desktop-left-pane"
            data-tour="timeline"
            style={{ width: effectivePaneWidths.left }}
            className="shrink-0 bg-card flex flex-col min-h-0"
          >
            <TimelineSidebar
              adapter={adapter}
              timelineItems={timelineItems}
              activeSongKey={activeSongKey}
              selectedSlideId={selectedSlideId}
              onSelectSong={handleSelectSong}
              onSelectSlide={handleSelectSlide}
              onAddTextSlide={handleAddTextSlide}
              onDeleteSlide={handleDeleteSlide}
              onToggleHidden={handleToggleHidden}
              onReorderTimeline={handleReorderTimeline}
            />
          </aside>

          {/* Draggable Left Split Divider */}
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label="调整左侧播放列表宽度"
            data-testid="left-pane-divider"
            onPointerDown={(e) => handleDividerPointerDown("left", e)}
            onPointerMove={handleDividerPointerMove}
            onPointerUp={handleDividerPointerUp}
            onPointerCancel={handleDividerPointerUp}
            onDoubleClick={() => handleDividerDoubleClick("left")}
            title="拖动调整宽度，双击恢复默认"
            className="group relative z-20 w-0 shrink-0 cursor-col-resize select-none"
          >
            <div className="absolute inset-y-0 -left-1 -right-1 flex justify-center">
              <div
                className={`h-full transition-colors ${
                  draggingDivider === "left"
                    ? "w-[2px] bg-sky-500"
                    : "w-px bg-border group-hover:w-[2px] group-hover:bg-sky-500/80"
                }`}
              />
            </div>
          </div>

          {/* Center Pure Canvas Stage */}
          {stageElement}

          {/* Draggable Right Split Divider */}
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label="调整右侧设置栏宽度"
            data-testid="right-pane-divider"
            onPointerDown={(e) => handleDividerPointerDown("right", e)}
            onPointerMove={handleDividerPointerMove}
            onPointerUp={handleDividerPointerUp}
            onPointerCancel={handleDividerPointerUp}
            onDoubleClick={() => handleDividerDoubleClick("right")}
            title="拖动调整宽度，双击恢复默认"
            className="group relative z-20 w-0 shrink-0 cursor-col-resize select-none"
          >
            <div className="absolute inset-y-0 -left-1 -right-1 flex justify-center">
              <div
                className={`h-full transition-colors ${
                  draggingDivider === "right"
                    ? "w-[2px] bg-sky-500"
                    : "w-px bg-border group-hover:w-[2px] group-hover:bg-sky-500/80"
                }`}
              />
            </div>
          </div>

          {/* Right Inspector: Smooth Vertical NLE Waterfall (Section 1 Selection + Section 2 Skin) */}
          <aside
            data-testid="desktop-right-pane"
            data-tour="inspector"
            style={{ width: effectivePaneWidths.right }}
            className="shrink-0 bg-card flex flex-col min-h-0"
          >
            <div className="flex-1 overflow-x-hidden overflow-y-auto">{inspectorWaterfall}</div>
          </aside>
        </div>
      ) : (
        <div className="flex flex-1 flex-col min-h-0 overflow-hidden">
          {/* Scrollable Middle Region: Live 16:9 Stage + Full Vertical Properties Waterfall */}
          <div className="flex-1 min-h-0 overflow-y-auto bg-card">
            {stageElement}
            <div data-tour="mobile-inspector">{inspectorWaterfall}</div>
          </div>

          {/* Always-Visible Bottom Carousel Dock + Slide-up Full Timeline Drawer */}
          <MobileVinylDock
            adapter={adapter}
            timelineItems={timelineItems}
            activeSongKey={activeSongKey}
            selectedSlideId={selectedSlideId}
            isPlaying={isStagePlaying}
            onSelectSong={handleSelectSong}
            onSelectSlide={handleSelectSlide}
            onAddTextSlide={handleAddTextSlide}
            onDeleteSlide={handleDeleteSlide}
            onToggleHidden={handleToggleHidden}
            onReorderTimeline={handleReorderTimeline}
          />
        </div>
      )}

      {cloudConflict && (
        <div
          data-testid="cloud-conflict-banner"
          className={`fixed left-1/2 z-[65] flex -translate-x-1/2 flex-wrap items-center justify-center gap-2 rounded-xl border border-amber-500/40 bg-card px-3.5 py-2.5 text-xs shadow-2xl max-w-[calc(100vw-24px)] ${
            isMobile ? "bottom-20" : "bottom-5"
          }`}
        >
          <div className="flex items-center gap-1.5 font-medium text-foreground">
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-500" />
            <span>检测到其他设备更新了云端草稿</span>
          </div>
          <div className="flex items-center gap-1.5">
            <Button
              type="button"
              size="sm"
              variant="default"
              className="h-7 px-2.5 text-xs"
              data-testid="conflict-reload-cloud-btn"
              disabled={resolvingConflict}
              onClick={handleResolveConflictLoadCloud}
            >
              加载云端最新
            </Button>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              className="h-7 px-2.5 text-xs"
              data-testid="conflict-overwrite-cloud-btn"
              disabled={resolvingConflict}
              onClick={() => void handleResolveConflictOverwriteCloud()}
            >
              {resolvingConflict ? "覆盖中..." : "用本地覆盖"}
            </Button>
          </div>
        </div>
      )}

      <ToastBar toast={toast} onClose={() => setToast(null)} offsetForMobileDock={isMobile} />

      {pendingMshSync && (
        <MshSyncWaitModal
          pending={pendingMshSync}
          onResolved={(fresh, label) => {
            const current = pendingMshSync;
            setPendingMshSync(null);
            const normalizedIntent: "login" | "sync" | "import" =
              current.intent === "sync"
                ? "sync"
                : current.intent === "import"
                  ? "import"
                  : "login";
            void applyFetchedMshB50(fresh, label, {
              intent: normalizedIntent,
              sessionToken: current.sessionToken || cloudTokenRef.current,
            });
          }}
          onReauthorize={() => {
            setPendingMshSync(null);
            handleSyncLatestB50();
          }}
          onOpenImport={() => {
            setPendingMshSync(null);
            setIsOnboardingImport(false);
            setShowImport(true);
          }}
          onUseSampleData={() => {
            setPendingMshSync(null);
            suppressNextCloudSaveRef.current = true;
            if (!hasB50Songs(latestDataRef.current)) {
              void loadSampleData();
            }
            markOnboardingSeen();
            notify("已加载示例数据，可随时在右上角账号菜单同步主站成绩", "info");
          }}
          onClose={() => {
            setPendingMshSync(null);
            if (!hasB50Songs(latestDataRef.current)) {
              suppressNextCloudSaveRef.current = true;
              void loadSampleData();
            }
          }}
        />
      )}

      {showImport && !pendingMshSync && (
        <Suspense fallback={null}>
          <ImportModal
            adapter={adapter}
            isOnboarding={isOnboardingImport}
            onUseSampleData={handleCloseImportModal}
            onClose={handleCloseImportModal}
            onImported={(imported, label) => {
              setData(imported);
              setSelectedSlideId(null);
              setSelectedKey("");
              setSaveStatus(`已导入 (${label})`);
              notify(`已导入成绩 (${label})`, "success");
              markOnboardingSeen();
              scheduleTourIfNeeded(false);
            }}
          />
        </Suspense>
      )}

      {showTour && !showImport && !pendingMshSync && (
        <Suspense fallback={null}>
          <OnboardingTour
            open={showTour && !showImport && !pendingMshSync}
            onEnterStep={handleTourEnterStep}
            onClose={handleCloseTour}
          />
        </Suspense>
      )}

      {showSequencePreview && (
        <Suspense fallback={null}>
          <SequencePreviewModal
            adapter={adapter}
            data={data}
            skinManifest={activeSkinManifest}
            skinAssets={activeSkinAssets}
            skinVersion={skinVersion}
            onEnsureSkinForView={ensureActiveSkinForView}
            onClose={() => setShowSequencePreview(false)}
          />
        </Suspense>
      )}
    </div>
  );
}
