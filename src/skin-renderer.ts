import {
  DEFAULT_THEME,
  normalizeSlideBlocks,
  type B50Data,
  type B50Entry,
  type B50ThemeConfig,
  type B50User,
  type MirrorModeOption,
  type SlideCardConfig,
  type SlideTextBlock,
  type ThemePresetId,
} from "./types";
import type {
  LoadedSkin,
  SkinCanvasContext,
  SkinDrawableImage,
  SkinLoadedAssets,
  SkinManifest,
  SkinSlotsConfig,
  SkinStageMetrics,
} from "./skin-types";

export const DEFAULT_SKIN_FONT_SANS =
  '"Resource Han Rounded CN", "Inter", "Noto Sans CJK SC", "Noto Sans CJK JP", "Microsoft YaHei", "PingFang SC", "Hiragino Sans GB", "Yu Gothic UI", "Segoe UI", "DejaVu Sans", sans-serif';

export const DEFAULT_SKIN_FONT_NUM =
  '"Torus", "Resource Han Rounded CN", "Inter", "Segoe UI", "Noto Sans", "DejaVu Sans", "Noto Sans CJK SC", "Microsoft YaHei", "PingFang SC", "Hiragino Sans GB", sans-serif';

export const BUILTIN_SKIN_IDS: readonly ThemePresetId[] = [
  "maigen-prism",
  "scorehub-card",
  "maigen-circle",
] as const;

const DEFAULT_DIFF_COLORS: Record<string, string> = {
  "0": "#22c55e",
  "1": "#eab308",
  "2": "#ef4444",
  "3": "#9333ea",
  "4": "#e2e8f0",
};

const SCOREHUB_LEVEL_COLORS = [
  "#6fe163",
  "#f8df3a",
  "#fc4255",
  "#9a15ff",
  "#dc9fff",
];

const SCOREHUB_ID_COLORS = [
  "#81d955",
  "#f5bd15",
  "#ff818d",
  "#9f51dc",
  "#8a00e2",
];

const DIFF_META_DEFAULTS: Record<number, { label: string; bg: string; text: string; accent: string }> = {
  0: { label: "BASIC", bg: "#22c55e", text: "#ffffff", accent: "#4ade80" },
  1: { label: "ADVANCED", bg: "#eab308", text: "#111827", accent: "#facc15" },
  2: { label: "EXPERT", bg: "#ef4444", text: "#ffffff", accent: "#f87171" },
  3: { label: "MASTER", bg: "#9333ea", text: "#ffffff", accent: "#c084fc" },
  4: { label: "Re:MASTER", bg: "#e2e8f0", text: "#581c87", accent: "#f1f5f9" },
};

const DEFAULT_SLOTS: Required<SkinSlotsConfig> = {
  topBadges: { x: 64, y: 50, visible: true },
  jacket: { x: 64, y: 118, size: 244, radius: 22, visible: true },
  meta: { x: 336, y: 122, width: 508, visible: true },
  title: { x: 64, y: 392, maxWidth: 780, fontSize: 40, visible: true },
  artist: { x: 64, y: 444, maxWidth: 780, fontSize: 22, visible: true },
  scoreCard: { x: 64, y: 496, width: 780, height: 236, radius: 24, visible: true },
  achievement: { x: 96, y: 520, fontSize: 58, visible: true },
  rankBadge: { x: 684, y: 522, width: 132, height: 64, fontSize: 50, imageDir: "assets/badges/", visible: true },
  rating: { x: 96, y: 618, fontSize: 44, visible: true },
  dxScore: { x: 284, y: 618, fontSize: 26, visible: true },
  statusBadges: { x: 816, y: 642, width: 190, height: 38, imageDir: "assets/badges/", visible: true },
  commentBox: { x: 64, y: 756, width: 780, height: 204, fontSize: 22, radius: 18, visible: true },
  footer: { x: 64, y: 1020, maxWidth: 780, fontSize: 21, visible: true },
  progressBar: { visible: true, height: 6 },
};

/** Fallback base manifest for custom third-party `.zip` skins that use `layoutPreset: "classic"`. */
const CLASSIC_CUSTOM_BASE: SkinManifest = {
  schemaVersion: 1,
  id: "custom-classic",
  name: "Custom Classic Skin",
  author: "Community",
  version: "1.0.0",
  layoutPreset: "classic",
  baseWidth: 1920,
  baseHeight: 1080,
  colors: {
    title: "#ffffff",
    subText: "rgba(203, 213, 225, 0.92)",
    mutedText: "rgba(148, 163, 184, 0.9)",
    rating: "#fbbf24",
    b15Accent: "#38bdf8",
    b35Accent: "#f472b6",
    cardBg: "rgba(15, 23, 42, 0.78)",
    cardBorder: "rgba(255, 255, 255, 0.14)",
    commentBg: "rgba(15, 23, 42, 0.66)",
    stageRing: "rgba(255, 255, 255, 0.22)",
    difficulties: { ...DEFAULT_DIFF_COLORS },
  },
  background: {
    mode: "jacket-blur",
    blurPx: 30,
    brightness: 0.42,
    saturate: 1.25,
    gradientStops: ["#0b1020", "#111827", "#090d16"],
    vignetteStops: ["rgba(7, 10, 19, 0.85)", "rgba(7, 10, 19, 0.72)", "rgba(7, 10, 19, 0.56)"],
  },
  chartStage: {
    x: 903,
    y: 65,
    size: 950,
    clipCircle: true,
    backdropColor: "rgba(6, 9, 16, 0.82)",
    ringColor: "rgba(255, 255, 255, 0.22)",
    ringWidth: 3,
  },
  slots: { ...DEFAULT_SLOTS },
};

export const BUILTIN_SKIN_MANIFESTS: Record<ThemePresetId, SkinManifest> = {
  "maigen-prism": {
    schemaVersion: 1,
    id: "maigen-prism",
    name: "mai-gen PRiSM (经典B50)",
    author: "Nick-bit233 (mai-gen-videob50) / maimai Score Hub",
    version: "1.0.0",
    description:
      "Classic Bilibili maimai B50 video layout adapted from Nick-bit233/mai-gen-videob50 (PRiSM preset) with cabinet mascot frame, per-difficulty score cards, sprite digits, badges, and stroked comment board.",
    layoutPreset: "maigen",
    baseWidth: 1920,
    baseHeight: 1080,
    colors: {
      title: "#ffffff",
      subText: "#ffffff",
      mutedText: "#e2e8f0",
      rating: "#fbbf24",
      b15Accent: "#38bdf8",
      b35Accent: "#f472b6",
      cardBg: "rgba(15, 23, 42, 0.82)",
      cardBorder: "rgba(255, 255, 255, 0.35)",
      commentBg: "rgba(15, 23, 42, 0.60)",
      stageRing: "rgba(118, 118, 118, 0.55)",
      difficulties: { ...DEFAULT_DIFF_COLORS },
    },
    background: {
      mode: "image",
      image: "assets/bg_prism.jpg",
      blurPx: 0,
      brightness: 0.85,
      saturate: 1.02,
      vignetteEnabled: false,
      contentFrameImage: "assets/content_base_maimai.png",
      introBgImage: "assets/intro_base_maimai_prism.png",
      introTextStyle: {
        color: "#ffffff",
        strokeColor: "#000000",
        strokeWidth: 5,
        fontSize: 44,
        align: "center",
      },
      gradientStops: ["#9ad6ff", "#c6f6eb", "#ffffff"],
    },
    chartStage: {
      x: 136,
      y: 208,
      size: 664,
      clipCircle: true,
      backdropColor: "#07090f",
      ringColor: "rgba(255, 255, 255, 0.16)",
      ringWidth: 2,
    },
    maigenCard: {
      x: 940,
      y: 170,
      scale: 0.55,
      headerX: 940,
      headerY: 100,
      headerFontSize: 50,
      headerStrokeColor: "#000000",
      headerStrokeWidth: 6,
      cardBgByDifficulty: {
        "0": "assets/cards/0.png",
        "1": "assets/cards/1.png",
        "2": "assets/cards/2.png",
        "3": "assets/cards/3.png",
        "4": "assets/cards/4.png",
      },
      achievementNumberDir: "assets/numbers/achievement",
      levelNumberDir: "assets/numbers/level",
      starImages: {
        "0": "assets/stars/0.png",
        "1": "assets/stars/1.png",
        "3": "assets/stars/3.png",
        "5": "assets/stars/5.png",
      },
    },
    slideAudio: {
      opening: "assets/audio/opening.m4a",
      ending: "assets/audio/ending.m4a",
    },
    slots: {
      ...DEFAULT_SLOTS,
      topBadges: { x: 940, y: 100, visible: true },
      jacket: { x: 964, y: 199, size: 219, radius: 8, visible: true },
      rankBadge: { imageDir: "assets/badges/", visible: true },
      statusBadges: { imageDir: "assets/badges/", visible: true },
      commentBox: {
        x: 1037,
        y: 608,
        width: 710,
        height: 355,
        fontSize: 28,
        color: "#ffffff",
        strokeColor: "#000000",
        strokeWidth: 4,
        visible: true,
      },
      footer: {
        x: 960,
        y: 1044,
        maxWidth: 880,
        fontSize: 21,
        color: "#ffffff",
        strokeColor: "#000000",
        strokeWidth: 4,
        visible: false,
      },
      progressBar: {
        visible: true,
        height: 6,
        color: "#ff87a3",
        bgColor: "rgba(0, 0, 0, 0.25)",
      },
    },
  },
  "scorehub-card": {
    schemaVersion: 1,
    id: "scorehub-card",
    name: "maimai score hub 网站风格",
    author: "maimai Score Hub",
    version: "2.4.0",
    description:
      "Main-site dark Mantine ScoreDetailSummary + frosted charcoal comment cards paired with CAD 1:1 satin white-silver 8-button arcade ring and airy pastel diagonal backdrop.",
    layoutPreset: "scorehub",
    baseWidth: 1920,
    baseHeight: 1080,
    colors: {
      title: "#f1f5f9",
      subText: "#e5e7eb",
      mutedText: "#9ca3af",
      rating: "#f1f5f9",
      b15Accent: "#5eead4",
      b35Accent: "#38bdf8",
      cardBg: "rgba(28, 30, 36, 0.88)",
      cardBorder: "rgba(255, 255, 255, 0.10)",
      commentBg: "rgba(28, 30, 36, 0.86)",
      stageRing: "rgba(255, 255, 255, 0.16)",
      difficulties: {
        "0": "#22c55e",
        "1": "#eab308",
        "2": "#ef4444",
        "3": "#9941ff",
        "4": "#b56bff",
      },
    },
    background: {
      mode: "gradient",
      blurPx: 0,
      brightness: 1.0,
      saturate: 1.0,
      vignetteEnabled: false,
      gradientStops: ["#9ad8fb", "#c6f4ec", "#fadce9"],
    },
    chartStage: {
      x: 136,
      y: 208,
      size: 664,
      clipCircle: true,
      backdropColor: "#07090f",
      ringColor: "rgba(255, 255, 255, 0.16)",
      ringWidth: 2,
    },
    scorehub: {
      dxStarDir: "assets/dx_stars",
    },
    slideAudio: {
      opening: "../maigen-circle/assets/audio/opening.m4a",
      ending: "../maigen-circle/assets/audio/ending.m4a",
    },
    slots: {
      ...DEFAULT_SLOTS,
      rankBadge: { imageDir: "assets/badges/", visible: true },
      statusBadges: { imageDir: "assets/badges/", visible: true },
      commentBox: {
        x: 955,
        y: 674,
        width: 875,
        height: 310,
        fontSize: 32,
        radius: 28,
        color: "#e5e7eb",
        bgColor: "rgba(28, 30, 36, 0.86)",
        borderColor: "rgba(255, 255, 255, 0.10)",
        visible: true,
      },
      footer: {
        visible: false,
      },
      progressBar: {
        visible: true,
        height: 6,
        color: "#38bdf8",
        bgColor: "rgba(15, 23, 42, 0.14)",
      },
    },
  },
  "maigen-circle": {
    schemaVersion: 1,
    id: "maigen-circle",
    name: "mai-gen CiRCLE (2026主题)",
    author: "Nick-bit233 (mai-gen-videob50) / maimai Score Hub",
    version: "1.0.0",
    description:
      "maimai DX CiRCLE 2026 visual theme adapted from Nick-bit233/mai-gen-videob50 with orbital pink/lime backdrop, CiRCLE OP/ED frame, cabinet mascot stage, and sprite score cards.",
    layoutPreset: "maigen",
    baseWidth: 1920,
    baseHeight: 1080,
    colors: {
      title: "#ffffff",
      subText: "#ffffff",
      mutedText: "#fce7f3",
      rating: "#fde047",
      b15Accent: "#002de8",
      b35Accent: "#ff5db1",
      cardBg: "rgba(44, 10, 56, 0.80)",
      cardBorder: "rgba(255, 255, 255, 0.42)",
      commentBg: "rgba(44, 10, 56, 0.62)",
      stageRing: "rgba(118, 118, 118, 0.55)",
      difficulties: { ...DEFAULT_DIFF_COLORS },
    },
    background: {
      mode: "image",
      image: "assets/bg_circle.jpg",
      blurPx: 0,
      brightness: 0.88,
      saturate: 1.04,
      vignetteEnabled: false,
      contentFrameImage: "assets/content_base_maimai.png",
      introBgImage: "assets/intro_base_maimai_circle.png",
      introTextStyle: {
        color: "#ffffff",
        strokeColor: "#000000",
        strokeWidth: 5,
        fontSize: 44,
        align: "center",
      },
      gradientStops: ["#ff79c6", "#ffaede", "#ffd7ef"],
    },
    chartStage: {
      x: 136,
      y: 208,
      size: 664,
      clipCircle: true,
      backdropColor: "#07090f",
      ringColor: "rgba(255, 255, 255, 0.16)",
      ringWidth: 2,
    },
    maigenCard: {
      x: 940,
      y: 170,
      scale: 0.55,
      headerX: 940,
      headerY: 100,
      headerFontSize: 50,
      headerStrokeColor: "#000000",
      headerStrokeWidth: 6,
      cardBgByDifficulty: {
        "0": "assets/cards/0.png",
        "1": "assets/cards/1.png",
        "2": "assets/cards/2.png",
        "3": "assets/cards/3.png",
        "4": "assets/cards/4.png",
      },
      achievementNumberDir: "assets/numbers/achievement",
      levelNumberDir: "assets/numbers/level",
      starImages: {
        "0": "assets/stars/0.png",
        "1": "assets/stars/1.png",
        "3": "assets/stars/3.png",
        "5": "assets/stars/5.png",
      },
    },
    slideAudio: {
      opening: "assets/audio/opening.m4a",
      ending: "assets/audio/ending.m4a",
    },
    slots: {
      ...DEFAULT_SLOTS,
      topBadges: { x: 940, y: 100, visible: true },
      jacket: { x: 964, y: 199, size: 219, radius: 8, visible: true },
      rankBadge: { imageDir: "assets/badges/", visible: true },
      statusBadges: { imageDir: "assets/badges/", visible: true },
      commentBox: {
        x: 1037,
        y: 608,
        width: 710,
        height: 355,
        fontSize: 28,
        color: "#ffffff",
        strokeColor: "#000000",
        strokeWidth: 4,
        visible: true,
      },
      footer: {
        x: 960,
        y: 1044,
        maxWidth: 880,
        fontSize: 21,
        color: "#ffffff",
        strokeColor: "#000000",
        strokeWidth: 4,
        visible: false,
      },
      progressBar: {
        visible: true,
        height: 6,
        color: "#002de8",
        bgColor: "rgba(0, 0, 0, 0.25)",
      },
    },
  },
};

/**
 * Returns one of the built-in skin manifests.
 * Any legacy preset ("dark-neon", "frost-glass", "arcade-prism") or unknown ID
 * gracefully falls back to `"maigen-prism"` without throwing.
 */
export function getBuiltinSkinManifest(preset?: string): SkinManifest {
  if (preset && preset in BUILTIN_SKIN_MANIFESTS) {
    return BUILTIN_SKIN_MANIFESTS[preset as ThemePresetId];
  }
  return BUILTIN_SKIN_MANIFESTS["maigen-prism"];
}

export function normalizeSkinManifest(
  raw: Partial<SkinManifest> | null | undefined,
  fallbackPreset: string = "maigen-prism",
): SkinManifest {
  if (!raw || typeof raw !== "object") {
    return getBuiltinSkinManifest(fallbackPreset);
  }

  let base: SkinManifest;
  if (raw.id && raw.id in BUILTIN_SKIN_MANIFESTS) {
    base = BUILTIN_SKIN_MANIFESTS[raw.id as ThemePresetId];
  } else if (raw.layoutPreset === "scorehub") {
    base = BUILTIN_SKIN_MANIFESTS["scorehub-card"];
  } else if (raw.layoutPreset === "maigen") {
    base = BUILTIN_SKIN_MANIFESTS["maigen-prism"];
  } else if (raw.layoutPreset === "classic" || (!raw.layoutPreset && !raw.maigenCard && !raw.scorehub && raw.id)) {
    base = CLASSIC_CUSTOM_BASE;
  } else {
    base = getBuiltinSkinManifest(fallbackPreset);
  }

  const baseSlots = base.slots ?? DEFAULT_SLOTS;
  const mergedSlots: SkinSlotsConfig = {
    topBadges: { ...DEFAULT_SLOTS.topBadges, ...(baseSlots.topBadges ?? {}), ...(raw.slots?.topBadges ?? {}) },
    jacket: { ...DEFAULT_SLOTS.jacket, ...(baseSlots.jacket ?? {}), ...(raw.slots?.jacket ?? {}) },
    meta: { ...DEFAULT_SLOTS.meta, ...(baseSlots.meta ?? {}), ...(raw.slots?.meta ?? {}) },
    title: { ...DEFAULT_SLOTS.title, ...(baseSlots.title ?? {}), ...(raw.slots?.title ?? {}) },
    artist: { ...DEFAULT_SLOTS.artist, ...(baseSlots.artist ?? {}), ...(raw.slots?.artist ?? {}) },
    scoreCard: { ...DEFAULT_SLOTS.scoreCard, ...(baseSlots.scoreCard ?? {}), ...(raw.slots?.scoreCard ?? {}) },
    achievement: { ...DEFAULT_SLOTS.achievement, ...(baseSlots.achievement ?? {}), ...(raw.slots?.achievement ?? {}) },
    rankBadge: { ...DEFAULT_SLOTS.rankBadge, ...(baseSlots.rankBadge ?? {}), ...(raw.slots?.rankBadge ?? {}) },
    rating: { ...DEFAULT_SLOTS.rating, ...(baseSlots.rating ?? {}), ...(raw.slots?.rating ?? {}) },
    dxScore: { ...DEFAULT_SLOTS.dxScore, ...(baseSlots.dxScore ?? {}), ...(raw.slots?.dxScore ?? {}) },
    statusBadges: {
      ...DEFAULT_SLOTS.statusBadges,
      ...(baseSlots.statusBadges ?? {}),
      ...(raw.slots?.statusBadges ?? {}),
    },
    commentBox: { ...DEFAULT_SLOTS.commentBox, ...(baseSlots.commentBox ?? {}), ...(raw.slots?.commentBox ?? {}) },
    footer: { ...DEFAULT_SLOTS.footer, ...(baseSlots.footer ?? {}), ...(raw.slots?.footer ?? {}) },
    progressBar: { ...DEFAULT_SLOTS.progressBar, ...(baseSlots.progressBar ?? {}), ...(raw.slots?.progressBar ?? {}) },
  };

  return {
    schemaVersion: 1,
    id: raw.id || base.id,
    name: raw.name || raw.id || base.name,
    author: raw.author ?? base.author,
    version: raw.version ?? base.version,
    description: raw.description ?? base.description,
    layoutPreset: raw.layoutPreset ?? base.layoutPreset ?? "maigen",
    baseWidth: typeof raw.baseWidth === "number" && raw.baseWidth > 0 ? raw.baseWidth : 1920,
    baseHeight: typeof raw.baseHeight === "number" && raw.baseHeight > 0 ? raw.baseHeight : 1080,
    fonts: raw.fonts ? { ...raw.fonts } : undefined,
    colors: {
      ...base.colors,
      ...(raw.colors ?? {}),
      difficulties: {
        ...DEFAULT_DIFF_COLORS,
        ...(base.colors.difficulties ?? {}),
        ...(raw.colors?.difficulties ?? {}),
      },
    },
    background: {
      ...base.background,
      ...(raw.background ?? {}),
      mode: raw.background?.mode ?? base.background.mode,
      introTextStyle: raw.background?.introTextStyle
        ? { ...(base.background.introTextStyle ?? {}), ...raw.background.introTextStyle }
        : base.background.introTextStyle,
    },
    chartStage: {
      ...base.chartStage,
      ...(raw.chartStage ?? {}),
    },
    maigenCard:
      raw.maigenCard || base.maigenCard
        ? {
            x: raw.maigenCard?.x ?? base.maigenCard?.x ?? 940,
            y: raw.maigenCard?.y ?? base.maigenCard?.y ?? 170,
            scale: raw.maigenCard?.scale ?? base.maigenCard?.scale ?? 0.55,
            headerX: raw.maigenCard?.headerX ?? base.maigenCard?.headerX,
            headerY: raw.maigenCard?.headerY ?? base.maigenCard?.headerY,
            headerFontSize: raw.maigenCard?.headerFontSize ?? base.maigenCard?.headerFontSize,
            headerStrokeColor: raw.maigenCard?.headerStrokeColor ?? base.maigenCard?.headerStrokeColor,
            headerStrokeWidth: raw.maigenCard?.headerStrokeWidth ?? base.maigenCard?.headerStrokeWidth,
            cardBgByDifficulty: raw.maigenCard?.cardBgByDifficulty ?? base.maigenCard?.cardBgByDifficulty,
            achievementNumberDir: raw.maigenCard?.achievementNumberDir ?? base.maigenCard?.achievementNumberDir,
            levelNumberDir: raw.maigenCard?.levelNumberDir ?? base.maigenCard?.levelNumberDir,
            starImages: raw.maigenCard?.starImages ?? base.maigenCard?.starImages,
          }
        : undefined,
    scorehub:
      raw.scorehub || base.scorehub
        ? {
            ...(base.scorehub ?? {}),
            ...(raw.scorehub ?? {}),
          }
        : undefined,
    slideAudio:
      raw.slideAudio || base.slideAudio
        ? {
            ...(base.slideAudio ?? {}),
            ...(raw.slideAudio ?? {}),
          }
        : undefined,
    slots: mergedSlots,
  };
}

function isDrawableReady(img: SkinDrawableImage | null | undefined): img is SkinDrawableImage {
  if (!img) return false;
  if (img.complete === false) return false;
  const w = img.naturalWidth ?? img.width;
  const h = img.naturalHeight ?? img.height;
  return w > 0 && h > 0;
}

function getImageSize(img: SkinDrawableImage): { w: number; h: number } {
  return {
    w: img.naturalWidth && img.naturalWidth > 0 ? img.naturalWidth : img.width,
    h: img.naturalHeight && img.naturalHeight > 0 ? img.naturalHeight : img.height,
  };
}

function resolveFonts(manifest: SkinManifest, assets?: SkinLoadedAssets): { sans: string; num: string } {
  const sans =
    assets?.fontFamilies?.sans ||
    manifest.fonts?.sansFamily ||
    DEFAULT_SKIN_FONT_SANS;
  const num =
    assets?.fontFamilies?.number ||
    manifest.fonts?.numberFamily ||
    DEFAULT_SKIN_FONT_NUM;
  return { sans, num };
}

function resolveDiffMeta(chartIndex: number, manifest: SkinManifest): {
  label: string;
  bg: string;
  text: string;
  accent: string;
} {
  const base = DIFF_META_DEFAULTS[chartIndex] ?? DIFF_META_DEFAULTS[3];
  const customBg = manifest.colors.difficulties?.[String(chartIndex)];
  return {
    label: base.label,
    bg: customBg || base.bg,
    text: base.text,
    accent: customBg || base.accent,
  };
}

function getRankInfo(achievement: number): { label: string; color: string } {
  if (achievement >= 1_005_000) return { label: "SSS+", color: "#fbbf24" };
  if (achievement >= 1_000_000) return { label: "SSS", color: "#fde047" };
  if (achievement >= 995_000) return { label: "SS+", color: "#fb923c" };
  if (achievement >= 990_000) return { label: "SS", color: "#fdba74" };
  if (achievement >= 980_000) return { label: "S+", color: "#f87171" };
  if (achievement >= 970_000) return { label: "S", color: "#fca5a5" };
  if (achievement >= 940_000) return { label: "AAA", color: "#c084fc" };
  if (achievement >= 900_000) return { label: "AA", color: "#a78bfa" };
  if (achievement >= 800_000) return { label: "A", color: "#94a3b8" };
  if (achievement >= 750_000) return { label: "BBB", color: "#60a5fa" };
  if (achievement >= 700_000) return { label: "BB", color: "#60a5fa" };
  if (achievement >= 600_000) return { label: "B", color: "#60a5fa" };
  if (achievement >= 500_000) return { label: "C", color: "#94a3b8" };
  return { label: "D", color: "#94a3b8" };
}

function getDxStars(dxScore: number | null, dxScoreMax: number | null): number {
  if (!dxScore || !dxScoreMax || dxScoreMax <= 0) return 0;
  const ratio = dxScore / dxScoreMax;
  if (ratio >= 0.97) return 5;
  if (ratio >= 0.95) return 4;
  if (ratio >= 0.93) return 3;
  if (ratio >= 0.9) return 2;
  if (ratio >= 0.85) return 1;
  return 0;
}

function getDxStarAssetTier(stars: number): string {
  if (stars >= 5) return "5";
  if (stars >= 3) return "3";
  if (stars >= 1) return "1";
  return "0";
}

function findScoreHubRatingTierKey(rating: number): string {
  if (rating < 1000) return "01";
  if (rating < 2000) return "02";
  if (rating < 4000) return "03";
  if (rating < 7000) return "04";
  if (rating < 10000) return "05";
  if (rating < 12000) return "06";
  if (rating < 13000) return "07";
  if (rating < 14000) return "08";
  if (rating < 14500) return "09";
  if (rating < 15000) return "10";
  return "11";
}

function formatFcBadge(fc: string | null): { text: string; bg: string } | null {
  switch (fc?.toLowerCase()) {
    case "app":
    case "ap+":
      return { text: "AP+", bg: "#f59e0b" };
    case "ap":
      return { text: "AP", bg: "#f97316" };
    case "fcp":
    case "fc+":
      return { text: "FC+", bg: "#10b981" };
    case "fc":
      return { text: "FC", bg: "#22c55e" };
    default:
      return null;
  }
}

function formatFsBadge(fs: string | null): { text: string; bg: string } | null {
  switch (fs?.toLowerCase()) {
    case "fsdp":
    case "fsd+":
    case "fdxp":
    case "fdx+":
      return { text: "FDX+", bg: "#f59e0b" };
    case "fsd":
    case "fdx":
      return { text: "FDX", bg: "#eab308" };
    case "fsp":
    case "fs+":
      return { text: "FS+", bg: "#3b82f6" };
    case "fs":
      return { text: "FS", bg: "#60a5fa" };
    case "sync":
      return { text: "SYNC", bg: "#64748b" };
    default:
      return null;
  }
}

function lookupBadgeImage(assets: SkinLoadedAssets | undefined, code: string): SkinDrawableImage | null {
  const badges = assets?.badges;
  if (!badges) return null;
  const upper = code.toUpperCase();
  const candidates = [
    upper,
    upper.replace("+", "P"),
    upper.replace("+", "_PLUS"),
    code,
  ];
  for (const key of candidates) {
    const img = badges[key];
    if (isDrawableReady(img)) return img;
  }
  return null;
}

function roundRectPath(
  ctx: SkinCanvasContext,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const rr = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function drawStyledText(
  ctx: SkinCanvasContext,
  text: string,
  x: number,
  y: number,
  strokeColor?: string,
  strokeWidth?: number,
): void {
  if (!text) return;
  if (strokeColor && strokeWidth && strokeWidth > 0) {
    ctx.lineJoin = "round";
    ctx.lineWidth = strokeWidth;
    ctx.strokeStyle = strokeColor;
    ctx.strokeText(text, x, y);
  }
  ctx.fillText(text, x, y);
}

function drawTruncatedText(
  ctx: SkinCanvasContext,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  strokeColor?: string,
  strokeWidth?: number,
): void {
  if (!text) return;
  if (ctx.measureText(text).width <= maxWidth) {
    drawStyledText(ctx, text, x, y, strokeColor, strokeWidth);
    return;
  }
  let s = text;
  while (s.length > 1 && ctx.measureText(s + "…").width > maxWidth) {
    s = s.slice(0, -1);
  }
  drawStyledText(ctx, s + "…", x, y, strokeColor, strokeWidth);
}

function wrapTextLines(
  ctx: SkinCanvasContext,
  text: string,
  maxWidth: number,
  maxLines: number,
): string[] {
  const lines: string[] = [];
  const paragraphs = text.replace(/\r/g, "").split("\n");
  for (const para of paragraphs) {
    if (lines.length >= maxLines) break;
    if (!para.trim()) {
      lines.push("");
      continue;
    }
    let current = "";
    for (const ch of Array.from(para)) {
      const next = current + ch;
      if (ctx.measureText(next).width > maxWidth && current.length > 0) {
        lines.push(current);
        current = ch;
        if (lines.length >= maxLines) break;
      } else {
        current = next;
      }
    }
    if (current && lines.length < maxLines) {
      lines.push(current);
    }
  }
  return lines.slice(0, maxLines);
}

function drawCoverImage(
  ctx: SkinCanvasContext,
  img: SkinDrawableImage,
  targetW: number,
  targetH: number,
  bleed = 1.0,
): void {
  const { w, h } = getImageSize(img);
  if (w <= 0 || h <= 0) return;
  const s = Math.max(targetW / w, targetH / h) * bleed;
  const dw = w * s;
  const dh = h * s;
  ctx.drawImage(img, (targetW - dw) / 2, (targetH - dh) / 2, dw, dh);
}

function drawImageContained(
  ctx: SkinCanvasContext,
  img: SkinDrawableImage,
  x: number,
  y: number,
  boxW: number,
  boxH: number,
  align: "left" | "center" | "right" = "center",
): number {
  const { w, h } = getImageSize(img);
  if (w <= 0 || h <= 0) return 0;
  const s = Math.min(boxW / w, boxH / h);
  const dw = w * s;
  const dh = h * s;
  let dx = x + (boxW - dw) / 2;
  if (align === "left") dx = x;
  else if (align === "right") dx = x + boxW - dw;
  const dy = y + (boxH - dh) / 2;
  ctx.drawImage(img, dx, dy, dw, dh);
  return dw;
}

export function getSkinStageMetrics(
  manifest: SkinManifest,
  width: number,
  height: number,
  section: "b15" | "b35" = "b15",
  theme?: B50ThemeConfig,
): SkinStageMetrics {
  const t = { ...DEFAULT_THEME, ...(theme ?? {}) };
  const baseWidth = manifest.baseWidth || 1920;
  const baseHeight = manifest.baseHeight || 1080;
  const scaleX = width / baseWidth;
  const scaleY = height / baseHeight;
  const uniformScale = Math.min(scaleX, scaleY);

  const stage = manifest.chartStage;
  const chartSize = Math.round(stage.size * uniformScale);
  const chartX = Math.round(stage.x * scaleX);
  const chartY = Math.round(stage.y * scaleY);

  const accentColor =
    t.accentColor && t.accentColor.trim()
      ? t.accentColor.trim()
      : section === "b15"
        ? manifest.colors.b15Accent
        : manifest.colors.b35Accent;

  const stageRingColor = stage.ringColor || manifest.colors.stageRing || "rgba(255, 255, 255, 0.22)";

  return {
    width,
    height,
    baseWidth,
    baseHeight,
    scaleX,
    scaleY,
    chartX,
    chartY,
    chartSize,
    clipCircle: stage.clipCircle !== false,
    stageRingColor,
    accentColor,
  };
}

/**
 * Draws a crisp stylized player avatar placeholder inside a rounded square when no avatar image is loaded.
 */
function drawAvatarPlaceholderVector(ctx: SkinCanvasContext, x: number, y: number, size: number): void {
  ctx.save();
  roundRectPath(ctx, x, y, size, size, 12);
  const g = ctx.createLinearGradient(x, y, x + size, y + size);
  g.addColorStop(0, "#6366f1");
  g.addColorStop(0.55, "#8b5cf6");
  g.addColorStop(1, "#ec4899");
  ctx.fillStyle = g;
  ctx.fill();
  ctx.clip();

  // Subtle highlight ring
  ctx.beginPath();
  ctx.arc(x + size * 0.5, y + size * 0.38, size * 0.2, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(255, 255, 255, 0.92)";
  ctx.fill();

  ctx.beginPath();
  ctx.arc(x + size * 0.5, y + size * 0.95, size * 0.36, Math.PI, Math.PI * 2);
  ctx.fillStyle = "rgba(255, 255, 255, 0.88)";
  ctx.fill();
  ctx.restore();

  ctx.save();
  roundRectPath(ctx, x, y, size, size, 12);
  ctx.lineWidth = 3;
  ctx.strokeStyle = "#ffffff";
  ctx.stroke();
  ctx.restore();
}

/**
 * 1:1 Replica of maimai Score Hub's Profile Nameplate (姓名框) from `score-export.profile-renderer.ts`.
 * Native coordinate system: 800x130, positioned at `(x, y)` and scaled by `scale`.
 */
function drawScoreHubNameplate(
  ctx: SkinCanvasContext,
  user: B50User,
  assets: SkinLoadedAssets | undefined,
  fonts: { sans: string; num: string },
  x: number,
  y: number,
  scale: number,
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);

  // Soft outer shadow behind the 800x130 plate
  ctx.save();
  roundRectPath(ctx, 0, 0, 800, 130, 12);
  ctx.shadowColor = "rgba(30, 27, 75, 0.28)";
  ctx.shadowBlur = 18;
  ctx.shadowOffsetY = 6;
  ctx.fillStyle = "#1e1b4b";
  ctx.fill();
  ctx.restore();

  // 1. Plate background (`UI_Plate_300501.png`, 800x130)
  ctx.save();
  roundRectPath(ctx, 0, 0, 800, 130, 12);
  ctx.clip();
  if (isDrawableReady(assets?.plateImage)) {
    ctx.drawImage(assets.plateImage, 0, 0, 800, 130);
  } else {
    const pg = ctx.createLinearGradient(0, 0, 800, 130);
    pg.addColorStop(0, "#1e1b4b");
    pg.addColorStop(0.5, "#312e81");
    pg.addColorStop(1, "#581c87");
    ctx.fillStyle = pg;
    ctx.fillRect(0, 0, 800, 130);
  }
  ctx.restore();

  // Crisp white outer plate border
  ctx.save();
  roundRectPath(ctx, 0, 0, 800, 130, 12);
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = "rgba(255, 255, 255, 0.85)";
  ctx.stroke();
  ctx.restore();

  // 2. Square Avatar at (5, 5, 120, 120) — exact Score Hub coords (PX+5, 65 -> local 5, 5)
  if (isDrawableReady(assets?.avatarPlaceholderImage)) {
    ctx.save();
    roundRectPath(ctx, 5, 5, 120, 120, 10);
    ctx.clip();
    ctx.drawImage(assets.avatarPlaceholderImage, 5, 5, 120, 120);
    ctx.restore();
  } else {
    drawAvatarPlaceholderVector(ctx, 5, 5, 120);
  }

  // 3. DX Rating Bar at (135, 12, 186, 35) + 5 Rating Digits at (220 + 15*n, 20, 17, 20)
  const tierKey = findScoreHubRatingTierKey(user.rating);
  const ratingBarImg = assets?.ratingBars?.[tierKey] ?? assets?.ratingBars?.["11"];
  if (isDrawableReady(ratingBarImg)) {
    ctx.drawImage(ratingBarImg, 135, 12, 186, 35);
  } else {
    ctx.save();
    roundRectPath(ctx, 135, 12, 186, 35, 10);
    const rg = ctx.createLinearGradient(135, 12, 321, 12);
    rg.addColorStop(0, "#f472b6");
    rg.addColorStop(0.35, "#fbbf24");
    rg.addColorStop(0.7, "#34d399");
    rg.addColorStop(1, "#38bdf8");
    ctx.fillStyle = rg;
    ctx.fill();
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.font = `800 12px ${fonts.num}`;
    ctx.fillStyle = "#1e1b4b";
    ctx.textBaseline = "middle";
    ctx.textAlign = "left";
    ctx.fillText("DX RATING", 143, 30);
    ctx.restore();
  }

  const ratingStr = String(Math.max(0, Math.round(user.rating))).padStart(5, "0");
  const hasRatingDigits =
    assets?.ratingDigits && Array.from(ratingStr).every((d) => isDrawableReady(assets.ratingDigits?.[d]));
  if (hasRatingDigits && assets?.ratingDigits) {
    for (let n = 0; n < ratingStr.length; n++) {
      const digitImg = assets.ratingDigits[ratingStr[n]];
      ctx.drawImage(digitImg, 220 + 15 * n, 20, 17, 20);
    }
  } else {
    ctx.save();
    ctx.font = `900 18px ${fonts.num}`;
    ctx.fillStyle = "#fde047";
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    drawStyledText(ctx, String(user.rating), 312, 30, "#000000", 3);
    ctx.restore();
  }

  // 4. Class Rank badge at (320, 0, 90, 54)
  if (isDrawableReady(assets?.classRankImage)) {
    ctx.drawImage(assets.classRankImage, 320, 0, 90, 54);
  }

  // 5. Username box (`Name.png`) at (135, 55) + username text at (145, 75)
  if (isDrawableReady(assets?.nameBgImage)) {
    const { w, h } = getImageSize(assets.nameBgImage);
    ctx.drawImage(assets.nameBgImage, 135, 55, w, h);
  } else {
    ctx.save();
    roundRectPath(ctx, 135, 55, 270, 38, 8);
    ctx.fillStyle = "#ffffff";
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = "#c2410c";
    ctx.stroke();
    ctx.restore();
  }
  ctx.save();
  ctx.font = `700 24px ${fonts.sans}`;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#0f172a";
  drawTruncatedText(ctx, user.displayName || "PLAYER", 145, 75, 250);
  ctx.restore();

  // 6. Rainbow Title Bar (`UI_CMN_Shougou_Rainbow.png`) at (135, 100, 270, 27) + centered title at (270, 113)
  if (isDrawableReady(assets?.shougouImage)) {
    ctx.drawImage(assets.shougouImage, 135, 100, 270, 27);
  } else {
    ctx.save();
    roundRectPath(ctx, 135, 100, 270, 27, 13);
    const sg = ctx.createLinearGradient(135, 100, 405, 100);
    sg.addColorStop(0, "#fecdd3");
    sg.addColorStop(0.35, "#fef08a");
    sg.addColorStop(0.65, "#bbf7d0");
    sg.addColorStop(1, "#bae6fd");
    ctx.fillStyle = sg;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = "#f97316";
    ctx.stroke();
    ctx.restore();
  }
  const titleLabel = user.title?.trim() || `B35 ${user.b35Sum} + B15 ${user.b15Sum}`;
  ctx.save();
  ctx.font = `700 13px ${fonts.sans}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "rgba(0, 0, 0, 0.82)";
  drawTruncatedText(ctx, titleLabel, 270, 113.5, 246);
  ctx.restore();

  ctx.restore();
}

/**
 * 1:1 Replica of maimai Score Hub's Best 50 Score Card (`264x109`) from `score-export.card-renderer.ts`.
 * Drawn at `(x, y)` scaled cleanly by `scale` (e.g. `3.12` -> `824x340px` crisp 1080p!).
 */
function drawScoreHubB50Card(
  ctx: SkinCanvasContext,
  entry: B50Entry,
  coverImg: SkinDrawableImage | null,
  assets: SkinLoadedAssets | undefined,
  fonts: { sans: string; num: string },
  x: number,
  y: number,
  scale: number,
  showDxScore: boolean,
): void {
  const diffIdx = Math.max(0, Math.min(4, entry.chartIndex ?? 3));
  const levelColor = SCOREHUB_LEVEL_COLORS[diffIdx] ?? "#9a15ff";
  const idColor = SCOREHUB_ID_COLORS[diffIdx] ?? "#9f51dc";
  const textColor = diffIdx === 4 ? "#8a00e2" : "#ffffff";

  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);

  // Soft elevation shadow matching Score Hub UI
  ctx.save();
  roundRectPath(ctx, 0, 0, 264, 109, 8);
  ctx.shadowColor = "rgba(30, 27, 75, 0.25)";
  ctx.shadowBlur = 10;
  ctx.shadowOffsetY = 4;
  ctx.fillStyle = levelColor;
  ctx.fill();
  ctx.restore();

  // 1. Per-difficulty card background (`b50_score_{basic..remaster}.png`, 264x109)
  const diffBg = assets?.cardBgByDifficulty?.[String(diffIdx)];
  if (isDrawableReady(diffBg)) {
    ctx.drawImage(diffBg, 0, 0, 264, 109);
  } else {
    ctx.save();
    roundRectPath(ctx, 0, 0, 264, 109, 8);
    ctx.fillStyle = levelColor;
    ctx.fill();
    // Bottom white badge strip
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 77, 264, 32);
    // Thin white title separator
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(91, 24, 169, 2);
    ctx.restore();
  }

  // 2. Jacket cover at (12, 12, 75, 75) — exact score-export.card-renderer.ts:100-105
  if (isDrawableReady(coverImg)) {
    ctx.drawImage(coverImg, 12, 12, 75, 75);
  } else {
    ctx.save();
    ctx.fillStyle = "#1f2937";
    ctx.fillRect(12, 12, 75, 75);
    ctx.fillStyle = "#e2e8f0";
    ctx.font = `700 10px ${fonts.sans}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("No Cover", 49.5, 49.5);
    ctx.restore();
  }

  // 3. Song title at (93, 14), maxW = 163 — exact line 120-124
  ctx.save();
  ctx.font = `700 14px ${fonts.sans}`;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillStyle = textColor;
  drawTruncatedText(ctx, entry.title, 93, 14, 163);

  // 4. Achievement score at (93, 38) — exact line 126-129
  const scoreText = entry.score || `${(entry.achievement / 10000).toFixed(4)}%`;
  ctx.font = `800 22px ${fonts.num}`;
  ctx.fillStyle = textColor;
  ctx.fillText(scoreText, 93, 38);

  // 5. Constant → Rating at (93, 65) + DX Score at (219, 65) — exact line 131-152
  const ds = Number.isFinite(entry.detailLevel) ? entry.detailLevel.toFixed(1) : entry.level;
  const ra = Math.round(entry.rating);
  const dxScoreText =
    showDxScore && entry.dxScore != null && entry.dxScoreMax != null
      ? `${entry.dxScore}/${entry.dxScoreMax}`
      : showDxScore && entry.dxScore != null
        ? String(entry.dxScore)
        : null;
  ctx.font = `700 15px ${fonts.num}`;
  ctx.textAlign = "left";
  drawTruncatedText(ctx, `${ds} → ${ra}`, 93, 65, dxScoreText ? 112 : 163);
  if (dxScoreText) {
    ctx.textAlign = "center";
    ctx.fillText(dxScoreText, 219, 65);
  }
  ctx.restore();

  // 6. Chart Type badge (`DX.png` / `SD.png`) at (51, 91, 37, 14) — exact line 154-165
  const typeCode = entry.type === "dx" ? "DX" : "STD";
  const typeImg = lookupBadgeImage(assets, typeCode);
  if (typeImg) {
    ctx.drawImage(typeImg, 51, 91, 37, 14);
  } else {
    ctx.save();
    roundRectPath(ctx, 51, 91, 34, 14, 3);
    ctx.fillStyle = entry.type === "dx" ? "#f97316" : "#3b82f6";
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.font = `800 9px ${fonts.num}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(typeCode, 68, 98);
    ctx.restore();
  }

  // 7. Rank icon (`UI_TTR_Rank_*.png`) at (92, 78, 63, 28) — exact line 167-178
  const rankInfo = getRankInfo(entry.achievement);
  const rankImg = lookupBadgeImage(assets, rankInfo.label);
  if (rankImg) {
    ctx.drawImage(rankImg, 92, 78, 63, 28);
  } else {
    ctx.save();
    ctx.font = `900 16px ${fonts.num}`;
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.fillStyle = "#f59e0b";
    drawStyledText(ctx, rankInfo.label, 98, 84, "#000000", 1.5);
    ctx.restore();
  }

  // 8. FC badge at (154, 77, 34, 34) — exact line 180-198
  const fcBadge = formatFcBadge(entry.fc);
  if (fcBadge) {
    const fcImg = lookupBadgeImage(assets, fcBadge.text);
    if (fcImg) {
      ctx.drawImage(fcImg, 154, 77, 34, 34);
    } else {
      ctx.save();
      ctx.beginPath();
      ctx.arc(171, 94, 14, 0, Math.PI * 2);
      ctx.fillStyle = fcBadge.bg;
      ctx.fill();
      ctx.font = `800 9px ${fonts.num}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "#ffffff";
      ctx.fillText(fcBadge.text, 171, 94);
      ctx.restore();
    }
  }

  // 9. FS badge at (185, 77, 34, 34) — exact line 200-218
  const fsBadge = formatFsBadge(entry.fs);
  if (fsBadge) {
    const fsImg = lookupBadgeImage(assets, fsBadge.text);
    if (fsImg) {
      ctx.drawImage(fsImg, 185, 77, 34, 34);
    } else {
      ctx.save();
      ctx.beginPath();
      ctx.arc(202, 94, 14, 0, Math.PI * 2);
      ctx.fillStyle = fsBadge.bg;
      ctx.fill();
      ctx.font = `800 8px ${fonts.num}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "#ffffff";
      ctx.fillText(fsBadge.text, 202, 94);
      ctx.restore();
    }
  }

  // 10. DX Star Gauge (`UI_GAM_Gauge_DXScoreIcon_0{1..5}.png`) at (217, 80, 47, 26) — exact line 220-225
  const stars = getDxStars(entry.dxScore, entry.dxScoreMax);
  if (showDxScore && stars > 0) {
    const dxStarImg = assets?.dxStars?.[String(stars)];
    if (isDrawableReady(dxStarImg)) {
      ctx.drawImage(dxStarImg, 217, 80, 47, 26);
    } else {
      ctx.save();
      ctx.font = `700 10px ${fonts.sans}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = stars >= 5 ? "#f59e0b" : stars >= 3 ? "#fb923c" : "#22c55e";
      ctx.fillText("★".repeat(stars), 240, 93);
      ctx.restore();
    }
  }

  // 11. Song ID at (26, 98), centered, color = ID_COLORS[diffIdx] — exact line 227-231
  ctx.save();
  ctx.font = `700 13px ${fonts.num}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = idColor;
  ctx.fillText(entry.musicId, 26, 98);
  ctx.restore();

  ctx.restore();
}

/**
 * Official Score Hub footer bar (`design.png` + stroked "Generated by MaiScoreHub").
 */
function drawScoreHubFooterBar(
  ctx: SkinCanvasContext,
  assets: SkinLoadedAssets | undefined,
  fonts: { sans: string; num: string },
  x: number,
  y: number,
  w: number,
  h: number,
  creditText = "Generated by MaiScoreHub",
): void {
  ctx.save();
  if (isDrawableReady(assets?.designBarImage)) {
    ctx.drawImage(assets.designBarImage, x, y, w, h);
  } else {
    roundRectPath(ctx, x, y + 6, w, h - 12, (h - 12) / 2);
    ctx.fillStyle = "rgba(255, 255, 255, 0.92)";
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = "#2dd4bf";
    ctx.stroke();
  }
  ctx.font = `800 22px ${fonts.sans}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#7c81ff";
  drawStyledText(ctx, creditText, x + w / 2, y + h / 2 + 1, "#ffffff", 5);
  ctx.restore();
}

/**
 * Paints B5 ("浅色冰晶几何") from `scorehub-bg-mocks.html`:
 * crisp architectural sky-white diagonal wash + 4 pastel glassmorphic color orbs +
 * precision 60px architectural micro-grid + translucent icy glass diagonal ribbons +
 * concentric instrument dial rings around the CAD bezel + rotated crystal prism diamonds.
 * Shared by clip frames and text slides (`renderSlideFrame`) on `scorehub-card`.
 */
function drawScoreHubSchemeABackground(
  ctx: SkinCanvasContext,
  baseW: number,
  baseH: number,
): void {
  ctx.save();

  // 1. Crisp bright Score Hub architectural sky-white base
  const base = ctx.createLinearGradient(0, 0, baseW, baseH);
  base.addColorStop(0.0, "#e6f2ff");
  base.addColorStop(0.45, "#eef6fb");
  base.addColorStop(0.8, "#f3edff");
  base.addColorStop(1.0, "#fceaf4");
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, baseW, baseH);

  // 2. Saturated soft glassmorphic color washes
  const blobs: ReadonlyArray<{ x: number; y: number; r: number; c: string }> = [
    { x: 420, y: 220, r: 620, c: "rgba(56, 189, 248, 0.34)" },
    { x: 1680, y: 180, r: 580, c: "rgba(129, 140, 248, 0.28)" },
    { x: 1640, y: 920, r: 620, c: "rgba(244, 114, 182, 0.30)" },
    { x: 320, y: 960, r: 520, c: "rgba(45, 212, 191, 0.26)" },
  ];
  for (const b of blobs) {
    const g = ctx.createRadialGradient(b.x, b.y, 10, b.x, b.y, b.r);
    g.addColorStop(0, b.c);
    g.addColorStop(1, "rgba(255, 255, 255, 0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, baseW, baseH);
  }

  // 3. Precision 60px architectural micro-grid
  ctx.save();
  ctx.strokeStyle = "rgba(30, 64, 175, 0.055)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = 0; x <= baseW; x += 60) {
    ctx.moveTo(x, 0);
    ctx.lineTo(x, baseH);
  }
  for (let y = 0; y <= baseH; y += 60) {
    ctx.moveTo(0, y);
    ctx.lineTo(baseW, y);
  }
  ctx.stroke();

  // 4. Bold frosted icy glass diagonal ribbons
  ctx.fillStyle = "rgba(255, 255, 255, 0.44)";
  ctx.beginPath();
  ctx.moveTo(760, 0);
  ctx.lineTo(940, 0);
  ctx.lineTo(660, baseH);
  ctx.lineTo(480, baseH);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = "rgba(255, 255, 255, 0.30)";
  ctx.beginPath();
  ctx.moveTo(1480, 0);
  ctx.lineTo(1580, 0);
  ctx.lineTo(1300, baseH);
  ctx.lineTo(1200, baseH);
  ctx.closePath();
  ctx.fill();

  // 5. Concentric instrument dial rings around CAD bezel center (468, 540)
  const cx = 468;
  const cy = 540;
  ctx.strokeStyle = "rgba(51, 154, 240, 0.22)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy, 488, 0, Math.PI * 2);
  ctx.stroke();

  // Dashed outer instrument ring (r=540, ~[12, 16] dash period via isomorphic multi-arc segments)
  const dashSegments = 121;
  const dashStep = (Math.PI * 2) / dashSegments;
  ctx.strokeStyle = "rgba(99, 102, 241, 0.22)";
  ctx.lineWidth = 2;
  ctx.lineCap = "butt";
  for (let i = 0; i < dashSegments; i++) {
    const a0 = i * dashStep;
    const a1 = a0 + dashStep * 0.43;
    ctx.beginPath();
    ctx.arc(cx, cy, 540, a0, a1);
    ctx.stroke();
  }

  // 6. Translucent rotated geometric crystal prism accents (45° diamond polygons, zero ctx.rotate)
  const prisms: ReadonlyArray<readonly [number, number, number, string]> = [
    [930, 94, 28, "rgba(56, 189, 248, 0.30)"],
    [1830, 120, 34, "rgba(168, 85, 247, 0.24)"],
    [905, 972, 24, "rgba(244, 114, 182, 0.30)"],
    [72, 92, 26, "rgba(45, 212, 191, 0.32)"],
  ];
  for (const [px, py, size, col] of prisms) {
    const d = size * Math.SQRT1_2;
    ctx.beginPath();
    ctx.moveTo(px, py - d);
    ctx.lineTo(px + d, py);
    ctx.lineTo(px, py + d);
    ctx.lineTo(px - d, py);
    ctx.closePath();
    ctx.fillStyle = col;
    ctx.fill();
    ctx.strokeStyle = "rgba(255, 255, 255, 0.75)";
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  ctx.restore();
  ctx.restore();
}

function drawD1Pill(
  ctx: SkinCanvasContext,
  x: number,
  y: number,
  text: string,
  opts: {
    bg?: string;
    border?: string;
    color: string;
    h?: number;
    r?: number;
    px?: number;
    fontSize?: number;
    weight?: number;
    fontFamily: string;
    maxWidth?: number;
  },
): number {
  const h = opts.h ?? 38;
  const r = opts.r ?? h / 2;
  const px = opts.px ?? 16;
  const fs = opts.fontSize ?? 21;
  const weight = opts.weight ?? 700;

  ctx.save();
  ctx.font = `${weight} ${fs}px ${opts.fontFamily}`;
  const rawW = ctx.measureText(text).width + px * 2;
  const w = opts.maxWidth ? Math.min(opts.maxWidth, Math.ceil(rawW)) : Math.ceil(rawW);

  roundRectPath(ctx, x, y, w, h, r);
  if (opts.bg) {
    ctx.fillStyle = opts.bg;
    ctx.fill();
  }
  if (opts.border) {
    ctx.strokeStyle = opts.border;
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  ctx.fillStyle = opts.color;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  drawTruncatedText(ctx, text, x + px, y + h / 2 + 1, Math.max(20, w - px * 2));
  ctx.restore();
  return w;
}

function drawDashedCircleOutline(
  ctx: SkinCanvasContext,
  cx: number,
  cy: number,
  r: number,
  strokeStyle: string,
  lineWidth = 2.5,
  segments = 16,
): void {
  ctx.save();
  ctx.strokeStyle = strokeStyle;
  ctx.lineWidth = lineWidth;
  ctx.lineCap = "round";
  const step = (Math.PI * 2) / segments;
  for (let i = 0; i < segments; i++) {
    const a0 = i * step;
    const a1 = a0 + step * 0.48;
    ctx.beginPath();
    ctx.arc(cx, cy, r, a0, a1);
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Renders D1 ("亮白毛玻璃 Detail") for `scorehub-card` (`maimai score hub 网站风格`):
 * - Airy pastel diagonal glow backdrop (shared with `renderSlideFrame`)
 * - Left CAD 1:1 (`1 : 1.365`, 19.5° buttons) A1 metallic 8-button arcade ring + warm yellow LEDs
 * - Upper frosted-white main-site `ScoreDetailSummary` card (unclipped jacket + 3 mini-pills
 *   `DX`/`标准`, `新曲 / B15 #..`, `# <musicId>` + bold title & artist + solid difficulty pill &
 *   outlined level pill + rainbow rank PNG + unstroked modern `%` + `FC`/`FS` PNGs with subtle
 *   dashed placeholder when empty + twin light-border data tiles for `DX Rating` & `DX 分数`)
 * - Lower matching frosted-white comment card (hidden cleanly & top card centered when empty)
 * - Subtle bottom-right `brand_logo.png` + `maimai score hub` watermark
 */
function renderScoreHubBackdropContent(
  ctx: SkinCanvasContext,
  params: RenderClipBackdropParams,
  metrics: SkinStageMetrics,
  fonts: { sans: string; num: string },
  t: B50ThemeConfig,
): void {
  const { entry, coverImg, manifest, assets } = params;
  const baseW = metrics.baseWidth;
  const baseH = metrics.baseHeight;
  const diffIdx = Math.max(0, Math.min(4, entry.chartIndex ?? 3));
  const diff = resolveDiffMeta(diffIdx, manifest);
  const rankInfo = getRankInfo(entry.achievement);
  const sectionTag = entry.section === "b15" ? "B15" : "B35";

  // 1. Airy pastel backdrop
  drawScoreHubSchemeABackground(ctx, baseW, baseH);

  // 2. Left CAD 1:1 (1 : 1.365) metallic 8-button arcade ring
  drawMaigenA1Bezel(ctx, manifest);

  // 3. Right Column Geometry (x = 955..1830, w = 875) — fixed Y layout so songs never jump vertically
  const commentSlot = manifest.slots.commentBox ?? {};
  const trimmedComment = entry.comment?.trim() ?? "";
  const showCommentCard = commentSlot.visible !== false;

  const rx = 955;
  const rw = 875;
  const detailH = 540;
  const gap = 28;
  const commentH = 310;
  const totalH = showCommentCard ? detailH + gap + commentH : detailH;
  const topY = Math.round((baseH - totalH) / 2) - 8;

  // Dark Mantine charcoal surfaces sitting cleanly on the airy pastel backdrop
  const cardBg = "rgba(28, 30, 36, 0.88)";
  const commentCardBg = "rgba(28, 30, 36, 0.86)";
  const cardBorder = "rgba(255, 255, 255, 0.10)";
  const tileBg = "rgba(255, 255, 255, 0.05)";
  const tileBorder = "rgba(255, 255, 255, 0.10)";
  const titleColor = "#f1f5f9";
  const bodyColor = "#e5e7eb";
  const subColor = "#9ca3af";
  const cardR = 28;
  const pad = 42;

  // Main Detail Dark Mantine Card
  ctx.save();
  ctx.shadowColor = "rgba(15, 23, 42, 0.34)";
  ctx.shadowBlur = 36;
  ctx.shadowOffsetY = 12;
  roundRectPath(ctx, rx, topY, rw, detailH, cardR);
  ctx.fillStyle = cardBg;
  ctx.fill();
  ctx.restore();

  ctx.save();
  roundRectPath(ctx, rx, topY, rw, detailH, cardR);
  ctx.strokeStyle = cardBorder;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();

  // 3a. Header row: Clean unclipped rounded jacket + 3-row Dark Mantine Detail metadata
  const jSize = 204;
  const jx = rx + pad;
  const jy = topY + pad;

  ctx.save();
  roundRectPath(ctx, jx, jy, jSize, jSize, 20);
  ctx.fillStyle = "#111827";
  ctx.fill();
  if (isDrawableReady(coverImg)) {
    ctx.clip();
    ctx.drawImage(coverImg, jx, jy, jSize, jSize);
  }
  ctx.restore();

  ctx.save();
  roundRectPath(ctx, jx, jy, jSize, jSize, 20);
  ctx.strokeStyle = "rgba(255, 255, 255, 0.12)";
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();

  // Top 3 dark-mode Mantine pills (`DX`/`标准`, `新曲 / B15 #..`, `# <musicId>`)
  const ix = jx + jSize + 30;
  const metaMaxW = rx + rw - pad - ix;
  const ty1 = jy + 4;
  const isStandard = entry.type === "standard";
  const typeText = isStandard ? "标准" : "DX";
  const typeBg = isStandard ? "#228be6" : "#fd7e14";
  const bucketText = `${entry.section === "b15" ? "新曲" : "旧曲"} / ${sectionTag} #${entry.rank}`;

  let tx = ix;
  tx +=
    drawD1Pill(ctx, tx, ty1, typeText, {
      bg: typeBg,
      color: "#ffffff",
      h: 38,
      fontSize: 21,
      px: 16,
      fontFamily: fonts.sans,
    }) + 12;
  tx +=
    drawD1Pill(ctx, tx, ty1, bucketText, {
      bg: "rgba(20, 184, 166, 0.22)",
      color: "#5eead4",
      h: 38,
      fontSize: 21,
      px: 16,
      fontFamily: fonts.sans,
    }) + 12;
  const remainPillW = rx + rw - pad - tx;
  if (remainPillW >= 68) {
    drawD1Pill(ctx, tx, ty1, `# ${entry.musicId}`, {
      bg: "rgba(148, 163, 184, 0.16)",
      color: "#cbd5e1",
      h: 38,
      fontSize: 21,
      px: 16,
      fontFamily: fonts.num,
      maxWidth: remainPillW,
    });
  }

  // Title + Artist
  ctx.save();
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  ctx.fillStyle = titleColor;
  let titleFs = 44;
  ctx.font = `800 ${titleFs}px ${fonts.sans}`;
  while (titleFs > 28 && ctx.measureText(entry.title).width > metaMaxW) {
    titleFs -= 2;
    ctx.font = `800 ${titleFs}px ${fonts.sans}`;
  }
  drawTruncatedText(ctx, entry.title, ix, jy + 58, metaMaxW);

  ctx.fillStyle = subColor;
  ctx.font = `500 25px ${fonts.sans}`;
  drawTruncatedText(ctx, entry.artist || "", ix, jy + 114, metaMaxW);
  ctx.restore();

  // Solid Difficulty pill + Dark Outlined Level pill (`14+ (14.8)`)
  const ty3 = jy + 160;
  const dsStr = Number.isFinite(entry.detailLevel) ? entry.detailLevel.toFixed(1) : "";
  const levelDisplay =
    entry.level && dsStr && entry.level !== dsStr
      ? `${entry.level} (${dsStr})`
      : dsStr || entry.level || "—";

  const dw = drawD1Pill(ctx, ix, ty3, diff.label, {
    bg: diff.bg,
    color: diffIdx === 1 ? "#422006" : "#ffffff",
    h: 40,
    fontSize: 21,
    px: 18,
    fontFamily: fonts.num,
  });
  drawD1Pill(ctx, ix + dw + 12, ty3, levelDisplay, {
    bg: "rgba(255, 255, 255, 0.08)",
    border: "rgba(255, 255, 255, 0.16)",
    color: titleColor,
    h: 40,
    fontSize: 22,
    px: 18,
    weight: 700,
    fontFamily: fonts.num,
    maxWidth: Math.max(90, metaMaxW - dw - 12),
  });

  // 3b. Achievement Hero Row: rainbow rank PNG + crisp light unstroked `%` + FC/FS PNGs (subtle dark circle when empty)
  const achY = jy + jSize + 58;
  const scoreStr = `${(entry.achievement / 10000).toFixed(4)}%`;
  const rankImg = lookupBadgeImage(assets, rankInfo.label);
  const rankH = 66;
  let rankW = 142;

  if (rankImg) {
    const { w: rw0, h: rh0 } = getImageSize(rankImg);
    rankW = rh0 > 0 ? Math.round(rankH * (rw0 / rh0)) : 142;
    ctx.save();
    ctx.shadowColor = "rgba(0, 0, 0, 0.35)";
    ctx.shadowBlur = 12;
    ctx.shadowOffsetY = 2;
    ctx.drawImage(rankImg, jx, Math.round(achY - rankH / 2), rankW, rankH);
    ctx.restore();
  } else {
    ctx.save();
    ctx.font = `900 54px ${fonts.num}`;
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillStyle = rankInfo.color;
    drawStyledText(ctx, rankInfo.label, jx + 4, achY, "#0f172a", 4);
    rankW = Math.ceil(ctx.measureText(rankInfo.label).width) + 8;
    ctx.restore();
  }

  const scoreX = jx + rankW + 26;
  const maxHeroRight = rx + rw - pad;
  const iconsReserveW = 28 + 56 + 12 + 56; // gap + FC + gap + FS
  const maxScoreW = Math.max(200, maxHeroRight - scoreX - iconsReserveW);

  ctx.save();
  let scoreFs = 66;
  ctx.font = `600 ${scoreFs}px ${fonts.num}`;
  while (scoreFs > 46 && ctx.measureText(scoreStr).width > maxScoreW) {
    scoreFs -= 2;
    ctx.font = `600 ${scoreFs}px ${fonts.num}`;
  }
  ctx.fillStyle = titleColor;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText(scoreStr, scoreX, achY + 2);
  const scoreW = ctx.measureText(scoreStr).width;
  ctx.restore();

  const fcBadge = formatFcBadge(entry.fc);
  const fsBadge = formatFsBadge(entry.fs);
  const drawHeroStatusSlot = (slotCx: number, badge: { text: string; bg: string } | null) => {
    const sz = 56;
    if (!badge) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(slotCx, achY, 27, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(255, 255, 255, 0.14)";
      ctx.fill();
      ctx.strokeStyle = "rgba(255, 255, 255, 0.18)";
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();
      return;
    }
    const img = lookupBadgeImage(assets, badge.text);
    if (img) {
      ctx.save();
      ctx.shadowColor = "rgba(0, 0, 0, 0.35)";
      ctx.shadowBlur = 10;
      ctx.shadowOffsetY = 2;
      ctx.drawImage(img, Math.round(slotCx - sz / 2), Math.round(achY - sz / 2), sz, sz);
      ctx.restore();
    } else {
      ctx.save();
      ctx.beginPath();
      ctx.arc(slotCx, achY, 27, 0, Math.PI * 2);
      ctx.fillStyle = badge.bg;
      ctx.fill();
      ctx.lineWidth = 4;
      ctx.strokeStyle = "#dcfce7";
      ctx.stroke();
      ctx.fillStyle = "#ffffff";
      ctx.font = `900 20px ${fonts.num}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(badge.text, slotCx, achY + 1);
      ctx.restore();
    }
  };
  const iconStartCx = scoreX + scoreW + 56;
  drawHeroStatusSlot(iconStartCx, fcBadge);
  drawHeroStatusSlot(iconStartCx + 68, fsBadge);

  // 3c. Twin Dark Tiles (`DX Rating` and `DX 分数` with `dx_stars` PNG top-right)
  const tileY = achY + 62;
  const tileH = 132;
  const tileGap = 20;
  const tileW = (rw - pad * 2 - tileGap) / 2;

  // Left Tile: DX Rating
  ctx.save();
  roundRectPath(ctx, jx, tileY, tileW, tileH, 14);
  ctx.fillStyle = tileBg;
  ctx.fill();
  ctx.strokeStyle = tileBorder;
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  ctx.fillStyle = subColor;
  ctx.font = `600 22px ${fonts.sans}`;
  ctx.fillText("DX Rating", jx + 26, tileY + 22);

  ctx.fillStyle = titleColor;
  ctx.font = `700 46px ${fonts.num}`;
  ctx.fillText(String(entry.rating), jx + 26, tileY + 60);
  ctx.restore();

  // Right Tile: DX 分数 + dx_stars PNG top-right + white value / muted max
  const tile2X = jx + tileW + tileGap;
  const stars = getDxStars(entry.dxScore, entry.dxScoreMax);
  const dxPrimary = entry.dxScore != null ? entry.dxScore.toLocaleString("en-US") : "—";
  const dxSuffix =
    entry.dxScore != null && entry.dxScoreMax != null
      ? ` / ${entry.dxScoreMax.toLocaleString("en-US")}`
      : "";

  ctx.save();
  roundRectPath(ctx, tile2X, tileY, tileW, tileH, 14);
  ctx.fillStyle = tileBg;
  ctx.fill();
  ctx.strokeStyle = tileBorder;
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  ctx.fillStyle = subColor;
  ctx.font = `600 22px ${fonts.sans}`;
  ctx.fillText("DX 分数", tile2X + 26, tileY + 22);

  // Authentic dx_stars PNG placed cleanly top-right of the DX 分数 tile
  const starImg = stars >= 1 ? assets?.dxStars?.[String(stars)] : null;
  if (stars >= 1) {
    if (isDrawableReady(starImg)) {
      const { w: sw0, h: sh0 } = getImageSize(starImg);
      const drawH = 34;
      const drawW = sh0 > 0 ? Math.round(drawH * (sw0 / sh0)) : 57;
      ctx.drawImage(starImg, tile2X + tileW - 22 - drawW, tileY + 18, drawW, drawH);
    } else {
      const sx = tile2X + tileW - 58;
      const sy = tileY + 34;
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const a = -Math.PI / 2 + (i * Math.PI) / 4;
        const rad = i % 2 === 0 ? 13 : 4.5;
        const px = sx + Math.cos(a) * rad;
        const py = sy + Math.sin(a) * rad;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fillStyle = stars >= 5 ? "#eab308" : stars >= 3 ? "#f97316" : "#22c55e";
      ctx.fill();
      ctx.fillStyle = stars >= 5 ? "#facc15" : stars >= 3 ? "#fb923c" : "#4ade80";
      ctx.font = `800 22px ${fonts.num}`;
      ctx.fillText(String(stars), sx + 18, tileY + 22);
    }
  }

  // Big bold white DX score + muted `/ max` denominator
  const maxDxW = tileW - 52;
  let dxPrimaryFs = 42;
  let dxSuffixFs = 28;
  const measureDxPair = () => {
    ctx.font = `700 ${dxPrimaryFs}px ${fonts.num}`;
    const w1 = ctx.measureText(dxPrimary).width;
    ctx.font = `600 ${dxSuffixFs}px ${fonts.num}`;
    const w2 = dxSuffix ? ctx.measureText(dxSuffix).width : 0;
    return { w1, w2 };
  };
  let pairW = measureDxPair();
  while (dxPrimaryFs > 28 && pairW.w1 + pairW.w2 > maxDxW) {
    dxPrimaryFs -= 2;
    dxSuffixFs = Math.max(20, Math.round(dxPrimaryFs * 0.68));
    pairW = measureDxPair();
  }
  ctx.textBaseline = "alphabetic";
  const dxBaseY = tileY + 104;
  ctx.font = `700 ${dxPrimaryFs}px ${fonts.num}`;
  ctx.fillStyle = titleColor;
  ctx.fillText(dxPrimary, tile2X + 26, dxBaseY);
  if (dxSuffix) {
    ctx.font = `600 ${dxSuffixFs}px ${fonts.num}`;
    ctx.fillStyle = subColor;
    ctx.fillText(dxSuffix, tile2X + 26 + pairW.w1, dxBaseY);
  }
  ctx.restore();

  // 4. Lower Matching Dark Charcoal Comment Card (ALWAYS shown at fixed Y; body left empty when no comment)
  if (showCommentCard) {
    const cy = topY + detailH + gap;
    ctx.save();
    ctx.shadowColor = "rgba(15, 23, 42, 0.30)";
    ctx.shadowBlur = 30;
    ctx.shadowOffsetY = 10;
    roundRectPath(ctx, rx, cy, rw, commentH, cardR);
    ctx.fillStyle = commentSlot.bgColor || commentCardBg;
    ctx.fill();
    ctx.restore();

    ctx.save();
    roundRectPath(ctx, rx, cy, rw, commentH, cardR);
    ctx.strokeStyle = commentSlot.borderColor || cardBorder;
    ctx.lineWidth = 2;
    ctx.stroke();

    // Header: `心得 & 感受` + thin hairline divider
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.fillStyle = titleColor;
    ctx.font = `700 28px ${fonts.sans}`;
    ctx.fillText("心得 & 感受", rx + pad, cy + 28);

    ctx.beginPath();
    ctx.moveTo(rx + pad, cy + 74);
    ctx.lineTo(rx + rw - pad, cy + 74);
    ctx.strokeStyle = "rgba(255, 255, 255, 0.12)";
    ctx.lineWidth = 1.5;
    ctx.stroke();

    if (trimmedComment.length > 0) {
      const defaultFs = commentSlot.fontSize ?? 32;
      const commentFs =
        t.commentFontSize && t.commentFontSize !== DEFAULT_THEME.commentFontSize
          ? Math.max(12, Math.min(96, t.commentFontSize))
          : defaultFs;
      const lineH = Math.round(commentFs * 1.35);
      const bodyTop = cy + 94;
      const padBottom = 26;
      const maxLines = Math.max(1, Math.floor((cy + commentH - padBottom - bodyTop) / lineH));

      ctx.fillStyle = commentSlot.color || bodyColor;
      ctx.font = `500 ${commentFs}px ${fonts.sans}`;
      const lines = wrapTextLines(ctx, trimmedComment, rw - pad * 2, maxLines);
      lines.forEach((line, i) => {
        ctx.fillText(line, rx + pad, bodyTop + i * lineH);
      });
    }
    ctx.restore();
  }

  // 5. Optional bottom-right brand watermark (only rendered when explicitly enabled & logo provided)
  const footerSlot = manifest.slots.footer ?? {};
  if (footerSlot.visible === true && isDrawableReady(assets?.brandLogoImage)) {
    const logoSize = 30;
    const wmY = baseH - 46;
    const wx = baseW - 298;
    ctx.save();
    ctx.save();
    roundRectPath(ctx, wx, wmY - logoSize / 2, logoSize, logoSize, 7);
    ctx.clip();
    ctx.drawImage(assets.brandLogoImage, wx, wmY - logoSize / 2, logoSize, logoSize);
    ctx.restore();
    ctx.fillStyle = "rgba(30, 41, 59, 0.72)";
    ctx.font = `600 24px ${fonts.sans}`;
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText("maimai score hub", wx + logoSize + 10, wmY + 1);
    ctx.restore();
  }
}

const BEZEL_3D1_POCKET_DEPTH = 0.4; // Exact user-selected 40% pocket depth

function lerpRgbCss(
  a: readonly [number, number, number],
  b: readonly [number, number, number],
  t: number,
): string {
  const r = Math.round(a[0] + (b[0] - a[0]) * t);
  const g = Math.round(a[1] + (b[1] - a[1]) * t);
  const bl = Math.round(a[2] + (b[2] - a[2]) * t);
  return `rgb(${r}, ${g}, ${bl})`;
}

function traceCabinetArcTrap(
  ctx: SkinCanvasContext,
  cx: number,
  cy: number,
  rIn: number,
  rOut: number,
  ang: number,
  halfIn: number,
  halfOut: number,
  dx = 0,
  dy = 0,
): void {
  const ox = cx + dx;
  const oy = cy + dy;
  ctx.beginPath();
  ctx.arc(ox, oy, rOut, ang - halfOut, ang + halfOut);
  ctx.arc(ox, oy, rIn, ang + halfIn, ang - halfIn, true);
  ctx.closePath();
}

/**
 * Renders one CAD 1:1 sculpted 3D1 thick milky-acrylic arcade button (`40%` pocket depth)
 * with recessed pocket well, directional contact shadow, extruded 3D side skirt,
 * chamfered top face with satin specular highlight, and optional subsurface warm yellow LED + press depression.
 */
function draw3D1CabinetButton(
  ctx: SkinCanvasContext,
  cx: number,
  cy: number,
  screenR: number,
  ringOuterR: number,
  lane: number,
  power: number,
  press: number,
): void {
  const s = screenR / 106; // ~3.13 at 1080p (screenR = 332)
  const t = BEZEL_3D1_POCKET_DEPTH;
  const ang = ((-67.5 + lane * 45) * Math.PI) / 180;

  const btnInnerR = screenR * 1.058;
  const btnOuterR = ringOuterR - 3.2 * s;
  const halfPocket = (9.8 * Math.PI) / 180; // 19.6° pocket / 25.4° bridge
  const halfBaseIn = (8.55 * Math.PI) / 180;
  const halfBaseOut = (9.05 * Math.PI) / 180;
  const halfTopIn = (7.45 * Math.PI) / 180;
  const halfTopOut = (7.95 * Math.PI) / 180;

  // Global top-left studio lighting (~11 o'clock); pressing collapses elevation toward 0
  const elev = (1 - press * 0.72) * 3.4 * s;
  const lx = 0.38;
  const ly = 0.92;
  const capDx = -lx * elev * 0.45;
  const capDy = -ly * elev * 0.65;
  const shDx = lx * elev * 1.15;
  const shDy = ly * elev * 1.35;

  const midR = (btnInnerR + btnOuterR) * 0.5;
  const bx = cx + Math.cos(ang) * midR;
  const by = cy + Math.sin(ang) * midR;

  ctx.save();

  // 1. Recessed machined silver pocket well (40% pocket depth)
  traceCabinetArcTrap(
    ctx,
    cx,
    cy,
    btnInnerR - (1.7 + 0.7 * t) * s,
    btnOuterR + (1.3 + 0.7 * t) * s,
    ang,
    halfPocket * (0.92 + 0.03 * t),
    halfPocket * (0.96 + 0.02 * t),
  );
  const wellG = ctx.createLinearGradient(bx, by - 26 * s, bx, by + 26 * s);
  wellG.addColorStop(0.0, lerpRgbCss([166, 176, 190], [43, 51, 66], t));
  wellG.addColorStop(0.52, lerpRgbCss([196, 204, 216], [76, 87, 106], t));
  wellG.addColorStop(1.0, lerpRgbCss([236, 240, 246], [202, 210, 222], t));
  ctx.fillStyle = wellG;
  ctx.fill();

  // Warm yellow bounce light illuminating the metal pocket walls when LED is lit
  if (power > 0.02) {
    ctx.save();
    ctx.clip();
    const wallGlow = ctx.createRadialGradient(bx, by, 2 * s, bx, by, (btnOuterR - btnInnerR) * 0.95);
    wallGlow.addColorStop(0.0, `rgba(253, 224, 71, ${(0.85 * power).toFixed(3)})`);
    wallGlow.addColorStop(0.7, `rgba(245, 158, 11, ${(0.42 * power).toFixed(3)})`);
    wallGlow.addColorStop(1.0, "rgba(245, 158, 11, 0)");
    ctx.fillStyle = wallGlow;
    ctx.fillRect(bx - 90 * s, by - 90 * s, 180 * s, 180 * s);
    ctx.restore();
  }

  // 2. Contact shadow inside pocket (scales with 40% depth & press state)
  ctx.save();
  traceCabinetArcTrap(
    ctx,
    cx,
    cy,
    btnInnerR,
    btnOuterR,
    ang,
    halfBaseIn,
    halfBaseOut,
    shDx * (0.8 + 0.25 * t),
    shDy * (0.8 + 0.25 * t),
  );
  ctx.shadowColor = `rgba(15, 23, 42, ${((0.14 + 0.36 * t) * (1 - press * 0.52)).toFixed(3)})`;
  ctx.shadowBlur = (5.8 - press * 3.4) * s;
  ctx.shadowOffsetX = shDx * 0.28;
  ctx.shadowOffsetY = shDy * 0.32;
  ctx.fillStyle = `rgba(30, 41, 59, ${(0.1 + 0.28 * t).toFixed(3)})`;
  ctx.fill();
  ctx.restore();

  // 3. Extruded 3D side skirt / base bevel
  const skirtDx = capDx * 0.25;
  const skirtDy = capDy * 0.25 + 1.2 * s * (1 - press * 0.6);
  traceCabinetArcTrap(ctx, cx, cy, btnInnerR, btnOuterR, ang, halfBaseIn, halfBaseOut, skirtDx, skirtDy);
  const skirtG = ctx.createLinearGradient(bx - 22 * s, by - 28 * s, bx + 22 * s, by + 28 * s);
  skirtG.addColorStop(0.0, "#ffffff");
  skirtG.addColorStop(0.42, lerpRgbCss([230, 235, 242], [202, 210, 224], t));
  skirtG.addColorStop(0.8, lerpRgbCss([204, 212, 224], [148, 160, 180], t));
  skirtG.addColorStop(1.0, lerpRgbCss([180, 190, 206], [112, 124, 145], t));
  ctx.fillStyle = skirtG;
  ctx.fill();

  // Crisp specular outer prism rim on the base skirt
  ctx.strokeStyle = "rgba(255, 255, 255, 0.78)";
  ctx.lineWidth = Math.max(1.5, 0.78 * s);
  ctx.stroke();

  // 4. Raised chamfered top face (tapered inward like a real arcade acrylic keycap)
  const topRIn = btnInnerR + 4.4 * s;
  const topROut = btnOuterR - 4.4 * s;
  traceCabinetArcTrap(ctx, cx, cy, topRIn, topROut, ang, halfTopIn, halfTopOut, capDx, capDy);
  const topG = ctx.createLinearGradient(bx - 16 * s, by - 26 * s, bx + 16 * s, by + 26 * s);
  topG.addColorStop(0.0, "#ffffff");
  topG.addColorStop(0.32, "#f5f7fb");
  topG.addColorStop(0.76, "#e3e8f0");
  topG.addColorStop(1.0, "#d2d9e5");
  ctx.fillStyle = topG;
  ctx.fill();

  // Satin specular arc highlight across the upper face
  ctx.save();
  ctx.clip();
  const specG = ctx.createRadialGradient(
    bx + capDx - 8 * s,
    by + capDy - 12 * s,
    1 * s,
    bx + capDx - 4 * s,
    by + capDy - 6 * s,
    (topROut - topRIn) * 0.95,
  );
  specG.addColorStop(0.0, "rgba(255, 255, 255, 0.90)");
  specG.addColorStop(0.45, "rgba(255, 255, 255, 0.22)");
  specG.addColorStop(1.0, "rgba(15, 23, 42, 0.06)");
  ctx.fillStyle = specG;
  ctx.fillRect(bx - 80 * s, by - 80 * s, 160 * s, 160 * s);
  ctx.restore();

  // Top chamfer catchlight hairline
  traceCabinetArcTrap(ctx, cx, cy, topRIn, topROut, ang, halfTopIn, halfTopOut, capDx, capDy);
  ctx.strokeStyle = "rgba(255, 255, 255, 0.95)";
  ctx.lineWidth = Math.max(1.5, 0.85 * s);
  ctx.stroke();

  // 5. Subsurface warm yellow LED glow (illuminates from inside the thick acrylic keycap)
  if (power > 0.015) {
    // Outer golden bloom spilling gently across the ring edge
    const outX = cx + Math.cos(ang) * (ringOuterR + 2 * s);
    const outY = cy + Math.sin(ang) * (ringOuterR + 2 * s);
    const bloomR = 34 * s;
    const bloom = ctx.createRadialGradient(outX, outY, 2 * s, outX, outY, bloomR);
    bloom.addColorStop(0.0, `rgba(250, 204, 21, ${(0.62 * power).toFixed(3)})`);
    bloom.addColorStop(0.55, `rgba(245, 158, 11, ${(0.22 * power).toFixed(3)})`);
    bloom.addColorStop(1.0, "rgba(245, 158, 11, 0)");
    ctx.fillStyle = bloom;
    ctx.beginPath();
    ctx.arc(outX, outY, bloomR, 0, Math.PI * 2);
    ctx.fill();

    // Translucent side-wall light pipe (glows amber-gold along the 3D thickness)
    traceCabinetArcTrap(
      ctx,
      cx,
      cy,
      btnInnerR,
      btnOuterR,
      ang,
      halfBaseIn,
      halfBaseOut,
      capDx * 0.25,
      capDy * 0.25 + 1.0 * s * (1 - press * 0.6),
    );
    ctx.fillStyle = `rgba(245, 158, 11, ${(0.58 * power).toFixed(3)})`;
    ctx.fill();

    // Bright warm-yellow subsurface core inside the top chamfered cap
    traceCabinetArcTrap(ctx, cx, cy, topRIn, topROut, ang, halfTopIn, halfTopOut, capDx, capDy);
    const coreG = ctx.createRadialGradient(
      bx + capDx,
      by + capDy,
      1 * s,
      bx + capDx,
      by + capDy,
      (btnOuterR - btnInnerR) * 0.72,
    );
    coreG.addColorStop(0.0, `rgba(255, 253, 224, ${(0.96 * power).toFixed(3)})`);
    coreG.addColorStop(0.48, `rgba(253, 224, 71, ${(0.88 * power).toFixed(3)})`);
    coreG.addColorStop(1.0, `rgba(245, 158, 11, ${(0.72 * power).toFixed(3)})`);
    ctx.fillStyle = coreG;
    ctx.fill();

    // Crisp illuminated top bevel rim
    ctx.strokeStyle = `rgba(255, 255, 240, ${(0.95 * power).toFixed(3)})`;
    ctx.lineWidth = Math.max(1.8, 1.05 * s);
    ctx.stroke();
  }

  ctx.restore();
}

/**
 * Draws the exact CAD 1:1 real-world proportion ("CAD 1:1 真机实测比例", R_outer/R_screen = 1.365)
 * 3D1 Sandblasted Satin Anodized Silver ring (outer rim highlight ON) + 8 sculpted 3D thick
 * milky-acrylic arcade buttons (40% pocket depth, 19.6° pockets / 25.4° bridges, zero screw holes).
 */
function drawMaigenA1Bezel(ctx: SkinCanvasContext, manifest: SkinManifest): void {
  const stage = manifest.chartStage;
  const cx = stage.x + stage.size / 2;
  const cy = stage.y + stage.size / 2;
  const screenR = stage.size / 2; // 332px on 1920x1080 (664px playfield)
  const ringOuterR = Math.round(screenR * 1.365); // 453px (exact 1:1.365 CAD ratio)
  const ringInnerR = screenR * 1.032; // dark recessed optical glass gasket
  const s = screenR / 106;

  ctx.save();

  // 1. Grounding soft ambient shadow behind the ring chassis
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, ringOuterR, 0, Math.PI * 2);
  ctx.shadowColor = "rgba(15, 23, 42, 0.32)";
  ctx.shadowBlur = 28 * s * 0.55;
  ctx.shadowOffsetY = 8 * s * 0.55;
  ctx.fillStyle = "#dfe4ec";
  ctx.fill();
  ctx.restore();

  // 2. Annular clipped 3D1 Uniform Sandblasted Satin Anodized Silver Ring Body (NO pie-slice patches)
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, ringOuterR, 0, Math.PI * 2);
  ctx.arc(cx, cy, screenR, 0, Math.PI * 2, true);
  ctx.clip("evenodd");

  const satin = ctx.createLinearGradient(cx, cy - ringOuterR, cx, cy + ringOuterR);
  satin.addColorStop(0.0, "#eaeef4");
  satin.addColorStop(0.5, "#dfe4ec");
  satin.addColorStop(1.0, "#d2d8e3");
  ctx.fillStyle = satin;
  ctx.fillRect(cx - ringOuterR, cy - ringOuterR, ringOuterR * 2, ringOuterR * 2);

  // Subtle radial dome shading so the ring itself feels gently curved/thick without harsh stripes
  const dome = ctx.createRadialGradient(cx, cy, screenR, cx, cy, ringOuterR);
  dome.addColorStop(0.0, "rgba(15, 23, 42, 0.10)");
  dome.addColorStop(0.22, "rgba(255, 255, 255, 0.10)");
  dome.addColorStop(0.84, "rgba(255, 255, 255, 0.03)");
  dome.addColorStop(1.0, "rgba(15, 23, 42, 0.12)");
  ctx.fillStyle = dome;
  ctx.fillRect(cx - ringOuterR, cy - ringOuterR, ringOuterR * 2, ringOuterR * 2);
  ctx.restore();

  // 3. Chamfered outer hairline + Outer Rim Highlight ON (per user recipe)
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, ringOuterR, 0, Math.PI * 2);
  ctx.strokeStyle = "rgba(15, 23, 42, 0.16)";
  ctx.lineWidth = Math.max(1.5, 0.78 * s);
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(cx, cy, ringOuterR - 1.5 * s * 0.72, 0, Math.PI * 2);
  ctx.strokeStyle = "rgba(255, 255, 255, 0.78)";
  ctx.lineWidth = Math.max(1.5, 0.75 * s);
  ctx.stroke();

  // Dark optical screen gasket (1.00R .. 1.032R)
  ctx.beginPath();
  ctx.arc(cx, cy, ringInnerR, 0, Math.PI * 2);
  ctx.arc(cx, cy, screenR, 0, Math.PI * 2, true);
  ctx.fillStyle = "#10141c";
  ctx.fill("evenodd");
  ctx.restore();

  // 4. Eight Sculpted 3D1 Thick Milky-Acrylic Arcade Buttons (40% pocket depth)
  for (let i = 0; i < 8; i++) {
    draw3D1CabinetButton(ctx, cx, cy, screenR, ringOuterR, i, 0, 0);
  }

  // 5. Circular deep obsidian playfield interior
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, screenR, 0, Math.PI * 2);
  ctx.fillStyle = "#080a0f";
  ctx.fill();
  ctx.clip();
  const stageBg = ctx.createRadialGradient(cx, cy, screenR * 0.35, cx, cy, screenR);
  stageBg.addColorStop(0.0, "rgba(20, 26, 38, 0.25)");
  stageBg.addColorStop(1.0, "rgba(0, 0, 0, 0.72)");
  ctx.fillStyle = stageBg;
  ctx.fillRect(cx - screenR, cy - screenR, screenR * 2, screenR * 2);
  ctx.restore();

  ctx.restore();
}

/**
 * Renders the maigen-prism / maigen-circle frame with A1 metallic 8-button arcade ring,
 * AchievementBase sprite card, stroked B15/B35 header, and clean frosted-glass comment card.
 */
function renderMaigenBackdropContent(
  ctx: SkinCanvasContext,
  params: RenderClipBackdropParams,
  metrics: SkinStageMetrics,
  fonts: { sans: string; num: string },
  t: B50ThemeConfig,
): void {
  const { entry, coverImg, manifest, assets } = params;
  const baseW = metrics.baseWidth;
  const baseH = metrics.baseHeight;
  const diffIdx = Math.max(0, Math.min(4, entry.chartIndex ?? 3));
  const diff = resolveDiffMeta(diffIdx, manifest);
  const rankInfo = getRankInfo(entry.achievement);
  const mc = manifest.maigenCard ?? { x: 940, y: 170, scale: 0.55 };

  // 1. Left: A1 实机白银 8 键环 around chartStage; Right: preserve 100% of original `content_base_maimai.png`
  //    (alpha-verified empty valley x=810..830 separates old left washing machine from right 心得&感受 + mascots)
  drawMaigenA1Bezel(ctx, manifest);
  if (isDrawableReady(assets?.contentFrameImage)) {
    const splitX = 820;
    ctx.save();
    ctx.beginPath();
    ctx.rect(splitX, 0, baseW - splitX, baseH);
    ctx.clip();
    ctx.drawImage(assets.contentFrameImage, 0, 0, baseW, baseH);
    ctx.restore();
  }

  // 2. Top-right section header ("B15 #1" / "B35 #35")
  const headerX = mc.headerX ?? 940;
  const headerY = mc.headerY ?? 100;
  const headerFs = mc.headerFontSize ?? 50;
  const headerStroke = mc.headerStrokeColor ?? "#000000";
  const headerStrokeW = mc.headerStrokeWidth ?? 6;
  const sectionTag = entry.section === "b15" ? "B15" : "B35";

  ctx.save();
  ctx.textBaseline = "top";
  ctx.textAlign = "left";
  ctx.font = `900 ${headerFs}px ${fonts.num}`;
  ctx.fillStyle = "#ffffff";
  drawStyledText(ctx, `${sectionTag} #${entry.rank}`, headerX, headerY, headerStroke, headerStrokeW);
  ctx.restore();

  // 3. Authentic 1609x504 AchievementBase Score Card scaled by `mc.scale` (0.55 -> 885x277)
  const cardBgImg =
    (assets?.cardBgByDifficulty?.[String(diffIdx)] &&
    isDrawableReady(assets.cardBgByDifficulty[String(diffIdx)])
      ? assets.cardBgByDifficulty[String(diffIdx)]
      : null) ??
    (isDrawableReady(assets?.cardBgImage) ? assets.cardBgImage : null);

  ctx.save();
  ctx.translate(mc.x, mc.y);
  ctx.scale(mc.scale, mc.scale);

  if (cardBgImg) {
    ctx.drawImage(cardBgImg, 0, 0, 1609, 504);
  } else {
    roundRectPath(ctx, 0, 0, 1609, 504, 28);
    ctx.fillStyle = diff.bg;
    ctx.fill();
    roundRectPath(ctx, 510, 126, 1050, 74, 18);
    ctx.fillStyle = "#0b3569";
    ctx.fill();
    roundRectPath(ctx, 670, 224, 770, 150, 26);
    ctx.fillStyle = "#0b3569";
    ctx.fill();
  }

  // Jacket at (44, 53, 399x399) + authentic Score Hub DX/STD chart-type badge at cover top-left
  ctx.save();
  roundRectPath(ctx, 44, 53, 399, 399, 8);
  ctx.fillStyle = "#1e293b";
  ctx.fill();
  if (isDrawableReady(coverImg)) {
    ctx.clip();
    ctx.drawImage(coverImg, 44, 53, 399, 399);
  }
  ctx.restore();

  const chartTypeCode = entry.type === "standard" ? "STD" : "DX";
  const typeImg = lookupBadgeImage(assets, chartTypeCode);
  // Hang cleanly onto the top-left corner of the purple outer jacket frame border (unclipped)
  const coverTagX = -6;
  const coverTagY = -10;
  if (typeImg) {
    const { w: tw, h: th } = getImageSize(typeImg);
    const drawW = 162; // ~89px on 1920x1080 at scale=0.55
    const drawH = tw > 0 ? Math.round(drawW * (th / tw)) : 60;
    ctx.save();
    ctx.shadowColor = "rgba(15, 23, 42, 0.45)";
    ctx.shadowBlur = 12;
    ctx.shadowOffsetY = 3;
    ctx.drawImage(typeImg, coverTagX, coverTagY, drawW, drawH);
    ctx.restore();
  } else {
    ctx.save();
    roundRectPath(ctx, coverTagX, coverTagY, 132, 48, 24);
    ctx.shadowColor = "rgba(15, 23, 42, 0.45)";
    ctx.shadowBlur = 10;
    ctx.shadowOffsetY = 2;
    ctx.fillStyle = entry.type === "standard" ? "#38bdf8" : "#fb923c";
    ctx.fill();
    ctx.font = `900 26px ${fonts.num}`;
    ctx.fillStyle = "#ffffff";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(chartTypeCode, coverTagX + 66, coverTagY + 25);
    ctx.restore();
  }

  // Difficulty constant (`DsLoader`) at (1405, -55) scaled 1.5x
  const dsStr = Number.isFinite(entry.detailLevel) ? entry.detailLevel.toFixed(1) : "0.0";
  const [dsInt, dsDec = "0"] = dsStr.split(".");
  const lvDigits = assets?.levelDigits;
  const hasLevelSprites =
    lvDigits &&
    isDrawableReady(lvDigits[`${diffIdx}/${dsDec}`]) &&
    (dsInt.length === 1
      ? isDrawableReady(lvDigits[`${diffIdx}/${dsInt}`])
      : isDrawableReady(lvDigits[`${diffIdx}/${dsInt[0]}`]) &&
        isDrawableReady(lvDigits[`${diffIdx}/${dsInt[1]}`]));

  ctx.save();
  ctx.translate(1405, -55);
  ctx.scale(1.5, 1.5);
  if (hasLevelSprites && lvDigits) {
    if (dsInt.length === 1) {
      const img = lvDigits[`${diffIdx}/${dsInt}`];
      const { w, h } = getImageSize(img);
      ctx.drawImage(img, 48, 60, w, h);
    } else {
      const img1 = lvDigits[`${diffIdx}/${dsInt[0]}`];
      const img2 = lvDigits[`${diffIdx}/${dsInt[1]}`];
      const s1 = getImageSize(img1);
      const s2 = getImageSize(img2);
      ctx.drawImage(img1, 18, 60, s1.w, s1.h);
      ctx.drawImage(img2, 48, 60, s2.w, s2.h);
    }
    const decImg = lvDigits[`${diffIdx}/${dsDec}`];
    ctx.drawImage(decImg, 100, 79, 32, 40);
    if (Number(dsDec) >= 6 && isDrawableReady(lvDigits[`${diffIdx}/plus`])) {
      const plusImg = lvDigits[`${diffIdx}/plus`];
      const sp = getImageSize(plusImg);
      ctx.drawImage(plusImg, 75, 50, sp.w, sp.h);
    }
  } else {
    ctx.font = `900 44px ${fonts.num}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#ffffff";
    drawStyledText(ctx, dsStr, 78, 92, "#000000", 5);
  }
  ctx.restore();

  // Song title centered at (1042, 165)
  ctx.save();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#ffffff";
  let titleFs = 38;
  const maxTitleW = 980;
  ctx.font = `800 ${titleFs}px ${fonts.sans}`;
  while (titleFs > 22 && ctx.measureText(entry.title).width > maxTitleW) {
    titleFs -= 2;
    ctx.font = `800 ${titleFs}px ${fonts.sans}`;
  }
  drawTruncatedText(ctx, entry.title, 1042, 165, maxTitleW);
  ctx.restore();

  // Achievement score (`AchievementLoader`) at (770, 245)
  const achStr = (entry.achievement / 10000).toFixed(4);
  const [achInt, achDec = "0000"] = achStr.split(".");
  const achDigits = assets?.achievementDigits;
  const hasAchSprites =
    achDigits &&
    Array.from(achInt + achDec).every((ch) => isDrawableReady(achDigits[ch]));

  ctx.save();
  ctx.translate(770, 245);
  if (hasAchSprites && achDigits) {
    Array.from(achInt).forEach((ch, idx) => {
      const img = achDigits[ch];
      const { w, h } = getImageSize(img);
      ctx.drawImage(img, idx * 78 + (3 - achInt.length) * 78, 0, w, h);
    });
    const decScale = 0.75;
    const decW = Math.floor(86 * decScale);
    const decH = Math.floor(118 * decScale);
    const decStep = Math.floor(86 * decScale - 5);
    const decY = Math.floor(118 * (1 - decScale) - 3);
    Array.from(achDec).forEach((ch, idx) => {
      const img = achDigits[ch];
      ctx.drawImage(img, 270 + idx * decStep, decY, decW, decH);
    });
  } else {
    ctx.font = `900 84px ${fonts.num}`;
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.fillStyle = "#fde047";
    drawStyledText(ctx, `${achInt}.${achDec}%`, 20, 14, "#7c2d12", 8);
  }
  ctx.restore();

  // Single Rating Box (517..774, y=430..489, fill=#343434): replace tiny baked arrow with larger crisp arrow + bold 46px rating
  ctx.save();
  // Cleanly mask the small baked-in 24x25 arrow inside Box 1 on card templates
  ctx.fillStyle = "#343434";
  ctx.fillRect(574, 436, 44, 46);

  // Larger authentic red-outlined cream-yellow up-arrow centered at (584, 459.5) (~34x36px local)
  ctx.beginPath();
  ctx.moveTo(584, 441); // top apex
  ctx.lineTo(601, 459); // right wing
  ctx.lineTo(592, 459); // inner right
  ctx.lineTo(592, 477); // bottom right
  ctx.lineTo(576, 477); // bottom left
  ctx.lineTo(576, 459); // inner left
  ctx.lineTo(567, 459); // left wing
  ctx.closePath();
  ctx.lineJoin = "round";
  ctx.lineWidth = 4.5;
  ctx.strokeStyle = "#dc2626";
  ctx.stroke();
  ctx.fillStyle = "#fef3c7";
  ctx.fill();

  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = `800 46px ${fonts.num}`;
  ctx.fillStyle = "#ffffff";
  ctx.fillText(String(entry.rating), 678, 461);
  ctx.restore();

  // DX Star Box (788..941, y=430..489): larger 54x54 star icon + bold 46px star count
  const stars = getDxStars(entry.dxScore, entry.dxScoreMax);
  const starTier = getDxStarAssetTier(stars);
  const starImg = assets?.dxStars?.[starTier];
  if (isDrawableReady(starImg)) {
    ctx.drawImage(starImg, 812, 432.5, 54, 54);
  } else {
    ctx.save();
    ctx.font = `800 42px ${fonts.sans}`;
    ctx.fillStyle = stars >= 5 ? "#fbbf24" : stars >= 3 ? "#fb923c" : stars >= 1 ? "#4ade80" : "#64748b";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("★", 839, 460);
    ctx.restore();
  }
  ctx.save();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = `800 46px ${fonts.num}`;
  ctx.fillStyle = "#ffffff";
  ctx.fillText(String(stars), 898, 461);
  ctx.restore();

  // FC / AP Combo Status at (960, 425, 70x70)
  const fcBadge = formatFcBadge(entry.fc);
  if (fcBadge) {
    const fcImg = lookupBadgeImage(assets, fcBadge.text);
    if (fcImg) {
      ctx.drawImage(fcImg, 960, 425, 70, 70);
    } else {
      ctx.save();
      ctx.beginPath();
      ctx.arc(995, 460, 32, 0, Math.PI * 2);
      ctx.fillStyle = fcBadge.bg;
      ctx.fill();
      ctx.font = `900 22px ${fonts.num}`;
      ctx.fillStyle = "#ffffff";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(fcBadge.text, 995, 461);
      ctx.restore();
    }
  }

  // FS / FDX Sync Status at (1040, 425, 70x70)
  const fsBadge = formatFsBadge(entry.fs);
  if (fsBadge) {
    const fsImg = lookupBadgeImage(assets, fsBadge.text);
    if (fsImg) {
      ctx.drawImage(fsImg, 1040, 425, 70, 70);
    } else {
      ctx.save();
      ctx.beginPath();
      ctx.arc(1075, 460, 32, 0, Math.PI * 2);
      ctx.fillStyle = fsBadge.bg;
      ctx.fill();
      ctx.font = `900 18px ${fonts.num}`;
      ctx.fillStyle = "#ffffff";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(fsBadge.text, 1075, 461);
      ctx.restore();
    }
  }

  // Rank PNG badge + cohesive dark DX Score capsule aligned with left info bar (center y=462)
  const subBarCenterY = 462;
  const rankX = 1142;
  let rankRightX = rankX;
  const rankImg = lookupBadgeImage(assets, rankInfo.label);
  if (rankImg) {
    const { w: rw, h: rh } = getImageSize(rankImg);
    const drawH = 100; // ~55px on 1920x1080 at scale=0.55
    const drawW = rh > 0 ? Math.round(drawH * (rw / rh)) : 213;
    const drawY = Math.round(subBarCenterY - drawH / 2);
    ctx.save();
    ctx.shadowColor = "rgba(15, 23, 42, 0.42)";
    ctx.shadowBlur = 12;
    ctx.shadowOffsetY = 3;
    ctx.drawImage(rankImg, rankX, drawY, drawW, drawH);
    ctx.restore();
    rankRightX = rankX + drawW;
  } else {
    ctx.save();
    ctx.textBaseline = "middle";
    ctx.textAlign = "left";
    ctx.font = `900 46px ${fonts.num}`;
    ctx.fillStyle = rankInfo.color;
    drawStyledText(ctx, rankInfo.label, rankX + 6, subBarCenterY, "#000000", 6);
    rankRightX = rankX + 6 + Math.ceil(ctx.measureText(rankInfo.label).width);
    ctx.restore();
  }

  if (t.showDxScore !== false && entry.dxScore != null) {
    const dxCurStr = String(entry.dxScore);
    const dxMaxStr = entry.dxScoreMax != null ? String(entry.dxScoreMax) : null;
    const pillX = rankRightX + 12;
    const pillH = 78; // ~43px on 1920x1080, matching left purple info bar height (84px local)
    const pillY = Math.round(subBarCenterY - pillH / 2);
    const pillR = 18;
    const padX = 22;
    const maxPillW = 280; // Aligns right edge cleanly with card & comment board (~1830-1845px on 1920)
    const maxNumW = maxPillW - padX * 2;

    ctx.save();
    // Pick largest crisp tabular font size (44px..32px local => ~24.2px..17.6px on 1920x1080)
    let numFs = 44;
    const measureDxText = (fs: number) => {
      ctx.font = `800 ${fs}px ${fonts.num}`;
      const curW = ctx.measureText(dxCurStr).width;
      if (!dxMaxStr) return { total: curW, curW, slashW: 0, maxW: 0 };
      const slashW = ctx.measureText(" / ").width * 0.78;
      ctx.font = `700 ${Math.round(fs * 0.9)}px ${fonts.num}`;
      const maxW = ctx.measureText(dxMaxStr).width;
      return { total: curW + slashW + maxW, curW, slashW, maxW };
    };
    let measured = measureDxText(numFs);
    while (numFs > 32 && measured.total > maxNumW) {
      numFs -= 2;
      measured = measureDxText(numFs);
    }

    const pillW = Math.min(maxPillW, Math.ceil(measured.total + padX * 2));

    // Outer dark charcoal capsule with subtle drop shadow & crisp rim
    ctx.save();
    roundRectPath(ctx, pillX, pillY, pillW, pillH, pillR);
    ctx.shadowColor = "rgba(15, 23, 42, 0.38)";
    ctx.shadowBlur = 12;
    ctx.shadowOffsetY = 3;
    ctx.fillStyle = "rgba(36, 39, 46, 0.92)";
    ctx.fill();
    ctx.restore();

    roundRectPath(ctx, pillX, pillY, pillW, pillH, pillR);
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = "rgba(255, 255, 255, 0.32)";
    ctx.stroke();

    // Inner subtle rim
    roundRectPath(ctx, pillX + 2, pillY + 2, pillW - 4, pillH - 4, pillR - 2);
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = "rgba(0, 0, 0, 0.45)";
    ctx.stroke();

    // Clean centered tabular DX score numbers (no DX tag inside pill)
    let tx = pillX + (pillW - measured.total) / 2;
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.font = `800 ${numFs}px ${fonts.num}`;
    ctx.fillStyle = "#ffffff";
    ctx.fillText(dxCurStr, tx, subBarCenterY + 1);
    if (dxMaxStr) {
      tx += measured.curW;
      ctx.font = `700 ${Math.round(numFs * 0.85)}px ${fonts.num}`;
      ctx.fillStyle = "rgba(255, 255, 255, 0.52)";
      ctx.textAlign = "center";
      ctx.fillText("/", tx + measured.slashW / 2, subBarCenterY + 1);
      tx += measured.slashW;
      ctx.textAlign = "left";
      ctx.font = `700 ${Math.round(numFs * 0.9)}px ${fonts.num}`;
      ctx.fillStyle = "#e2e8f0";
      ctx.fillText(dxMaxStr, tx, subBarCenterY + 1);
    }
    ctx.restore();
  }

  ctx.restore();

  // 4. Player Comment inside original "心得&感受" board (strictly user comment only — zero metadata clutter)
  const commentSlot = manifest.slots.commentBox ?? {};
  const trimmedComment = entry.comment?.trim() ?? "";
  if (commentSlot.visible !== false && trimmedComment) {
    const cX = commentSlot.x ?? 1037;
    const cY = commentSlot.y ?? 608;
    const cW = commentSlot.width ?? 710;
    const cH = commentSlot.height ?? 355;
    const defaultFs = commentSlot.fontSize ?? 28;
    const commentFs =
      t.commentFontSize && t.commentFontSize !== DEFAULT_THEME.commentFontSize
        ? Math.max(12, Math.min(96, t.commentFontSize))
        : defaultFs;
    const strokeCol = commentSlot.strokeColor ?? "#000000";
    const strokeW = commentSlot.strokeWidth ?? 4;
    const lineH = Math.round(commentFs * 1.35);

    ctx.save();
    ctx.textBaseline = "top";
    ctx.textAlign = "left";
    ctx.fillStyle = commentSlot.color || "#ffffff";
    ctx.font = `700 ${commentFs}px ${fonts.sans}`;
    const maxLines = Math.max(1, Math.floor(cH / lineH));
    const lines = wrapTextLines(ctx, trimmedComment, cW, maxLines);
    lines.forEach((line, i) => {
      drawStyledText(ctx, line, cX, cY + i * lineH, strokeCol, strokeW);
    });
    ctx.restore();
  }
}

export interface RenderClipBackdropParams {
  entry: B50Entry;
  user: B50User;
  orderIndex: number;
  totalCount: number;
  coverImg: SkinDrawableImage | null;
  width: number;
  height: number;
  manifest: SkinManifest;
  assets?: SkinLoadedAssets;
  theme?: B50ThemeConfig;
}

/**
 * Renders the static 1920x1080-scaled backdrop + score panel + comment box + footer.
 * Safe to call identically from browser CanvasRenderingContext2D and Node @napi-rs/canvas SKRSContext2D.
 */
export function renderClipBackdrop(ctx: SkinCanvasContext, params: RenderClipBackdropParams): SkinStageMetrics {
  const { entry, user, orderIndex, totalCount, coverImg, width, height, manifest, assets } = params;
  const t = { ...DEFAULT_THEME, ...(params.theme ?? {}) };
  const metrics = getSkinStageMetrics(manifest, width, height, entry.section, t);
  const baseW = metrics.baseWidth;
  const baseH = metrics.baseHeight;
  const fonts = resolveFonts(manifest, assets);
  const slots = manifest.slots;
  const colors = manifest.colors;

  ctx.save();
  ctx.scale(metrics.scaleX, metrics.scaleY);

  // 1. Background layer (gradient / image / jacket-blur)
  const bgStops = manifest.background.gradientStops ?? ["#0b1020", "#111827", "#090d16"];
  const bgGrad = ctx.createLinearGradient(0, 0, 0, baseH);
  bgGrad.addColorStop(0, bgStops[0]);
  bgGrad.addColorStop(0.5, bgStops[1]);
  bgGrad.addColorStop(1, bgStops[2]);
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, baseW, baseH);

  const bgMode = manifest.background.mode ?? "jacket-blur";
  const blurPx = manifest.background.blurPx ?? 30;
  const brightness = manifest.background.brightness ?? 0.42;
  const saturate = manifest.background.saturate ?? 1.25;

  if (bgMode === "image" && isDrawableReady(assets?.bgImage)) {
    ctx.save();
    if (blurPx > 0 || brightness !== 1 || saturate !== 1) {
      const parts: string[] = [];
      if (blurPx > 0) parts.push(`blur(${Math.round(blurPx)}px)`);
      if (brightness !== 1) parts.push(`brightness(${brightness})`);
      if (saturate !== 1) parts.push(`saturate(${saturate})`);
      ctx.filter = parts.join(" ");
    }
    drawCoverImage(ctx, assets.bgImage, baseW, baseH, blurPx > 0 ? 1.06 : 1.0);
    ctx.restore();
  } else if (bgMode === "jacket-blur") {
    const sourceImg = isDrawableReady(coverImg)
      ? coverImg
      : isDrawableReady(assets?.bgImage)
        ? assets.bgImage
        : null;
    if (sourceImg) {
      ctx.save();
      ctx.filter = `blur(${Math.max(0, Math.round(blurPx))}px) brightness(${brightness}) saturate(${saturate})`;
      drawCoverImage(ctx, sourceImg, baseW, baseH, 1.12);
      ctx.restore();
    }
  }

  // Vignette gradient (disabled for bright pastel skins like maigen-prism & scorehub-card)
  if (manifest.background.vignetteEnabled !== false) {
    const vigStops = manifest.background.vignetteStops ?? [
      "rgba(7, 10, 19, 0.85)",
      "rgba(7, 10, 19, 0.72)",
      "rgba(7, 10, 19, 0.56)",
    ];
    const vignette = ctx.createLinearGradient(0, 0, baseW, 0);
    vignette.addColorStop(0, vigStops[0]);
    vignette.addColorStop(0.48, vigStops[1]);
    vignette.addColorStop(1, vigStops[2]);
    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, baseW, baseH);
  }

  // 2. Circular dark stage backdrop behind the maimai chart area
  const stage = manifest.chartStage;
  const stageCx = stage.x + stage.size / 2;
  const stageCy = stage.y + stage.size / 2;
  const stageR = stage.size * 0.495;
  ctx.save();
  ctx.beginPath();
  if (stage.clipCircle !== false) {
    ctx.arc(stageCx, stageCy, stageR, 0, Math.PI * 2);
  } else {
    ctx.rect(stage.x, stage.y, stage.size, stage.size);
  }
  ctx.fillStyle = stage.backdropColor || "rgba(6, 9, 16, 0.82)";
  ctx.fill();
  ctx.restore();

  // Branch by layoutPreset
  if (manifest.layoutPreset === "maigen") {
    renderMaigenBackdropContent(ctx, params, metrics, fonts, t);
    ctx.restore();
    return metrics;
  }

  if (manifest.layoutPreset === "scorehub") {
    renderScoreHubBackdropContent(ctx, params, metrics, fonts, t);
    ctx.restore();
    return metrics;
  }

  // Classic declarative layout (for custom third-party `.zip` skins)
  if (isDrawableReady(assets?.contentFrameImage)) {
    ctx.save();
    ctx.drawImage(assets.contentFrameImage, 0, 0, baseW, baseH);
    ctx.restore();
  }

  const cardBg = slots.scoreCard?.bgColor || colors.cardBg || "rgba(15, 23, 42, 0.78)";
  const cardBorder = slots.scoreCard?.borderColor || colors.cardBorder || "rgba(255, 255, 255, 0.14)";
  const commentBg = slots.commentBox?.bgColor || colors.commentBg || "rgba(15, 23, 42, 0.66)";
  const commentBorder = slots.commentBox?.borderColor || cardBorder;

  const diff = resolveDiffMeta(entry.chartIndex, manifest);
  const rankInfo = getRankInfo(entry.achievement);
  const sectionLabel = entry.section === "b15" ? "NEW B15" : "OLD B35";
  const hasComment = Boolean(entry.comment && entry.comment.trim());

  const topSlot = { ...DEFAULT_SLOTS.topBadges, ...(slots.topBadges ?? {}) };
  if (topSlot.visible !== false) {
    ctx.save();
    const drawPill = (
      x: number,
      y: number,
      text: string,
      bg: string,
      fg: string,
      fontSize: number,
      padH = 16,
    ): number => {
      ctx.font = `700 ${fontSize}px ${fonts.num}`;
      const tw = ctx.measureText(text).width;
      const pw = tw + padH * 2;
      const ph = fontSize + 18;
      roundRectPath(ctx, x, y, pw, ph, 10);
      ctx.fillStyle = bg;
      ctx.fill();
      ctx.fillStyle = fg;
      ctx.textBaseline = "middle";
      ctx.fillText(text, x + padH, y + ph / 2 + 1);
      return x + pw + 12;
    };

    let pillX = topSlot.x ?? 64;
    const pillY = topSlot.y ?? 50;
    pillX = drawPill(pillX, pillY, `${sectionLabel}  #${entry.rank}`, metrics.accentColor, "#090d16", 24, 18);

    const chartTypeCode = entry.type === "dx" ? "DX" : "STD";
    const chartTypeBadgeImg = lookupBadgeImage(assets, chartTypeCode);
    if (chartTypeBadgeImg) {
      const drawnW = drawImageContained(ctx, chartTypeBadgeImg, pillX, pillY, 96, 40, "left");
      pillX += Math.max(drawnW, 44) + 12;
    } else {
      pillX = drawPill(
        pillX,
        pillY,
        chartTypeCode,
        entry.type === "dx" ? "#fb923c" : "#3b82f6",
        "#ffffff",
        22,
        14,
      );
    }

    drawPill(pillX, pillY, `${diff.label} ${entry.detailLevel.toFixed(1)}`, diff.bg, diff.text, 22, 16);
    ctx.restore();
  }

  const jacketSlot = { ...DEFAULT_SLOTS.jacket, ...(slots.jacket ?? {}) };
  const jacketX = jacketSlot.x ?? 64;
  const jacketY = jacketSlot.y ?? 118;
  const jacketSize = jacketSlot.size ?? 244;
  const jacketRadius = jacketSlot.radius ?? 22;

  if (jacketSlot.visible !== false) {
    ctx.save();
    roundRectPath(ctx, jacketX, jacketY, jacketSize, jacketSize, jacketRadius);
    ctx.shadowColor = "rgba(0, 0, 0, 0.55)";
    ctx.shadowBlur = 28;
    ctx.shadowOffsetY = 10;
    ctx.fillStyle = "#1e293b";
    ctx.fill();
    ctx.restore();

    if (isDrawableReady(coverImg)) {
      ctx.save();
      roundRectPath(ctx, jacketX, jacketY, jacketSize, jacketSize, jacketRadius);
      ctx.clip();
      ctx.drawImage(coverImg, jacketX, jacketY, jacketSize, jacketSize);
      ctx.restore();
    }

    if (isDrawableReady(assets?.jacketFrameImage)) {
      const framePad = 10;
      ctx.save();
      ctx.drawImage(
        assets.jacketFrameImage,
        jacketX - framePad,
        jacketY - framePad,
        jacketSize + framePad * 2,
        jacketSize + framePad * 2,
      );
      ctx.restore();
    } else {
      ctx.save();
      roundRectPath(ctx, jacketX, jacketY, jacketSize, jacketSize, jacketRadius);
      ctx.lineWidth = 3;
      ctx.strokeStyle = diff.accent;
      ctx.stroke();
      ctx.restore();
    }
  }

  const metaSlot = { ...DEFAULT_SLOTS.meta, ...(slots.meta ?? {}) };
  if (metaSlot.visible !== false) {
    const metaX = metaSlot.x ?? jacketX + jacketSize + 28;
    const metaY = metaSlot.y ?? jacketY + 4;
    const metaW = metaSlot.width ?? 508;
    ctx.save();
    ctx.textBaseline = "top";
    const rowStep = 60;
    const drawMetaRow = (label: string, val: string, rowIdx: number) => {
      const ry = metaY + rowIdx * rowStep;
      ctx.font = `600 16px ${fonts.sans}`;
      ctx.fillStyle = colors.mutedText;
      ctx.fillText(label, metaX, ry);
      ctx.font = `600 21px ${fonts.sans}`;
      ctx.fillStyle = colors.title;
      drawTruncatedText(ctx, val || "—", metaX, ry + 21, metaW);
    };
    let rowIdx = 0;
    drawMetaRow("VERSION", entry.version, rowIdx++);
    drawMetaRow("BPM", `${entry.bpm}`, rowIdx++);
    if (t.showCharter !== false) {
      drawMetaRow("NOTES DESIGNER", entry.charter, rowIdx++);
    }
    drawMetaRow("CHART ID", `#${entry.musicId}`, rowIdx++);
    ctx.restore();
  }

  const titleSlot = { ...DEFAULT_SLOTS.title, ...(slots.title ?? {}) };
  if (titleSlot.visible !== false) {
    ctx.save();
    ctx.textBaseline = "top";
    ctx.font = `700 ${titleSlot.fontSize ?? 40}px ${fonts.sans}`;
    ctx.fillStyle = titleSlot.color || colors.title;
    drawTruncatedText(
      ctx,
      entry.title,
      titleSlot.x ?? 64,
      titleSlot.y ?? 392,
      titleSlot.maxWidth ?? 780,
      titleSlot.strokeColor,
      titleSlot.strokeWidth,
    );
    ctx.restore();
  }

  const artistSlot = { ...DEFAULT_SLOTS.artist, ...(slots.artist ?? {}) };
  if (artistSlot.visible !== false) {
    ctx.save();
    ctx.textBaseline = "top";
    ctx.font = `500 ${artistSlot.fontSize ?? 22}px ${fonts.sans}`;
    ctx.fillStyle = artistSlot.color || colors.subText;
    drawTruncatedText(
      ctx,
      entry.artist,
      artistSlot.x ?? 64,
      artistSlot.y ?? 444,
      artistSlot.maxWidth ?? 780,
      artistSlot.strokeColor,
      artistSlot.strokeWidth,
    );
    ctx.restore();
  }

  const cardSlot = { ...DEFAULT_SLOTS.scoreCard, ...(slots.scoreCard ?? {}) };
  const cardX = cardSlot.x ?? 64;
  const cardY = cardSlot.y ?? 496;
  const cardW = cardSlot.width ?? 780;
  const cardH = cardSlot.height ?? 236;
  const cardRadius = cardSlot.radius ?? 24;

  if (cardSlot.visible !== false) {
    const resolvedCardImg =
      (assets?.cardBgByDifficulty?.[String(entry.chartIndex)] &&
      isDrawableReady(assets.cardBgByDifficulty[String(entry.chartIndex)])
        ? assets.cardBgByDifficulty[String(entry.chartIndex)]
        : null) ??
      (isDrawableReady(assets?.cardBgImage) ? assets.cardBgImage : null);

    ctx.save();
    roundRectPath(ctx, cardX, cardY, cardW, cardH, cardRadius);
    if (resolvedCardImg) {
      ctx.save();
      ctx.clip();
      ctx.drawImage(resolvedCardImg, cardX, cardY, cardW, cardH);
      ctx.restore();
    } else {
      ctx.fillStyle = cardBg;
      ctx.fill();
    }
    ctx.lineWidth = 2;
    ctx.strokeStyle = cardBorder;
    ctx.stroke();

    roundRectPath(ctx, cardX, cardY, 8, cardH, 4);
    ctx.fillStyle = diff.bg;
    ctx.fill();

    const achSlot = { ...DEFAULT_SLOTS.achievement, ...(slots.achievement ?? {}) };
    if (achSlot.visible !== false) {
      ctx.textBaseline = "top";
      const scoreText = entry.score || `${(entry.achievement / 10000).toFixed(4)}%`;
      ctx.font = `800 ${achSlot.fontSize ?? 58}px ${fonts.num}`;
      ctx.fillStyle = achSlot.color || colors.title;
      drawStyledText(
        ctx,
        scoreText,
        achSlot.x ?? cardX + 32,
        achSlot.y ?? cardY + 24,
        achSlot.strokeColor,
        achSlot.strokeWidth,
      );
    }

    const rankSlot = { ...DEFAULT_SLOTS.rankBadge, ...(slots.rankBadge ?? {}) };
    if (rankSlot.visible !== false) {
      const rankBadgeImg = lookupBadgeImage(assets, rankInfo.label);
      const rbW = rankSlot.width ?? 132;
      const rbH = rankSlot.height ?? 64;
      const rbX = rankSlot.x ?? cardX + cardW - 28 - rbW;
      const rbY = rankSlot.y ?? cardY + 26;
      if (rankBadgeImg) {
        drawImageContained(ctx, rankBadgeImg, rbX, rbY, rbW, rbH, "right");
      } else {
        ctx.textBaseline = "top";
        ctx.font = `900 ${rankSlot.fontSize ?? 50}px ${fonts.num}`;
        ctx.fillStyle = rankInfo.color;
        const rw = ctx.measureText(rankInfo.label).width;
        drawStyledText(ctx, rankInfo.label, rbX + rbW - rw, rbY + 4, rankSlot.strokeColor, rankSlot.strokeWidth);
      }
    }

    const divY = cardY + 102;
    ctx.fillStyle = "rgba(255, 255, 255, 0.12)";
    ctx.fillRect(cardX + 32, divY, cardW - 60, 2);

    const ratingSlot = { ...DEFAULT_SLOTS.rating, ...(slots.rating ?? {}) };
    if (ratingSlot.visible !== false) {
      const rx = ratingSlot.x ?? cardX + 32;
      const ry = ratingSlot.y ?? cardY + 122;
      ctx.textBaseline = "top";
      ctx.font = `600 16px ${fonts.num}`;
      ctx.fillStyle = colors.mutedText;
      ctx.fillText("SINGLE RATING", rx, ry);
      ctx.font = `800 ${ratingSlot.fontSize ?? 44}px ${fonts.num}`;
      ctx.fillStyle = ratingSlot.color || colors.rating || "#fbbf24";
      drawStyledText(ctx, String(entry.rating), rx, ry + 22, ratingSlot.strokeColor, ratingSlot.strokeWidth);
    }

    const dxSlot = { ...DEFAULT_SLOTS.dxScore, ...(slots.dxScore ?? {}) };
    if (t.showDxScore !== false && dxSlot.visible !== false) {
      const dxX = dxSlot.x ?? cardX + 220;
      const dxY = dxSlot.y ?? cardY + 122;
      ctx.textBaseline = "top";
      ctx.font = `600 16px ${fonts.num}`;
      ctx.fillStyle = colors.mutedText;
      ctx.fillText("DX SCORE", dxX, dxY);
      const dxText =
        entry.dxScore != null && entry.dxScoreMax != null
          ? `${entry.dxScore} / ${entry.dxScoreMax}`
          : entry.dxScore != null
            ? String(entry.dxScore)
            : "—";
      ctx.font = `700 ${dxSlot.fontSize ?? 26}px ${fonts.num}`;
      ctx.fillStyle = dxSlot.color || colors.title;
      ctx.fillText(dxText, dxX, dxY + 25);

      const stars = getDxStars(entry.dxScore, entry.dxScoreMax);
      if (stars > 0) {
        ctx.font = `700 20px ${fonts.sans}`;
        ctx.fillStyle = stars >= 5 ? "#fbbf24" : stars >= 3 ? "#fb923c" : "#4ade80";
        ctx.fillText("★".repeat(stars) + "☆".repeat(5 - stars), dxX, dxY + 58);
      }
    }

    const statusSlot = { ...DEFAULT_SLOTS.statusBadges, ...(slots.statusBadges ?? {}) };
    if (statusSlot.visible !== false) {
      let badgeRightX = statusSlot.x ?? cardX + cardW - 28;
      const badgeTopY = statusSlot.y ?? cardY + 146;
      const badgeH = statusSlot.height ?? 38;
      const fcBadge = formatFcBadge(entry.fc);
      const fsBadge = formatFsBadge(entry.fs);

      for (const badge of [fsBadge, fcBadge]) {
        if (!badge) continue;
        const customImg = lookupBadgeImage(assets, badge.text);
        if (customImg) {
          const maxSlotW = 92;
          const drawnW = drawImageContained(
            ctx,
            customImg,
            badgeRightX - maxSlotW,
            badgeTopY,
            maxSlotW,
            badgeH,
            "right",
          );
          badgeRightX -= Math.max(drawnW, 40) + 10;
        } else {
          ctx.font = `800 21px ${fonts.num}`;
          const bw = ctx.measureText(badge.text).width + 24;
          badgeRightX -= bw;
          roundRectPath(ctx, badgeRightX, badgeTopY, bw, badgeH, 10);
          ctx.fillStyle = badge.bg;
          ctx.fill();
          ctx.fillStyle = "#ffffff";
          ctx.textBaseline = "middle";
          ctx.fillText(badge.text, badgeRightX + 12, badgeTopY + badgeH / 2 + 1);
          badgeRightX -= 10;
          ctx.textBaseline = "top";
        }
      }
    }

    ctx.restore();
  }

  const commentSlot = { ...DEFAULT_SLOTS.commentBox, ...(slots.commentBox ?? {}) };
  if (hasComment && entry.comment && commentSlot.visible !== false) {
    const cX = commentSlot.x ?? 64;
    const cY = commentSlot.y ?? 756;
    const cW = commentSlot.width ?? 780;
    const cH = commentSlot.height ?? 204;
    const cRadius = commentSlot.radius ?? 18;
    const requestedSize = t.commentFontSize ?? commentSlot.fontSize ?? 22;
    const commentFontSize = Math.max(12, Math.min(96, requestedSize));

    ctx.save();
    roundRectPath(ctx, cX, cY, cW, cH, cRadius);
    if (isDrawableReady(assets?.commentBgImage)) {
      ctx.save();
      ctx.clip();
      ctx.drawImage(assets.commentBgImage, cX, cY, cW, cH);
      ctx.restore();
    } else {
      ctx.fillStyle = commentBg;
      ctx.fill();
    }
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = commentBorder;
    ctx.stroke();

    roundRectPath(ctx, cX + 16, cY + 16, 4, Math.max(16, cH - 32), 2);
    ctx.fillStyle = metrics.accentColor;
    ctx.fill();

    ctx.textBaseline = "top";
    ctx.font = `500 ${commentFontSize}px ${fonts.sans}`;
    ctx.fillStyle = commentSlot.color || colors.subText;
    const lineH = Math.round(commentFontSize * 1.35);
    const maxLines = Math.max(1, Math.floor((cH - 30) / lineH));
    const lines = wrapTextLines(ctx, entry.comment.trim(), cW - 58, maxLines);
    lines.forEach((line, i) => {
      drawStyledText(
        ctx,
        line,
        cX + 34,
        cY + 18 + i * lineH,
        commentSlot.strokeColor,
        commentSlot.strokeWidth,
      );
    });
    ctx.restore();
  }

  const footerSlot = { ...DEFAULT_SLOTS.footer, ...(slots.footer ?? {}) };
  if (footerSlot.visible !== false) {
    const fX = footerSlot.x ?? 64;
    const fY = footerSlot.y ?? 1020;
    const fW = footerSlot.maxWidth ?? 780;
    const fSize = footerSlot.fontSize ?? 21;
    ctx.save();
    ctx.textBaseline = "middle";
    ctx.font = `700 ${fSize}px ${fonts.sans}`;
    ctx.fillStyle = footerSlot.color || colors.subText;
    const seqLabel = `${orderIndex} / ${totalCount}`;
    ctx.font = `700 ${fSize}px ${fonts.num}`;
    const seqW = ctx.measureText(seqLabel).width;

    ctx.font = `700 ${fSize}px ${fonts.sans}`;
    drawTruncatedText(
      ctx,
      `${user.displayName}   ·   Rating ${user.rating}   (B35 ${user.b35Sum} + B15 ${user.b15Sum})`,
      fX,
      fY,
      Math.max(120, fW - seqW - 24),
      footerSlot.strokeColor,
      footerSlot.strokeWidth,
    );

    ctx.font = `700 ${fSize}px ${fonts.num}`;
    ctx.fillStyle = colors.mutedText;
    drawStyledText(ctx, seqLabel, fX + fW - seqW, fY, footerSlot.strokeColor, footerSlot.strokeWidth);
    ctx.restore();
  }

  ctx.restore();
  return metrics;
}

export interface DynamicStageRoi {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ProgressBarSpec {
  enabled: boolean;
  x: number;
  y: number;
  width: number;
  height: number;
  bgColor: string;
  color: string;
}

/**
 * Computes the tight, even-aligned output-pixel bounding box enclosing all per-frame dynamic
 * stage regions (circular chart stage, stage ring, optional bezel image, and 8-button CAD LED bloom).
 */
export function computeDynamicStageRoi(
  manifest: SkinManifest,
  metrics: SkinStageMetrics,
  assets?: SkinLoadedAssets,
): DynamicStageRoi {
  const stage = manifest.chartStage;
  const ringPad = Math.ceil((stage.ringWidth ?? 3) + 4);
  const bezelPad = isDrawableReady(assets?.stageBezelImage) ? (stage.bezelPadding ?? 24) + 2 : 0;
  const stagePad = Math.max(ringPad, bezelPad);

  let minBaseX = stage.x - stagePad;
  let minBaseY = stage.y - stagePad;
  let maxBaseX = stage.x + stage.size + stagePad;
  let maxBaseY = stage.y + stage.size + stagePad;

  // CAD 1:1 3D1 bezel + 8-button warm yellow LED outer bloom bounds
  if (manifest.layoutPreset === "maigen" || manifest.layoutPreset === "scorehub") {
    const cx = stage.x + stage.size / 2;
    const cy = stage.y + stage.size / 2;
    const screenR = stage.size / 2;
    const ringOuterR = Math.round(screenR * 1.365);
    const s = screenR / 106;
    // Outermost LED bloom centers sit at ±22.5° / ±67.5° (cos(22.5°) = sin(67.5°) ≈ 0.92388)
    const ledExtent = Math.ceil(0.9238795325 * (ringOuterR + 2 * s) + 34 * s);
    minBaseX = Math.min(minBaseX, cx - ledExtent);
    minBaseY = Math.min(minBaseY, cy - ledExtent);
    maxBaseX = Math.max(maxBaseX, cx + ledExtent);
    maxBaseY = Math.max(maxBaseY, cy + ledExtent);
  }

  const clampEvenFloor = (v: number, maxVal: number) =>
    Math.max(0, Math.min(maxVal, Math.floor(v) & ~1));
  const clampEvenCeil = (v: number, maxVal: number) =>
    Math.max(0, Math.min(maxVal, (Math.ceil(v) + 1) & ~1));

  const x = clampEvenFloor(minBaseX * metrics.scaleX, metrics.width);
  const y = clampEvenFloor(minBaseY * metrics.scaleY, metrics.height);
  const right = clampEvenCeil(maxBaseX * metrics.scaleX, metrics.width);
  const bottom = clampEvenCeil(maxBaseY * metrics.scaleY, metrics.height);

  return {
    x,
    y,
    width: Math.max(2, right - x),
    height: Math.max(2, bottom - y),
  };
}

/**
 * Resolves exact output-pixel geometry and colors of the clip progress bar (matching `renderClipForeground`).
 */
export function resolveProgressBarSpec(
  manifest: SkinManifest,
  metrics: SkinStageMetrics,
  theme?: B50ThemeConfig,
): ProgressBarSpec {
  const t = { ...DEFAULT_THEME, ...(theme ?? {}) };
  const pbSlot = { ...DEFAULT_SLOTS.progressBar, ...(manifest.slots.progressBar ?? {}) };
  const enabled = t.showProgressBar !== false && pbSlot.visible !== false;
  const baseW = metrics.baseWidth;
  const baseH = metrics.baseHeight;
  const barHBase = Math.max(4, pbSlot.height ?? 6);
  const barXBase = pbSlot.x ?? 0;
  const barWBase = pbSlot.width ?? baseW;
  const barYBase = pbSlot.y ?? baseH - barHBase;

  return {
    enabled,
    x: Math.round(barXBase * metrics.scaleX),
    y: Math.round(barYBase * metrics.scaleY),
    width: Math.max(1, Math.round(barWBase * metrics.scaleX)),
    height: Math.max(2, Math.round(barHBase * metrics.scaleY)),
    bgColor: pbSlot.bgColor || "rgba(255, 255, 255, 0.12)",
    color: pbSlot.color || metrics.accentColor,
  };
}

export interface RenderStaticClipForegroundParams {
  manifest: SkinManifest;
  assets?: SkinLoadedAssets;
  width: number;
  height: number;
  section?: "b15" | "b35";
  theme?: B50ThemeConfig;
  drawStageRing?: boolean;
}

/**
 * Draws ONLY the static foreground overlays (stage ring, `stage_bezel.png`, `frame_overlay.png`)
 * without the animated progress bar, so offline renderers can pre-bake them ONCE per clip.
 * Returns `true` if anything was drawn.
 */
export function renderStaticClipForeground(
  ctx: SkinCanvasContext,
  params: RenderStaticClipForegroundParams,
): boolean {
  const { manifest, assets, width, height, section = "b15", theme, drawStageRing = true } = params;
  const t = { ...DEFAULT_THEME, ...(theme ?? {}) };
  const metrics = getSkinStageMetrics(manifest, width, height, section, t);
  const baseW = metrics.baseWidth;
  const baseH = metrics.baseHeight;
  const stage = manifest.chartStage;

  const ringWidth = stage.ringWidth ?? 3;
  const hasRing = drawStageRing && ringWidth > 0;
  const hasBezel = isDrawableReady(assets?.stageBezelImage);
  const hasOverlay = isDrawableReady(assets?.overlayImage);
  if (!hasRing && !hasBezel && !hasOverlay) return false;

  ctx.save();
  ctx.scale(metrics.scaleX, metrics.scaleY);

  if (hasRing) {
    const cx = stage.x + stage.size / 2;
    const cy = stage.y + stage.size / 2;
    const clipR = stage.size * 0.495;
    ctx.save();
    ctx.beginPath();
    if (stage.clipCircle !== false) {
      ctx.arc(cx, cy, clipR, 0, Math.PI * 2);
    } else {
      ctx.rect(stage.x, stage.y, stage.size, stage.size);
    }
    ctx.lineWidth = ringWidth;
    ctx.strokeStyle = metrics.stageRingColor;
    ctx.stroke();
    ctx.restore();
  }

  if (hasBezel && assets?.stageBezelImage) {
    const pad = stage.bezelPadding ?? 24;
    ctx.save();
    ctx.drawImage(
      assets.stageBezelImage,
      stage.x - pad,
      stage.y - pad,
      stage.size + pad * 2,
      stage.size + pad * 2,
    );
    ctx.restore();
  }

  if (hasOverlay && assets?.overlayImage) {
    ctx.save();
    ctx.drawImage(assets.overlayImage, 0, 0, baseW, baseH);
    ctx.restore();
  }

  ctx.restore();
  return true;
}

export interface RenderClipForegroundParams {
  manifest: SkinManifest;
  assets?: SkinLoadedAssets;
  width: number;
  height: number;
  progress: number;
  section?: "b15" | "b35";
  theme?: B50ThemeConfig;
  drawStageRing?: boolean;
}

/**
 * Per-frame foreground overlays drawn AFTER compositing the live chart canvas:
 * 1. Chart stage ring stroke (vector)
 * 2. Optional stage_bezel.png around the circular chart stage
 * 3. Optional frame_overlay.png across the 1920x1080 base frame
 * 4. Optional progress bar
 */
export function renderClipForeground(ctx: SkinCanvasContext, params: RenderClipForegroundParams): void {
  const { manifest, assets, width, height, progress, section = "b15", theme, drawStageRing = true } = params;
  const t = { ...DEFAULT_THEME, ...(theme ?? {}) };
  const metrics = getSkinStageMetrics(manifest, width, height, section, t);
  const baseW = metrics.baseWidth;
  const baseH = metrics.baseHeight;
  const stage = manifest.chartStage;

  ctx.save();
  ctx.scale(metrics.scaleX, metrics.scaleY);

  const ringWidth = stage.ringWidth ?? 3;
  if (drawStageRing && ringWidth > 0) {
    const cx = stage.x + stage.size / 2;
    const cy = stage.y + stage.size / 2;
    const clipR = stage.size * 0.495;
    ctx.save();
    ctx.beginPath();
    if (stage.clipCircle !== false) {
      ctx.arc(cx, cy, clipR, 0, Math.PI * 2);
    } else {
      ctx.rect(stage.x, stage.y, stage.size, stage.size);
    }
    ctx.lineWidth = ringWidth;
    ctx.strokeStyle = metrics.stageRingColor;
    ctx.stroke();
    ctx.restore();
  }

  if (isDrawableReady(assets?.stageBezelImage)) {
    const pad = stage.bezelPadding ?? 24;
    ctx.save();
    ctx.drawImage(
      assets.stageBezelImage,
      stage.x - pad,
      stage.y - pad,
      stage.size + pad * 2,
      stage.size + pad * 2,
    );
    ctx.restore();
  }

  if (isDrawableReady(assets?.overlayImage)) {
    ctx.save();
    ctx.drawImage(assets.overlayImage, 0, 0, baseW, baseH);
    ctx.restore();
  }

  const pbSlot = { ...DEFAULT_SLOTS.progressBar, ...(manifest.slots.progressBar ?? {}) };
  if (t.showProgressBar !== false && pbSlot.visible !== false) {
    const barH = Math.max(4, pbSlot.height ?? 6);
    const barX = pbSlot.x ?? 0;
    const barW = pbSlot.width ?? baseW;
    const barY = pbSlot.y ?? baseH - barH;
    const clamped = Math.max(0, Math.min(1, progress));
    ctx.fillStyle = pbSlot.bgColor || "rgba(255, 255, 255, 0.12)";
    ctx.fillRect(barX, barY, barW, barH);
    ctx.fillStyle = pbSlot.color || metrics.accentColor;
    ctx.fillRect(barX, barY, Math.round(barW * clamped), barH);
  }

  ctx.restore();
}

export interface LedChartNoteLike {
  type: string;
  position: number | string;
  timingMs: number;
  duration?: number;
  durationMs?: number;
  bpm?: number;
  isHeadless?: boolean;
}

export interface LedChartLike {
  notes: readonly LedChartNoteLike[];
}

const MIRROR_BUTTON_H = [0, 8, 7, 6, 5, 4, 3, 2, 1];
const MIRROR_BUTTON_V = [0, 4, 3, 2, 1, 8, 7, 6, 5];
const MIRROR_BUTTON_180 = [0, 5, 6, 7, 8, 1, 2, 3, 4];

function mapMirroredButton(btn: number, mirrorMode: MirrorModeOption): number {
  switch (mirrorMode) {
    case "horizontal":
      return MIRROR_BUTTON_H[btn] ?? btn;
    case "vertical":
      return MIRROR_BUTTON_V[btn] ?? btn;
    case "rotate180":
      return MIRROR_BUTTON_180[btn] ?? btn;
    default:
      return btn;
  }
}

interface PreparedLedNote {
  position: number;
  timingMs: number;
  durMs: number;
  isHold: boolean;
  endMs: number;
  prefixMaxEndMs: number;
}

const preparedLedNotesCache = new WeakMap<readonly LedChartNoteLike[], PreparedLedNote[]>();

function getPreparedLedNotes(notes: readonly LedChartNoteLike[]): PreparedLedNote[] {
  const cached = preparedLedNotesCache.get(notes);
  if (cached) return cached;

  const list: PreparedLedNote[] = [];
  for (let i = 0; i < notes.length; i++) {
    const note = notes[i];
    if (typeof note.position !== "number" || note.position < 1 || note.position > 8) continue;
    const type = note.type;
    if (type === "hold-end" || type === "hold-end-simultaneous") continue;
    if (type === "slide" && note.isHeadless) continue;

    const isHold = type === "hold-start" || type === "hold-start-simultaneous";
    const durMs = isHold
      ? typeof note.durationMs === "number" && note.durationMs > 0
        ? note.durationMs
        : note.duration && note.bpm && note.bpm > 0
          ? (60000 * note.duration) / note.bpm
          : 0
      : 0;
    const endMs = isHold ? note.timingMs + durMs + 160 : note.timingMs + 200;
    list.push({
      position: note.position,
      timingMs: note.timingMs,
      durMs,
      isHold,
      endMs,
      prefixMaxEndMs: endMs,
    });
  }

  list.sort((a, b) => a.timingMs - b.timingMs);
  let maxEnd = -Infinity;
  for (let i = 0; i < list.length; i++) {
    if (list[i].endMs > maxEnd) maxEnd = list[i].endMs;
    list[i].prefixMaxEndMs = maxEnd;
  }

  preparedLedNotesCache.set(notes, list);
  return list;
}

/**
 * Computes real-time 8-button LED hit intensities (`[0..1]` for buttons 1..8, index 0..7)
 * synchronized to `currentTimingMs` and honoring `mirrorMode` identically to `MainRenderer`.
 * Uses a WeakMap-cached prefix-max time index for O(log N) lookup per frame.
 */
export function computeActiveButtonLeds(
  chart: LedChartLike | null | undefined,
  currentTimingMs: number,
  mirrorMode: MirrorModeOption = "none",
): [number, number, number, number, number, number, number, number] {
  const leds: [number, number, number, number, number, number, number, number] = [0, 0, 0, 0, 0, 0, 0, 0];
  if (!chart || !chart.notes || chart.notes.length === 0 || !Number.isFinite(currentTimingMs)) {
    return leds;
  }

  const list = getPreparedLedNotes(chart.notes);
  if (list.length === 0) return leds;

  // Binary search upper bound: first index where timingMs > currentTimingMs
  let lo = 0;
  let hi = list.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (list[mid].timingMs <= currentTimingMs) lo = mid + 1;
    else hi = mid;
  }
  const end = lo;

  // Binary search lower bound: first index where prefixMaxEndMs >= currentTimingMs
  lo = 0;
  hi = end;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (list[mid].prefixMaxEndMs < currentTimingMs) lo = mid + 1;
    else hi = mid;
  }

  for (let i = lo; i < end; i++) {
    const note = list[i];
    if (note.endMs < currentTimingMs) continue;
    const dt = currentTimingMs - note.timingMs;
    if (dt < 0) continue;

    let intensity = 0;
    if (note.isHold) {
      if (dt <= note.durMs) {
        intensity = 0.92 + 0.08 * Math.sin(dt * 0.025);
      } else if (dt < note.durMs + 160) {
        intensity = 0.92 * Math.pow(1 - (dt - note.durMs) / 160, 1.8);
      }
    } else if (dt < 200) {
      intensity = Math.pow(1 - dt / 200, 1.8);
    }

    if (intensity > 0.005) {
      const mirroredBtn = mapMirroredButton(note.position, mirrorMode);
      const idx = mirroredBtn - 1;
      if (idx >= 0 && idx < 8 && intensity > leds[idx]) {
        leds[idx] = intensity;
      }
    }
  }

  return leds;
}

export interface CabinetButtonBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Computes the tight output-pixel bounding box enclosing lane `0..7`'s 3D1 button pocket,
 * contact shadow, and outer warm yellow LED bloom (used for pre-baked LED sprites & dirty-rect restore).
 */
export function getCabinetButtonBounds(
  manifest: SkinManifest,
  metrics: { width: number; height: number; scaleX?: number; scaleY?: number },
  lane: number,
): CabinetButtonBounds {
  const baseW = manifest.baseWidth || 1920;
  const baseH = manifest.baseHeight || 1080;
  const sx = metrics.scaleX ?? metrics.width / baseW;
  const sy = metrics.scaleY ?? metrics.height / baseH;

  const stage = manifest.chartStage;
  const cx = stage.x + stage.size / 2;
  const cy = stage.y + stage.size / 2;
  const screenR = stage.size / 2;
  const ringOuterR = Math.round(screenR * 1.365);
  const s = screenR / 106;
  const ang = ((-67.5 + lane * 45) * Math.PI) / 180;

  const btnInnerR = screenR * 1.058;
  const btnOuterR = ringOuterR - 3.2 * s;
  const halfPocket = (9.8 * Math.PI) / 180;
  const rInPad = btnInnerR - 6 * s;
  const rOutPad = btnOuterR + 5 * s;
  const shadowPad = 10 * s;

  const outX = cx + Math.cos(ang) * (ringOuterR + 2 * s);
  const outY = cy + Math.sin(ang) * (ringOuterR + 2 * s);
  const bloomR = 34 * s + 2;

  let minX = outX - bloomR;
  let maxX = outX + bloomR;
  let minY = outY - bloomR;
  let maxY = outY + bloomR;

  for (const a of [ang - halfPocket, ang, ang + halfPocket]) {
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    for (const r of [rInPad, rOutPad]) {
      const px = cx + ca * r;
      const py = cy + sa * r;
      if (px - shadowPad < minX) minX = px - shadowPad;
      if (px + shadowPad > maxX) maxX = px + shadowPad;
      if (py - shadowPad < minY) minY = py - shadowPad;
      if (py + shadowPad > maxY) maxY = py + shadowPad;
    }
  }

  const x = Math.max(0, Math.min(metrics.width, Math.floor(minX * sx)));
  const y = Math.max(0, Math.min(metrics.height, Math.floor(minY * sy)));
  const right = Math.max(x + 2, Math.min(metrics.width, Math.ceil(maxX * sx)));
  const bottom = Math.max(y + 2, Math.min(metrics.height, Math.ceil(maxY * sy)));

  return { x, y, width: right - x, height: bottom - y };
}

/**
 * Renders a single CAD 3D1 bezel button LED (`lane = 0..7`) at normalized `intensity` (`0..1`).
 * Used both live and to pre-bake frozen `SkImage` LED sprites in offline workers.
 */
export function renderSingleCabinetButtonLed(
  ctx: SkinCanvasContext,
  metrics: { width: number; height: number; scaleX?: number; scaleY?: number },
  skin: SkinManifest | LoadedSkin,
  lane: number,
  intensity: number,
): void {
  if (intensity <= 0.005 || lane < 0 || lane > 7) return;
  const manifest: SkinManifest = "manifest" in skin ? skin.manifest : skin;
  if (manifest.layoutPreset !== "maigen" && manifest.layoutPreset !== "scorehub") return;

  const baseW = manifest.baseWidth || 1920;
  const baseH = manifest.baseHeight || 1080;
  const sx = metrics.scaleX ?? metrics.width / baseW;
  const sy = metrics.scaleY ?? metrics.height / baseH;

  const stage = manifest.chartStage;
  const cx = stage.x + stage.size / 2;
  const cy = stage.y + stage.size / 2;
  const screenR = stage.size / 2;
  const ringOuterR = Math.round(screenR * 1.365);

  const k = Math.min(1, intensity);
  const press = Math.min(1, k * 1.15);

  ctx.save();
  ctx.scale(sx, sy);
  draw3D1CabinetButton(ctx, cx, cy, screenR, ringOuterR, lane, k, press);
  ctx.restore();
}

/**
 * Ultra-fast (<0.2ms/frame) warm arcade yellow LED hit overlay for the 8 CAD bezel buttons.
 * Returns immediately when all buttons are idle (`max <= 0.005`).
 */
export function renderCabinetButtonLeds(
  ctx: SkinCanvasContext,
  metrics: { width: number; height: number; scaleX?: number; scaleY?: number },
  skin: SkinManifest | LoadedSkin,
  intensities: readonly number[],
): void {
  if (!intensities || intensities.length === 0) return;
  let maxVal = 0;
  for (let i = 0; i < 8 && i < intensities.length; i++) {
    if (intensities[i] > maxVal) maxVal = intensities[i];
  }
  if (maxVal <= 0.005) return;

  const manifest: SkinManifest = "manifest" in skin ? skin.manifest : skin;
  if (manifest.layoutPreset !== "maigen" && manifest.layoutPreset !== "scorehub") return;

  const baseW = manifest.baseWidth || 1920;
  const baseH = manifest.baseHeight || 1080;
  const sx = metrics.scaleX ?? metrics.width / baseW;
  const sy = metrics.scaleY ?? metrics.height / baseH;

  const stage = manifest.chartStage;
  const cx = stage.x + stage.size / 2;
  const cy = stage.y + stage.size / 2;
  const screenR = stage.size / 2;
  const ringOuterR = Math.round(screenR * 1.365);

  ctx.save();
  ctx.scale(sx, sy);

  for (let i = 0; i < 8; i++) {
    const raw = intensities[i] ?? 0;
    if (raw <= 0.005) continue;
    const k = Math.min(1, raw);
    const press = Math.min(1, k * 1.15);
    draw3D1CabinetButton(ctx, cx, cy, screenR, ringOuterR, i, k, press);
  }

  ctx.restore();
}

export function renderProgressBar(
  ctx: SkinCanvasContext,
  width: number,
  height: number,
  progress: number,
  color: string,
  barHeightAt1080 = 6,
): void {
  const barH = Math.max(4, Math.round((height / 1080) * barHeightAt1080));
  ctx.fillStyle = "rgba(255, 255, 255, 0.12)";
  ctx.fillRect(0, height - barH, width, barH);
  ctx.fillStyle = color;
  ctx.fillRect(0, height - barH, Math.round(width * Math.max(0, Math.min(1, progress))), barH);
}

export interface RenderSlideFrameParams {
  data: B50Data;
  width: number;
  height: number;
  manifest: SkinManifest;
  assets?: SkinLoadedAssets;
  covers?: Map<number, SkinDrawableImage> | null;
  slide?: SlideCardConfig | null;
  kind?: "op" | "ed";
}

/**
 * Word-aware CJK + English text wrapper preserving explicit `\n` newlines and empty lines.
 */
function wrapSlideParagraphs(
  ctx: SkinCanvasContext,
  text: string,
  maxWidth: number,
): string[] {
  const lines: string[] = [];
  const paragraphs = text.replace(/\r/g, "").split("\n");
  for (const para of paragraphs) {
    if (!para) {
      lines.push("");
      continue;
    }
    // Tokenize into ASCII word runs, whitespace runs, and individual CJK/Unicode chars
    const tokens = para.match(/[A-Za-z0-9_.'’+-]+|\s+|[^\sA-Za-z0-9_.'’+-]/g) ?? Array.from(para);
    let current = "";
    for (const token of tokens) {
      if (!current && /^\s+$/.test(token)) continue;
      const next = current + token;
      if (ctx.measureText(next).width <= maxWidth) {
        current = next;
        continue;
      }
      if (current) {
        lines.push(current.trimEnd());
        current = "";
        if (/^\s+$/.test(token)) continue;
      }
      // If a single token is wider than maxWidth, break it character by character
      if (ctx.measureText(token).width > maxWidth) {
        for (const ch of Array.from(token)) {
          const nextCh = current + ch;
          if (ctx.measureText(nextCh).width > maxWidth && current) {
            lines.push(current);
            current = ch;
          } else {
            current = nextCh;
          }
        }
      } else {
        current = token;
      }
    }
    if (current) {
      lines.push(current.trimEnd());
    }
  }
  return lines;
}

/**
 * Renders a clean unified Text Slide card:
 * - Draws ONLY the active skin's clean slide background (`introBgImage` / `bgImage` / gradient).
 * - ZERO automatic hardcoded eyebrows, ratings, or default fallback OP text.
 * - Stacks `normalizeSlideBlocks(slide)` top-to-bottom, vertically centered as a group,
 *   respecting per-block `fontSize`, `bold`, `color`, `align`, `strokeColor`/`strokeWidth`,
 *   explicit `\n` line breaks, and CJK + English wrapping.
 */
export function renderSlideFrame(ctx: SkinCanvasContext, params: RenderSlideFrameParams): void {
  const { data, width, height, manifest, assets, covers, slide } = params;
  const baseW = manifest.baseWidth || 1920;
  const baseH = manifest.baseHeight || 1080;
  const sx = width / baseW;
  const sy = height / baseH;
  const fonts = resolveFonts(manifest, assets);

  const bgStops = manifest.background.gradientStops ?? ["#0b1020", "#111827", "#090d16"];

  ctx.save();
  ctx.scale(sx, sy);

  // 1. Clean skin background layer (zero hardcoded text/nameplates/eyebrows)
  const bg = ctx.createLinearGradient(0, 0, 0, baseH);
  bg.addColorStop(0, bgStops[0]);
  bg.addColorStop(0.5, bgStops[1]);
  bg.addColorStop(1, bgStops[2]);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, baseW, baseH);

  let hasFramedIntroBg = false;

  if (manifest.layoutPreset === "scorehub") {
    drawScoreHubSchemeABackground(ctx, baseW, baseH);
  } else if (manifest.layoutPreset === "maigen" || isDrawableReady(assets?.introBgImage)) {
    if (isDrawableReady(assets?.bgImage)) {
      ctx.save();
      ctx.filter = "brightness(0.78)";
      drawCoverImage(ctx, assets.bgImage, baseW, baseH, 1.0);
      ctx.restore();
    }
    if (isDrawableReady(assets?.introBgImage)) {
      hasFramedIntroBg = true;
      ctx.save();
      ctx.drawImage(assets.introBgImage, 0, 0, baseW, baseH);
      ctx.restore();
    }
  } else {
    if (manifest.background.mode === "image" && isDrawableReady(assets?.bgImage)) {
      ctx.save();
      ctx.globalAlpha = 0.55;
      drawCoverImage(ctx, assets.bgImage, baseW, baseH, 1.0);
      ctx.restore();
    }
    if (covers && covers.size > 0) {
      const allEntries = [...data.b15, ...data.b35];
      const cols = 10;
      const rows = 5;
      const cellW = Math.ceil(baseW / cols);
      const cellH = Math.ceil(baseH / rows);
      ctx.save();
      ctx.globalAlpha = 0.25;
      for (let i = 0; i < Math.min(50, allEntries.length); i++) {
        const img = covers.get(allEntries[i].lxnsMusicId);
        if (!isDrawableReady(img)) continue;
        const { w, h } = getImageSize(img);
        const col = i % cols;
        const row = Math.floor(i / cols);
        const s = Math.max(cellW / w, cellH / h);
        const dw = w * s;
        const dh = h * s;
        ctx.save();
        ctx.beginPath();
        ctx.rect(col * cellW, row * cellH, cellW, cellH);
        ctx.clip();
        ctx.drawImage(img, col * cellW + (cellW - dw) / 2, row * cellH + (cellH - dh) / 2, dw, dh);
        ctx.restore();
      }
      ctx.restore();
    }
    const rad = ctx.createRadialGradient(
      baseW / 2,
      baseH / 2,
      baseH * 0.1,
      baseW / 2,
      baseH / 2,
      baseW * 0.65,
    );
    rad.addColorStop(0, "rgba(8, 12, 23, 0.58)");
    rad.addColorStop(1, "rgba(8, 12, 23, 0.88)");
    ctx.fillStyle = rad;
    ctx.fillRect(0, 0, baseW, baseH);
  }

  // 2. Render user-authored SlideTextBlock[] vertically centered as a group
  if (slide) {
    const blocks: SlideTextBlock[] = normalizeSlideBlocks(slide);
    // Keep text inside the framed board on maigen intro backgrounds (x≈175..1745) or 120px safe padding on full-bleed skins
    const marginX = hasFramedIntroBg ? 220 : 120;
    const maxW = Math.max(200, baseW - marginX * 2);

    interface MeasuredBlock {
      block: SlideTextBlock;
      fontSize: number;
      weight: number;
      align: "left" | "center" | "right";
      color: string;
      strokeColor: string;
      strokeWidth: number;
      lineHeight: number;
      gapAfter: number;
      lines: string[];
    }

    const measuredBlocks: MeasuredBlock[] = [];
    for (const block of blocks) {
      if (!block.text || !block.text.replace(/\s+/g, "")) continue;
      const fontSize = Math.max(12, Math.min(200, Number(block.fontSize) || 48));
      const weight = block.bold === false ? 400 : 800;
      const align =
        block.align === "left" || block.align === "right" || block.align === "center"
          ? block.align
          : "center";
      const color = block.color || "#ffffff";
      const strokeWidth =
        typeof block.strokeWidth === "number" && Number.isFinite(block.strokeWidth) && block.strokeWidth > 0
          ? block.strokeWidth
          : 0;
      const strokeColor = block.strokeColor || "#0f172a";
      const lineHeight = fontSize * 1.32;
      const gapAfter = Math.max(20, fontSize * 0.45);

      ctx.font = `${weight} ${fontSize}px ${fonts.sans}`;
      const lines = wrapSlideParagraphs(ctx, block.text, maxW);
      if (lines.length === 0) continue;

      measuredBlocks.push({
        block,
        fontSize,
        weight,
        align,
        color,
        strokeColor,
        strokeWidth,
        lineHeight,
        gapAfter,
        lines,
      });
    }

    if (measuredBlocks.length > 0) {
      let totalHeight = 0;
      measuredBlocks.forEach((mb, idx) => {
        totalHeight += mb.lines.length * mb.lineHeight;
        if (idx < measuredBlocks.length - 1) {
          totalHeight += mb.gapAfter;
        }
      });

      const safeTop = hasFramedIntroBg ? 150 : 72;
      let curY = Math.max(safeTop, Math.round((baseH - totalHeight) / 2));

      ctx.save();
      ctx.textBaseline = "top";
      for (let bi = 0; bi < measuredBlocks.length; bi++) {
        const mb = measuredBlocks[bi];
        ctx.font = `${mb.weight} ${mb.fontSize}px ${fonts.sans}`;
        ctx.textAlign = mb.align;
        ctx.fillStyle = mb.color;
        const drawX =
          mb.align === "left" ? marginX : mb.align === "right" ? baseW - marginX : baseW / 2;
        const textOffsetY = (mb.lineHeight - mb.fontSize) / 2;

        for (const line of mb.lines) {
          if (line) {
            const drawY = curY + textOffsetY;
            if (mb.strokeWidth > 0 && mb.strokeColor) {
              ctx.lineJoin = "round";
              ctx.lineWidth = mb.strokeWidth;
              ctx.strokeStyle = mb.strokeColor;
              ctx.strokeText(line, drawX, drawY);
            }
            ctx.fillText(line, drawX, drawY);
          }
          curY += mb.lineHeight;
        }

        if (bi < measuredBlocks.length - 1) {
          curY += mb.gapAfter;
        }
      }
      ctx.restore();
    }
  }

  if (isDrawableReady(assets?.overlayImage)) {
    ctx.save();
    ctx.drawImage(assets.overlayImage, 0, 0, baseW, baseH);
    ctx.restore();
  }

  ctx.restore();
}
