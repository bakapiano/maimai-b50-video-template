import {
  DEFAULT_SETTINGS,
  DEFAULT_THEME,
  createDefaultEdSlide,
  createDefaultOpSlide,
  normalizeSlideBlocks,
  type B50Data,
  type B50Entry,
  type SlideCardConfig,
  type TimelineItemRef,
} from "@shared-types";

export type EditorTimelineItem =
  | {
      itemId: string;
      kind: "slide";
      slideId: string;
      slide: SlideCardConfig;
      ref: { type: "slide"; slideId: string };
    }
  | {
      itemId: string;
      kind: "song";
      entryKeyStr: string;
      entry: B50Entry;
      ref: { type: "song"; section: "b35" | "b15"; musicId: string; chartIndex: number };
    };

export function getSlidePreviewTitle(slide: SlideCardConfig): string {
  const blocks = normalizeSlideBlocks(slide);
  for (const b of blocks) {
    const firstLine = (b.text || "")
      .split(/\r?\n/)
      .map((s) => s.trim())
      .find((s) => s.length > 0);
    if (firstLine) return firstLine;
  }
  if (slide.title?.trim()) return slide.title.trim();
  return "空白文字页";
}

function songEntryKey(section: "b35" | "b15", musicId: string | number, chartIndex: number): string {
  return `${section}_${String(musicId)}_${chartIndex}`;
}

/**
 * Builds the editor's unified timeline list following `data.timeline` verbatim while keeping
 * hidden songs visible in-place (so users can unhide or drag them).
 */
export function buildEditorTimeline(data: B50Data): EditorTimelineItem[] {
  const b35Ordered = [...data.b35].sort((a, b) => b.rank - a.rank);
  const b15Ordered = [...data.b15].sort((a, b) => b.rank - a.rank);
  const allSongs = [...b35Ordered, ...b15Ordered];

  const slideById = new Map<string, SlideCardConfig>();
  const registerSlides = (list: SlideCardConfig[] | undefined, prefix: string) => {
    if (!list) return;
    list.forEach((s, idx) => {
      const id = s.id?.trim() || `${prefix}_${idx}`;
      if (!slideById.has(id)) {
        slideById.set(id, { ...s, id });
      }
    });
  };
  registerSlides(data.slides, "slide");
  registerSlides(data.opSlides, "op");
  registerSlides(data.edSlides, "ed");

  const out: EditorTimelineItem[] = [];

  if (Array.isArray(data.timeline)) {
    const songByPrimary = new Map<string, B50Entry>();
    const songByLxns = new Map<string, B50Entry>();
    for (const e of allSongs) {
      songByPrimary.set(songEntryKey(e.section, e.musicId, e.chartIndex), e);
      if (Number.isFinite(e.lxnsMusicId)) {
        songByLxns.set(songEntryKey(e.section, e.lxnsMusicId, e.chartIndex), e);
      }
    }
    const usedSongs = new Set<B50Entry>();
    const usedSlides = new Set<string>();

    for (const ref of data.timeline) {
      if (ref.type === "slide") {
        const sid = ref.slideId?.trim();
        if (!sid || usedSlides.has(sid)) continue;
        const slide = slideById.get(sid);
        if (!slide) continue;
        usedSlides.add(sid);
        out.push({
          itemId: `slide:${sid}`,
          kind: "slide",
          slideId: sid,
          slide,
          ref: { type: "slide", slideId: sid },
        });
      } else if (ref.type === "song") {
        const k = songEntryKey(ref.section, ref.musicId, ref.chartIndex);
        const entry = songByPrimary.get(k) ?? songByLxns.get(k);
        if (!entry || usedSongs.has(entry)) continue;
        usedSongs.add(entry);
        const ek = songEntryKey(entry.section, entry.musicId, entry.chartIndex);
        out.push({
          itemId: `song:${ek}`,
          kind: "song",
          entryKeyStr: ek,
          entry,
          ref: {
            type: "song",
            section: entry.section,
            musicId: entry.musicId,
            chartIndex: entry.chartIndex,
          },
        });
      }
    }

    for (const entry of allSongs) {
      if (!usedSongs.has(entry)) {
        const ek = songEntryKey(entry.section, entry.musicId, entry.chartIndex);
        out.push({
          itemId: `song:${ek}`,
          kind: "song",
          entryKeyStr: ek,
          entry,
          ref: {
            type: "song",
            section: entry.section,
            musicId: entry.musicId,
            chartIndex: entry.chartIndex,
          },
        });
      }
    }
    return out;
  }

  for (const s of data.opSlides ?? []) {
    const sid = s.id?.trim() || `op_${out.length}`;
    out.push({
      itemId: `slide:${sid}`,
      kind: "slide",
      slideId: sid,
      slide: { ...s, id: sid },
      ref: { type: "slide", slideId: sid },
    });
  }
  for (const entry of allSongs) {
    const ek = songEntryKey(entry.section, entry.musicId, entry.chartIndex);
    out.push({
      itemId: `song:${ek}`,
      kind: "song",
      entryKeyStr: ek,
      entry,
      ref: {
        type: "song",
        section: entry.section,
        musicId: entry.musicId,
        chartIndex: entry.chartIndex,
      },
    });
  }
  for (const s of data.edSlides ?? []) {
    const sid = s.id?.trim() || `ed_${out.length}`;
    out.push({
      itemId: `slide:${sid}`,
      kind: "slide",
      slideId: sid,
      slide: { ...s, id: sid },
      ref: { type: "slide", slideId: sid },
    });
  }
  return out;
}

function hydrateUnifiedSlidesAndTimeline(data: B50Data): B50Data {
  if (Array.isArray(data.timeline)) {
    const normalizedSlides: SlideCardConfig[] = (data.slides ?? []).map((s, idx) => {
      const id = s.id?.trim() || `slide_${idx + 1}`;
      return {
        ...s,
        id,
        durationSec: Math.max(1, Number(s.durationSec) || 5),
        blocks: normalizeSlideBlocks(s),
      };
    });
    return {
      ...data,
      slides: normalizedSlides,
      timeline: data.timeline,
    };
  }

  const slides: SlideCardConfig[] = [];
  const opRefs: TimelineItemRef[] = [];
  const edRefs: TimelineItemRef[] = [];

  (data.opSlides ?? []).forEach((s, idx) => {
    const id = s.id?.trim() || `op_${idx + 1}`;
    slides.push({
      ...s,
      id,
      durationSec: Math.max(1, Number(s.durationSec) || 5),
      blocks: normalizeSlideBlocks(s),
    });
    opRefs.push({ type: "slide", slideId: id });
  });

  // Fresh/legacy data with zero slides starts with clean default OP + ED slides
  if (slides.length === 0 && (data.edSlides ?? []).length === 0 && !Array.isArray(data.slides)) {
    const opSlide = createDefaultOpSlide(data.user);
    const edSlide = createDefaultEdSlide(data.user);
    slides.push(opSlide, edSlide);
    opRefs.push({ type: "slide", slideId: opSlide.id! });
    edRefs.push({ type: "slide", slideId: edSlide.id! });
  }

  const b35Refs: TimelineItemRef[] = [...data.b35]
    .sort((a, b) => b.rank - a.rank)
    .map((e) => ({ type: "song", section: "b35", musicId: e.musicId, chartIndex: e.chartIndex }));
  const b15Refs: TimelineItemRef[] = [...data.b15]
    .sort((a, b) => b.rank - a.rank)
    .map((e) => ({ type: "song", section: "b15", musicId: e.musicId, chartIndex: e.chartIndex }));

  (data.edSlides ?? []).forEach((s, idx) => {
    const id = s.id?.trim() || `ed_${idx + 1}`;
    slides.push({
      ...s,
      id,
      durationSec: Math.max(1, Number(s.durationSec) || 5),
      blocks: normalizeSlideBlocks(s),
    });
    edRefs.push({ type: "slide", slideId: id });
  });

  return {
    ...data,
    slides,
    timeline: [...opRefs, ...b35Refs, ...b15Refs, ...edRefs],
    opSlides: [],
    edSlides: [],
  };
}

interface LxnsSongMeta {
  id: number;
  title: string;
  artist?: string;
  bpm?: number;
  version?: number;
  difficulties?: {
    standard?: Array<{ level?: string; level_value?: number; note_designer?: string; notes?: { total?: number } }>;
    dx?: Array<{ level?: string; level_value?: number; note_designer?: string; notes?: { total?: number } }>;
  };
}

let cachedLxnsSongs: { byId: Map<number, LxnsSongMeta>; byTitle: Map<string, LxnsSongMeta> } | null = null;

async function getLxnsCatalog() {
  if (cachedLxnsSongs) return cachedLxnsSongs;
  const res = await fetch("https://maimai.lxns.net/api/v0/maimai/song/list");
  if (!res.ok) throw new Error(`拉取落雪曲库失败: HTTP ${res.status}`);
  const data = (await res.json()) as { songs: LxnsSongMeta[] };
  const byId = new Map<number, LxnsSongMeta>();
  const byTitle = new Map<string, LxnsSongMeta>();
  for (const s of data.songs) {
    byId.set(s.id, s);
    byTitle.set(s.title, s);
  }
  cachedLxnsSongs = { byId, byTitle };
  return cachedLxnsSongs;
}

export function normalizeB50Json(raw: unknown): B50Data {
  const parsed = raw as Partial<B50Data> & { skin?: unknown };
  if (!parsed || !parsed.user || !Array.isArray(parsed.b15) || !Array.isArray(parsed.b35)) {
    throw new Error("JSON 格式无效：缺少 user / b15 / b35 字段");
  }
  const healEntry = (entry: B50Entry): B50Entry => {
    if (typeof entry.achievement === "number" && entry.achievement > 101) {
      return entry;
    }
    const parsedScorePct = parseFloat(String(entry.score || "").replace("%", ""));
    if (Number.isFinite(parsedScorePct) && parsedScorePct > 0) {
      return { ...entry, achievement: Math.round(parsedScorePct * 10000) };
    }
    if (
      typeof entry.achievement === "number" &&
      Number.isFinite(entry.achievement) &&
      entry.achievement > 0
    ) {
      return { ...entry, achievement: Math.round(entry.achievement * 10000) };
    }
    return entry;
  };
  const b15 = parsed.b15.map(healEntry);
  const b35 = parsed.b35.map(healEntry);
  const b15Sum = b15.reduce((s, x) => s + (Number(x.rating) || 0), 0);
  const b35Sum = b35.reduce((s, x) => s + (Number(x.rating) || 0), 0);
  const result: B50Data = {
    schemaVersion: 2,
    generatedAt: parsed.generatedAt || new Date().toISOString(),
    user: {
      ...parsed.user,
      b15Sum: parsed.user.b15Sum ?? b15Sum,
      b35Sum: parsed.user.b35Sum ?? b35Sum,
      rating: parsed.user.rating ?? b15Sum + b35Sum,
    },
    settings: { ...DEFAULT_SETTINGS, ...(parsed.settings ?? {}) },
    theme: { ...DEFAULT_THEME, ...(parsed.theme ?? {}) },
    slides: Array.isArray(parsed.slides) ? parsed.slides : undefined,
    timeline: Array.isArray(parsed.timeline) ? parsed.timeline : undefined,
    opSlides: parsed.opSlides ?? [],
    edSlides: parsed.edSlides ?? [],
    b15,
    b35,
  };
  if (parsed.skin && typeof parsed.skin === "object") {
    (result as B50Data & { skin?: unknown }).skin = parsed.skin;
  }
  return hydrateUnifiedSlidesAndTimeline(result);
}

export const MSH_OAUTH_BASE = "https://maiscorehub.bakapiano.com";
export const MSH_OAUTH_CLIENT_ID = "b50-studio";
export const MSH_OAUTH_SCOPE = "scores:read profile:read";
export const MSH_OAUTH_STATE_KEY = "msh_b50_msh_oauth_state";
export const MSH_OAUTH_VERIFIER_KEY = "msh_b50_msh_oauth_verifier";
export const MSH_OAUTH_REDIRECT_KEY = "msh_b50_msh_oauth_redirect_uri";
export const MSH_OAUTH_INTENT_KEY = "msh_b50_msh_oauth_intent";
export const MSH_CLOUD_SESSION_KEY = "msh_b50_cloud_session";

export type MshOAuthIntent = "login" | "sync" | "import" | "cloud";

export interface MshOAuthB50Entry {
  musicId: string | number;
  chartIndex: number;
  type?: string;
  title: string;
  artist?: string;
  bpm?: number;
  version?: string;
  level?: string;
  ds?: number;
  charter?: string;
  score?: string;
  achievement?: number;
  dxScore?: number | null;
  dxMax?: number | null;
  dxStars?: number | null;
  rating: number;
  fc?: string | null;
  fs?: string | null;
  rank?: number;
  rankLabel?: string;
}

export interface MshOAuthB50Response {
  generatedAt?: string;
  user: {
    sub?: string;
    username?: string;
    displayName?: string;
    friendCode?: string;
    title?: string;
    avatarUrl?: string;
    rating?: number;
    b35Sum?: number;
    b15Sum?: number;
  };
  b35: MshOAuthB50Entry[];
  b15: MshOAuthB50Entry[];
}

export function base64UrlEncode(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

export function generatePkceVerifier(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return base64UrlEncode(bytes);
}

export async function computePkceChallengeS256(verifier: string): Promise<string> {
  const data = new TextEncoder().encode(verifier);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return base64UrlEncode(new Uint8Array(digest));
}

export function getMshOAuthRedirectUri(): string {
  const { origin, pathname } = window.location;
  const normalizedPath = pathname.endsWith("/") ? pathname : `${pathname}/`;
  return `${origin}${normalizedPath}`;
}

export function clearMshOAuthSession(): void {
  sessionStorage.removeItem(MSH_OAUTH_STATE_KEY);
  sessionStorage.removeItem(MSH_OAUTH_VERIFIER_KEY);
  sessionStorage.removeItem(MSH_OAUTH_REDIRECT_KEY);
  sessionStorage.removeItem(MSH_OAUTH_INTENT_KEY);
}

export const DESKTOP_OAUTH_EVENT = "b50-desktop-oauth-callback";

export interface DesktopOAuthCallbackDetail {
  provider: "msh" | "github";
  code?: string | null;
  state?: string | null;
  redirectUri?: string;
  error?: string | null;
  errorDescription?: string | null;
  installationId?: string | null;
  setupAction?: string | null;
}

let activeDesktopOAuthPoller: { cancel: () => void } | null = null;

function getInjectedDesktopApiBase(): string | null {
  if (typeof window === "undefined") return null;
  const api = (window as Window & { __B50_DESKTOP_API__?: { baseUrl?: string } }).__B50_DESKTOP_API__;
  const base = api?.baseUrl?.trim();
  return base ? base.replace(/\/+$/, "") : null;
}

export async function launchDesktopSystemBrowserOAuth(opts: {
  provider: "msh" | "github";
  state: string;
  authorizeUrl: string;
  redirectUri: string;
  localApiBase?: string | null;
}): Promise<void> {
  const localBase = (opts.localApiBase || getInjectedDesktopApiBase() || "").replace(/\/+$/, "");
  if (!localBase) {
    throw new Error("未检测到桌面端本地服务");
  }

  activeDesktopOAuthPoller?.cancel();
  activeDesktopOAuthPoller = null;

  const regRes = await fetch(`${localBase}/oauth/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ state: opts.state }),
  });
  if (!regRes.ok) {
    throw new Error(`初始化桌面端授权监听失败 (HTTP ${regRes.status})`);
  }

  const openRes = await fetch(`${localBase}/open-external`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ url: opts.authorizeUrl }),
  });
  if (!openRes.ok) {
    throw new Error(`无法调起系统默认浏览器 (HTTP ${openRes.status})`);
  }

  let cancelled = false;
  let timer: number | null = null;
  const deadline = Date.now() + 5 * 60 * 1000;
  const poller = {
    cancel: () => {
      cancelled = true;
      if (timer !== null) {
        window.clearTimeout(timer);
        timer = null;
      }
    },
  };
  activeDesktopOAuthPoller = poller;

  const tick = async () => {
    if (cancelled) return;
    if (Date.now() > deadline) {
      poller.cancel();
      if (activeDesktopOAuthPoller === poller) activeDesktopOAuthPoller = null;
      return;
    }
    try {
      const res = await fetch(`${localBase}/oauth/poll?state=${encodeURIComponent(opts.state)}`, {
        cache: "no-store",
      });
      if (cancelled) return;
      if (res.ok) {
        const json = (await res.json()) as {
          status?: string;
          code?: string | null;
          state?: string | null;
          error?: string | null;
          error_description?: string | null;
          installation_id?: string | null;
          setup_action?: string | null;
        };
        if (json.status === "ready") {
          poller.cancel();
          if (activeDesktopOAuthPoller === poller) activeDesktopOAuthPoller = null;
          const detail: DesktopOAuthCallbackDetail = {
            provider: opts.provider,
            code: json.code ?? null,
            state: json.state ?? opts.state,
            redirectUri: opts.redirectUri,
            error: json.error ?? null,
            errorDescription: json.error_description ?? null,
            installationId: json.installation_id ?? null,
            setupAction: json.setup_action ?? null,
          };
          window.dispatchEvent(new CustomEvent(DESKTOP_OAUTH_EVENT, { detail }));
          return;
        }
        if (json.status === "not_found") {
          poller.cancel();
          if (activeDesktopOAuthPoller === poller) activeDesktopOAuthPoller = null;
          return;
        }
      }
    } catch {
      // ignore transient loopback poll error
    }
    if (!cancelled) {
      timer = window.setTimeout(() => void tick(), 800);
    }
  };
  timer = window.setTimeout(() => void tick(), 800);
}

export async function startMshOAuthLogin(intent: MshOAuthIntent = "import"): Promise<"external" | "redirect"> {
  if (!crypto?.subtle) {
    throw new Error("当前浏览器环境不支持 Web Crypto PKCE，请使用 HTTPS 或本地 localhost 访问。");
  }
  const stateBytes = new Uint8Array(24);
  crypto.getRandomValues(stateBytes);
  const state = base64UrlEncode(stateBytes);
  const verifier = generatePkceVerifier();
  const challenge = await computePkceChallengeS256(verifier);
  const redirectUri = getMshOAuthRedirectUri();

  sessionStorage.setItem(MSH_OAUTH_STATE_KEY, state);
  sessionStorage.setItem(MSH_OAUTH_VERIFIER_KEY, verifier);
  sessionStorage.setItem(MSH_OAUTH_REDIRECT_KEY, redirectUri);
  sessionStorage.setItem(MSH_OAUTH_INTENT_KEY, intent);

  const params = new URLSearchParams({
    client_id: MSH_OAUTH_CLIENT_ID,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: MSH_OAUTH_SCOPE,
    state,
    code_challenge: challenge,
    code_challenge_method: "S256",
  });
  const authorizeUrl = `${MSH_OAUTH_BASE}/oauth/authorize?${params.toString()}`;

  const desktopApiBase = getInjectedDesktopApiBase();
  if (desktopApiBase) {
    await launchDesktopSystemBrowserOAuth({
      provider: "msh",
      state,
      authorizeUrl,
      redirectUri,
      localApiBase: desktopApiBase,
    });
    return "external";
  }

  window.location.href = authorizeUrl;
  return "redirect";
}

export function mapMshOAuthB50ToB50Data(payload: MshOAuthB50Response): B50Data {
  if (!payload || !payload.user || !Array.isArray(payload.b35) || !Array.isArray(payload.b15)) {
    throw new Error("maimai score hub 返回的 B50 数据格式无效");
  }

  const mapEntries = (rows: MshOAuthB50Entry[], section: "b35" | "b15"): B50Entry[] =>
    rows.map((e, idx) => {
      const rawNum = Number(e.musicId) || 0;
      const type: "dx" | "standard" =
        String(e.type || "").toLowerCase() === "dx" || rawNum >= 10000 ? "dx" : "standard";
      const lxnsMusicId = rawNum >= 10000 ? rawNum % 10000 : rawNum;
      const lxnsChartId = type === "dx" ? 10000 + lxnsMusicId : lxnsMusicId;
      const parsedScorePct = parseFloat(String(e.score || "").replace("%", ""));
      const achievement =
        typeof e.achievement === "number" && Number.isFinite(e.achievement)
          ? Math.round(e.achievement <= 101 ? e.achievement * 10000 : e.achievement)
          : Math.round((Number.isFinite(parsedScorePct) ? parsedScorePct : 0) * 10000);
      const score = e.score?.trim() || `${(achievement / 10000).toFixed(4)}%`;

      return {
        section,
        rank: typeof e.rank === "number" && e.rank > 0 ? e.rank : idx + 1,
        musicId: String(e.musicId || lxnsChartId),
        lxnsChartId,
        lxnsMusicId,
        chartIndex: Number.isFinite(Number(e.chartIndex)) ? Number(e.chartIndex) : 3,
        type,
        title: String(e.title || `#${lxnsMusicId}`),
        artist: e.artist || "",
        bpm: Number(e.bpm) || 120,
        version: e.version || "",
        level: String(e.level || ""),
        detailLevel: Number(e.ds) || 0,
        charter: e.charter || "",
        score,
        achievement,
        dxScore: e.dxScore != null ? Number(e.dxScore) : null,
        dxScoreMax: e.dxMax != null ? Number(e.dxMax) : null,
        fc: e.fc ?? null,
        fs: e.fs ?? null,
        rating: Number(e.rating) || 0,
      };
    });

  const b35 = mapEntries(payload.b35, "b35");
  const b15 = mapEntries(payload.b15, "b15");
  const b35Sum = payload.user.b35Sum ?? b35.reduce((s, x) => s + x.rating, 0);
  const b15Sum = payload.user.b15Sum ?? b15.reduce((s, x) => s + x.rating, 0);

  return normalizeB50Json({
    schemaVersion: 2,
    generatedAt: payload.generatedAt || new Date().toISOString(),
    user: {
      friendCode: payload.user.friendCode || "",
      username: payload.user.username || "",
      displayName: payload.user.displayName || payload.user.username || "maimai",
      rating: payload.user.rating ?? b35Sum + b15Sum,
      b35Sum,
      b15Sum,
      title: payload.user.title || "",
      avatarUrl: payload.user.avatarUrl || "",
    },
    settings: { ...DEFAULT_SETTINGS },
    theme: { ...DEFAULT_THEME, preset: "maigen-prism" },
    skin: { id: "maigen-prism" },
    b35,
    b15,
  });
}

export async function exchangeMshOAuthCode(
  code: string,
  state: string | null,
): Promise<{ accessToken: string; intent: MshOAuthIntent }> {
  const expectedState = sessionStorage.getItem(MSH_OAUTH_STATE_KEY);
  const verifier = sessionStorage.getItem(MSH_OAUTH_VERIFIER_KEY);
  const redirectUri = sessionStorage.getItem(MSH_OAUTH_REDIRECT_KEY) || getMshOAuthRedirectUri();
  const rawIntent = sessionStorage.getItem(MSH_OAUTH_INTENT_KEY);
  const intent: MshOAuthIntent =
    rawIntent === "cloud" || rawIntent === "login" || rawIntent === "sync" || rawIntent === "import"
      ? rawIntent
      : "import";
  clearMshOAuthSession();

  if (!expectedState || !state || expectedState !== state) {
    throw new Error("maimai score hub 授权校验失败（state 不匹配），请重试。");
  }
  if (!verifier) {
    throw new Error("缺少 PKCE 校验信息，请重新发起授权登录。");
  }

  const tokenRes = await fetch(`${MSH_OAUTH_BASE}/api/v1/oauth/token`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      grant_type: "authorization_code",
      code,
      redirect_uri: redirectUri,
      client_id: MSH_OAUTH_CLIENT_ID,
      code_verifier: verifier,
    }),
  });
  if (!tokenRes.ok) {
    const errText = await tokenRes.text().catch(() => "");
    throw new Error(
      `换取访问令牌失败 (HTTP ${tokenRes.status})${errText ? `: ${errText.slice(0, 140)}` : ""}`,
    );
  }
  const tokenJson = (await tokenRes.json()) as { access_token?: string; error_description?: string };
  if (!tokenJson.access_token) {
    throw new Error(tokenJson.error_description || "授权服务器未返回 access_token");
  }

  return { accessToken: tokenJson.access_token, intent };
}

export function hasB50Songs(data: B50Data | null | undefined): boolean {
  return Boolean(data && (data.b35?.length ?? 0) + (data.b15?.length ?? 0) > 0);
}

export async function fetchMshOAuthB50(
  accessToken: string,
): Promise<{
  data: B50Data;
  label: string;
  syncStatus?: "syncing" | "idle" | "never_synced";
}> {
  const b50Res = await fetch(`${MSH_OAUTH_BASE}/api/v1/oauth/b50`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!b50Res.ok) {
    const errText = await b50Res.text().catch(() => "");
    const err = new Error(
      `拉取 B50 成绩失败 (HTTP ${b50Res.status})${errText ? `: ${errText.slice(0, 140)}` : ""}`,
    ) as Error & { status?: number };
    err.status = b50Res.status;
    throw err;
  }

  const payload = (await b50Res.json()) as MshOAuthB50Response & {
    syncStatus?: "syncing" | "idle" | "never_synced";
  };
  const data = mapMshOAuthB50ToB50Data(payload);
  const label = data.user.displayName || data.user.username || "maimai score hub";
  return { data, label, syncStatus: payload.syncStatus };
}

export async function completeMshOAuthImport(
  code: string,
  state: string | null,
): Promise<{ data: B50Data; label: string; accessToken: string }> {
  const { accessToken } = await exchangeMshOAuthCode(code, state);
  const { data, label } = await fetchMshOAuthB50(accessToken);
  return { data, label, accessToken };
}

export interface SmartMergeStats {
  matchedSongs: number;
  customizedPreserved: number;
  addedSongs: number;
  removedSongs: number;
}

function hasEntryCustomizations(entry: B50Entry): boolean {
  return Boolean(
    (entry.comment && entry.comment.trim().length > 0) ||
      entry.clipStartSec !== undefined ||
      entry.clipDurationSec !== undefined ||
      entry.hiSpeed !== undefined ||
      entry.hidden,
  );
}

/**
 * Smartly merges a freshly fetched B50 from maimai score hub into the user's existing project:
 * - Updates scores, ratings, ranks, FC/FS, DX scores, and user profile metadata.
 * - Matches existing songs by `${section}:${musicId}:${chartIndex}` first, then cross-section
 *   `${musicId}:${chartIndex}` (handles B15 -> B35 migrations on version updates), preserving
 *   `comment`, `clipStartSec`, `clipDurationSec`, `hiSpeed`, and `hidden`.
 * - Keeps `skin`, `theme`, `settings`, and `slides`, and updates custom `timeline` cleanly
 *   for newly added / removed / migrated songs while preserving text slide positions.
 */
export function smartMergeB50(
  existing: B50Data,
  fresh: B50Data,
): { merged: B50Data; stats: SmartMergeStats } {
  const exactMap = new Map<string, B50Entry>();
  const looseMap = new Map<string, B50Entry>();
  const existingEntries = [...(existing.b35 ?? []), ...(existing.b15 ?? [])];

  for (const entry of existingEntries) {
    exactMap.set(`${entry.section}:${entry.musicId}:${entry.chartIndex}`, entry);
    const looseKey = `${entry.musicId}:${entry.chartIndex}`;
    if (!looseMap.has(looseKey)) {
      looseMap.set(looseKey, entry);
    }
  }

  let matchedSongs = 0;
  let customizedPreserved = 0;
  let addedSongs = 0;
  const migratedKeyMap = new Map<string, { section: "b35" | "b15"; musicId: string; chartIndex: number }>();

  const mergeList = (rows: B50Entry[], section: "b35" | "b15"): B50Entry[] =>
    rows.map((freshEntry) => {
      const exactKey = `${section}:${freshEntry.musicId}:${freshEntry.chartIndex}`;
      const looseKey = `${freshEntry.musicId}:${freshEntry.chartIndex}`;
      const prev = exactMap.get(exactKey) ?? looseMap.get(looseKey);
      if (!prev) {
        addedSongs += 1;
        return { ...freshEntry, section };
      }
      matchedSongs += 1;
      if (hasEntryCustomizations(prev)) {
        customizedPreserved += 1;
      }
      const oldExactKey = `${prev.section}:${prev.musicId}:${prev.chartIndex}`;
      if (oldExactKey !== exactKey) {
        migratedKeyMap.set(oldExactKey, {
          section,
          musicId: freshEntry.musicId,
          chartIndex: freshEntry.chartIndex,
        });
      }
      return {
        ...freshEntry,
        section,
        comment: prev.comment,
        clipStartSec: prev.clipStartSec,
        clipDurationSec: prev.clipDurationSec,
        hiSpeed: prev.hiSpeed,
        hidden: prev.hidden,
      };
    });

  const mergedB35 = mergeList(fresh.b35 ?? [], "b35");
  const mergedB15 = mergeList(fresh.b15 ?? [], "b15");
  const removedSongs = Math.max(0, existingEntries.length - matchedSongs);

  // Update custom timeline if user has one
  let mergedTimeline = existing.timeline;
  if (Array.isArray(existing.timeline) && existing.timeline.length > 0) {
    const freshKeySet = new Set<string>();
    for (const e of [...mergedB35, ...mergedB15]) {
      freshKeySet.add(`${e.section}:${e.musicId}:${e.chartIndex}`);
    }

    const seenKeys = new Set<string>();
    const kept: typeof existing.timeline = [];
    for (const ref of existing.timeline) {
      if (ref.type === "slide") {
        kept.push(ref);
        continue;
      }
      const oldKey = `${ref.section}:${ref.musicId}:${ref.chartIndex}`;
      const migrated = migratedKeyMap.get(oldKey);
      const nextRef = migrated
        ? { type: "song" as const, ...migrated }
        : ref;
      const nextKey = `${nextRef.section}:${nextRef.musicId}:${nextRef.chartIndex}`;
      if (freshKeySet.has(nextKey) && !seenKeys.has(nextKey)) {
        seenKeys.add(nextKey);
        kept.push(nextRef);
      }
    }

    // Append any newly added B50 songs cleanly before trailing slides (if any)
    const canonicalFreshOrder = [
      ...[...mergedB35].sort((a, b) => b.rank - a.rank),
      ...[...mergedB15].sort((a, b) => b.rank - a.rank),
    ];
    const missingRefs: typeof existing.timeline = [];
    for (const e of canonicalFreshOrder) {
      const k = `${e.section}:${e.musicId}:${e.chartIndex}`;
      if (!seenKeys.has(k)) {
        seenKeys.add(k);
        missingRefs.push({
          type: "song",
          section: e.section,
          musicId: e.musicId,
          chartIndex: e.chartIndex,
        });
      }
    }

    if (missingRefs.length > 0) {
      let lastSongIdx = -1;
      for (let i = kept.length - 1; i >= 0; i--) {
        if (kept[i].type === "song") {
          lastSongIdx = i;
          break;
        }
      }
      if (lastSongIdx >= 0) {
        kept.splice(lastSongIdx + 1, 0, ...missingRefs);
      } else {
        kept.push(...missingRefs);
      }
    }
    mergedTimeline = kept;
  }

  const merged = normalizeB50Json({
    ...fresh,
    settings: existing.settings ? { ...fresh.settings, ...existing.settings } : fresh.settings,
    theme: existing.theme ? { ...fresh.theme, ...existing.theme } : fresh.theme,
    skin: existing.skin ?? fresh.skin,
    slides: existing.slides ?? fresh.slides,
    timeline: mergedTimeline,
    b35: mergedB35,
    b15: mergedB15,
  });

  return {
    merged,
    stats: {
      matchedSongs,
      customizedPreserved,
      addedSongs,
      removedSongs,
    },
  };
}

export async function importFromUrl(url: string): Promise<B50Data> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`拉取远程 B50 失败: HTTP ${res.status}`);
  return normalizeB50Json(await res.json());
}

/**
 * Import B50 from Diving-Fish (水鱼查分器).
 * Optional `proxyBase` allows routing through a CORS proxy when browser CORS blocks direct access.
 */
export async function importFromDivingFish(
  query: { username?: string; qq?: string },
  proxyUrl?: string,
): Promise<B50Data> {
  const endpoint =
    proxyUrl?.trim() || "https://www.diving-fish.com/api/maimaidxprober/query/player";
  const body: Record<string, unknown> = { b50: true };
  if (query.qq?.trim()) body.qq = query.qq.trim();
  else if (query.username?.trim()) body.username = query.username.trim();
  else throw new Error("请输入水鱼用户名或 QQ 号");

  let res: Response;
  try {
    res = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  } catch {
    throw new Error(
      "浏览器直连水鱼 API 被跨域（CORS）拦截。请填入你的轻量代理地址，或等后端代理上线后直接使用。",
    );
  }
  if (!res.ok) {
    const msg = await res.text().catch(() => "");
    throw new Error(`水鱼查分器返回 HTTP ${res.status}${msg ? `: ${msg.slice(0, 120)}` : ""}`);
  }

  const payload = (await res.json()) as {
    nickname?: string;
    username?: string;
    rating?: number;
    charts?: {
      dx?: Array<Record<string, unknown>>;
      sd?: Array<Record<string, unknown>>;
    };
  };
  const catalog = await getLxnsCatalog().catch(() => null);

  const mapList = (rows: Array<Record<string, unknown>>, section: "b15" | "b35"): B50Entry[] =>
    rows.map((r, idx) => {
      const dfId = Number(r.song_id) || 0;
      const type = String(r.type || "").toLowerCase() === "dx" ? "dx" : "standard";
      const title = String(r.title || "");
      const lxSong = catalog?.byTitle.get(title) ?? catalog?.byId.get(dfId % 10000);
      const lxMusicId = lxSong ? lxSong.id : dfId % 10000;
      const lxChartId = type === "dx" ? 10000 + lxMusicId : lxMusicId;
      const chartIndex = Number(r.level_index) || 3;
      const diffMeta =
        type === "dx"
          ? lxSong?.difficulties?.dx?.[chartIndex]
          : lxSong?.difficulties?.standard?.[chartIndex];
      const achFloat = Number(r.achievements) || 0;
      const dxMax = diffMeta?.notes?.total ? diffMeta.notes.total * 3 : null;
      return {
        section,
        rank: idx + 1,
        musicId: String(dfId || lxChartId),
        lxnsChartId: lxChartId,
        lxnsMusicId: lxMusicId,
        chartIndex,
        type,
        title,
        artist: lxSong?.artist || "",
        bpm: lxSong?.bpm || 120,
        version: "",
        level: String(r.level || diffMeta?.level || ""),
        detailLevel: Number(r.ds ?? diffMeta?.level_value ?? 0),
        charter: diffMeta?.note_designer || "",
        score: `${achFloat.toFixed(4)}%`,
        achievement: Math.round(achFloat * 10000),
        dxScore: r.dxScore != null ? Number(r.dxScore) : null,
        dxScoreMax: dxMax,
        fc: (r.fc as string) || null,
        fs: (r.fs as string) || null,
        rating: Number(r.ra) || 0,
      };
    });

  const b15 = mapList(payload.charts?.dx ?? [], "b15");
  const b35 = mapList(payload.charts?.sd ?? [], "b35");
  const b15Sum = b15.reduce((s, x) => s + x.rating, 0);
  const b35Sum = b35.reduce((s, x) => s + x.rating, 0);

  return hydrateUnifiedSlidesAndTimeline({
    schemaVersion: 2,
    generatedAt: new Date().toISOString(),
    user: {
      username: payload.username || query.username || "",
      displayName: payload.nickname || payload.username || query.username || "Player",
      rating: payload.rating || b15Sum + b35Sum,
      b15Sum,
      b35Sum,
      title: "Imported from Diving-Fish",
    },
    settings: { ...DEFAULT_SETTINGS },
    theme: { ...DEFAULT_THEME, preset: "maigen-prism" },
    skin: { id: "maigen-prism" },
    opSlides: [],
    edSlides: [],
    b15,
    b35,
  });
}

/**
 * Import B50 from Lxns (落雪查分器).
 * Supports Personal API Token (`X-User-Token`) or Developer Token (`Authorization`), or custom proxy.
 */
export async function importFromLxns(opts: {
  friendCode?: string;
  userToken?: string;
  proxyUrl?: string;
  defaultEndpoint?: string;
}): Promise<B50Data> {
  const headers: Record<string, string> = {};
  let url = "";

  if (opts.proxyUrl?.trim()) {
    url = opts.proxyUrl
      .trim()
      .replace("{friendCode}", encodeURIComponent(opts.friendCode?.trim() || ""));
    if (opts.userToken?.trim()) {
      headers["X-User-Token"] = opts.userToken.trim();
    }
  } else if (opts.userToken?.trim()) {
    const base = opts.defaultEndpoint?.trim() || "https://maimai.lxns.net/api/v0/user/maimai/player/bests";
    url = opts.friendCode?.trim()
      ? `${base}${base.includes("?") ? "&" : "?"}friendCode=${encodeURIComponent(opts.friendCode.trim())}`
      : base;
    headers["X-User-Token"] = opts.userToken.trim();
  } else {
    throw new Error("请填写落雪个人 API 密钥（X-User-Token）或配置自定义落雪代理地址");
  }

  let res: Response;
  try {
    res = await fetch(url, { headers });
  } catch {
    throw new Error("请求落雪 API 失败（可能受网络或代理连接限制）。");
  }
  if (!res.ok) {
    const msg = await res.text().catch(() => "");
    throw new Error(`落雪查分器返回 HTTP ${res.status}${msg ? `: ${msg.slice(0, 120)}` : ""}`);
  }

  const json = (await res.json()) as {
    data?: {
      dx?: Array<Record<string, unknown>>;
      standard?: Array<Record<string, unknown>>;
    };
  };
  const catalog = await getLxnsCatalog().catch(() => null);

  const mapScores = (rows: Array<Record<string, unknown>>, section: "b15" | "b35"): B50Entry[] =>
    rows.map((r, idx) => {
      const songId = Number(r.id) || 0;
      const type = String(r.type || "dx") === "dx" ? "dx" : "standard";
      const chartId = type === "dx" ? 10000 + songId : songId;
      const chartIndex = Number(r.level_index) || 3;
      const song = catalog?.byId.get(songId);
      const diffMeta =
        type === "dx"
          ? song?.difficulties?.dx?.[chartIndex]
          : song?.difficulties?.standard?.[chartIndex];
      const achFloat = Number(r.achievements) || 0;
      const dxMax = diffMeta?.notes?.total ? diffMeta.notes.total * 3 : null;
      return {
        section,
        rank: idx + 1,
        musicId: String(chartId),
        lxnsChartId: chartId,
        lxnsMusicId: songId,
        chartIndex,
        type,
        title: String(r.song_name || song?.title || `#${songId}`),
        artist: song?.artist || "",
        bpm: song?.bpm || 120,
        version: "",
        level: String(r.level || diffMeta?.level || ""),
        detailLevel: Number(diffMeta?.level_value ?? 0),
        charter: diffMeta?.note_designer || "",
        score: `${achFloat.toFixed(4)}%`,
        achievement: Math.round(achFloat * 10000),
        dxScore: r.dx_score != null ? Number(r.dx_score) : null,
        dxScoreMax: dxMax,
        fc: (r.fc as string) || null,
        fs: (r.fs as string) || null,
        rating: Math.floor(Number(r.dx_rating) || 0),
      };
    });

  const b15 = mapScores(json.data?.dx ?? [], "b15");
  const b35 = mapScores(json.data?.standard ?? [], "b35");
  const b15Sum = b15.reduce((s, x) => s + x.rating, 0);
  const b35Sum = b35.reduce((s, x) => s + x.rating, 0);

  return hydrateUnifiedSlidesAndTimeline({
    schemaVersion: 2,
    generatedAt: new Date().toISOString(),
    user: {
      friendCode: opts.friendCode?.trim() || "",
      displayName: opts.friendCode?.trim() || "Lxns Player",
      rating: b15Sum + b35Sum,
      b15Sum,
      b35Sum,
      title: "Imported from Lxns",
    },
    settings: { ...DEFAULT_SETTINGS },
    theme: { ...DEFAULT_THEME, preset: "maigen-prism" },
    skin: { id: "maigen-prism" },
    opSlides: [],
    edSlides: [],
    b15,
    b35,
  });
}
