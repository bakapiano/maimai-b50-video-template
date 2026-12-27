import { execFileSync } from "node:child_process";

export type VideoEncoderId =
  | "libx264"
  | "h264_nvenc"
  | "h264_amf"
  | "h264_qsv"
  | "h264_mf"
  | "h264_videotoolbox"
  | "h264_vaapi"
  | "auto";

export type ResolvedVideoEncoder = Exclude<VideoEncoderId, "auto">;

export const VIDEO_TRACK_TIMESCALE = 15360;

let cachedAutoEncoder: ResolvedVideoEncoder | null = null;
let cachedAudioEncoder: "aac_at" | "aac" | null = null;
let cachedSupportsRoiOverlay: boolean | null = null;
let cachedSupportsXfade: boolean | null = null;

/**
 * Resolves the fastest available AAC audio encoder once per process.
 * On macOS, Apple's native AudioToolbox (`aac_at`) is substantially faster and cleaner than FFmpeg's
 * software `aac` encoder; all other platforms use standard `aac`.
 */
export function resolveAudioEncoder(): "aac_at" | "aac" {
  if (cachedAudioEncoder !== null) return cachedAudioEncoder;
  if (process.platform === "darwin") {
    try {
      const out = execFileSync("ffmpeg", ["-hide_banner", "-encoders"], {
        encoding: "utf8",
        stdio: ["ignore", "pipe", "ignore"],
        timeout: 5000,
      });
      if (/\baac_at\b/.test(out)) {
        cachedAudioEncoder = "aac_at";
        return cachedAudioEncoder;
      }
    } catch {
      // fall back to software aac
    }
  }
  cachedAudioEncoder = "aac";
  return cachedAudioEncoder;
}

/**
 * Probes once per process whether the active `ffmpeg` binary includes the `xfade` video filter
 * (and `acrossfade`). Returns `false` cleanly on slim desktop builds compiled without `xfade`.
 */
export function supportsFfmpegXfade(): boolean {
  if (process.env.B50_DISABLE_FFMPEG_XFADE === "1") return false;
  if (cachedSupportsXfade !== null) return cachedSupportsXfade;
  try {
    const out = execFileSync("ffmpeg", ["-hide_banner", "-filters"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
      timeout: 5000,
    });
    cachedSupportsXfade = /\bxfade\b/.test(out);
  } catch {
    cachedSupportsXfade = false;
  }
  return cachedSupportsXfade;
}

/**
 * Builds exact IDR keyframe placement and unified MP4 timescale flags so clips can be spliced
 * losslessly with `-c:v copy` at `[0, D-T]`, `[T, D-T]`, and `[T, D]` boundaries during merge.
 */
export function buildTransitionKeyframeArgs(
  durationSec: number,
  transitionDurationSec?: number,
): string[] {
  const args: string[] = ["-video_track_timescale", String(VIDEO_TRACK_TIMESCALE)];
  const t = typeof transitionDurationSec === "number" && Number.isFinite(transitionDurationSec)
    ? Math.max(0, transitionDurationSec)
    : 0.6;
  if (t > 0 && durationSec > t * 2 + 0.1) {
    const tailCut = Math.max(t + 0.05, durationSec - t);
    args.unshift("-force_key_frames", `0,${t.toFixed(6)},${tailCut.toFixed(6)}`);
  }
  return args;
}

/**
 * Probes once per process whether the active `ffmpeg` binary includes the core filters
 * required for ROI static-backdrop compositing (`overlay`, `loop`, `format`, `color`).
 * Returns `false` cleanly on slim desktop builds compiled without `overlay`.
 */
export function supportsFfmpegRoiOverlay(): boolean {
  if (process.env.B50_DISABLE_FFMPEG_OVERLAY === "1") return false;
  if (cachedSupportsRoiOverlay !== null) return cachedSupportsRoiOverlay;
  try {
    const out = execFileSync("ffmpeg", ["-hide_banner", "-filters"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
      timeout: 5000,
    });
    cachedSupportsRoiOverlay =
      /\boverlay\b/.test(out) &&
      /\bloop\b/.test(out) &&
      /\bformat\b/.test(out) &&
      /\bcolor\b/.test(out);
  } catch {
    cachedSupportsRoiOverlay = false;
  }
  return cachedSupportsRoiOverlay;
}

/**
 * Normalizes CLI `--encoder` / `--hwaccel` flag values into a canonical VideoEncoderId.
 */
export function normalizeVideoEncoder(raw?: string | null): VideoEncoderId {
  if (!raw) return "libx264";
  const val = raw.trim().toLowerCase();
  switch (val) {
    case "auto":
      return "auto";
    case "nvenc":
    case "cuda":
    case "nvidia":
    case "h264_nvenc":
      return "h264_nvenc";
    case "amf":
    case "amd":
    case "radeon":
    case "h264_amf":
      return "h264_amf";
    case "qsv":
    case "intel":
    case "h264_qsv":
      return "h264_qsv";
    case "mf":
    case "mediafoundation":
    case "windows":
    case "h264_mf":
      return "h264_mf";
    case "videotoolbox":
    case "vt":
    case "apple":
    case "h264_videotoolbox":
      return "h264_videotoolbox";
    case "vaapi":
    case "h264_vaapi":
      return "h264_vaapi";
    case "none":
    case "cpu":
    case "software":
    case "x264":
    case "libx264":
    default:
      return "libx264";
  }
}

function buildArgsForResolvedEncoder(
  encoder: ResolvedVideoEncoder,
  opts?: { preset?: string; ffmpegThreads?: number },
): string[] {
  const preset = opts?.preset || "veryfast";

  switch (encoder) {
    case "h264_nvenc":
      return [
        "-c:v",
        "h264_nvenc",
        "-preset",
        "p2",
        "-rc",
        "vbr",
        "-cq",
        "20",
        "-b:v",
        "0",
        "-bf",
        "0",
        "-forced-idr",
        "1",
        "-pix_fmt",
        "yuv420p",
      ];
    case "h264_amf":
      return [
        "-c:v",
        "h264_amf",
        "-usage",
        "transcoding",
        "-quality",
        "balanced",
        "-rc",
        "cqp",
        "-qp_i",
        "20",
        "-qp_p",
        "22",
        "-bf",
        "0",
        "-forced_idr",
        "1",
        "-pix_fmt",
        "yuv420p",
      ];
    case "h264_qsv":
      return [
        "-c:v",
        "h264_qsv",
        "-preset",
        "veryfast",
        "-global_quality",
        "22",
        "-bf",
        "0",
        "-pix_fmt",
        "nv12",
      ];
    case "h264_mf":
      // Force hardware MediaFoundation MFT (`-hw_encoding 1`) so CPU-only hosts fall back to libx264
      // instead of Microsoft's slow software MFT. Hardware MFTs require `nv12` input (encoded H.264
      // bitstream remains standard 8-bit 4:2:0 `yuv420p`).
      return [
        "-c:v",
        "h264_mf",
        "-hw_encoding",
        "1",
        "-rate_control",
        "quality",
        "-quality",
        "75",
        "-pix_fmt",
        "nv12",
      ];
    case "h264_videotoolbox": {
      const rawVtQ = Number(process.env.B50_VT_QUALITY);
      const vtQ =
        Number.isFinite(rawVtQ) && rawVtQ >= 1 && rawVtQ <= 100
          ? Math.round(rawVtQ)
          : 65;
      return [
        "-c:v",
        "h264_videotoolbox",
        "-q:v",
        String(vtQ),
        "-realtime",
        "0",
        "-bf",
        "0",
        "-pix_fmt",
        "yuv420p",
        "-allow_sw",
        "1",
      ];
    }
    case "h264_vaapi":
      return ["-c:v", "h264_vaapi", "-qp", "20", "-bf", "0"];
    case "libx264":
    default:
      return [
        "-c:v",
        "libx264",
        "-preset",
        preset,
        "-crf",
        "20",
        "-bf",
        "0",
        "-pix_fmt",
        "yuv420p",
        ...(opts?.ffmpegThreads ? ["-threads", String(opts.ffmpegThreads)] : []),
      ];
  }
}

function testEncoderUsable(encoder: ResolvedVideoEncoder): boolean {
  try {
    execFileSync(
      "ffmpeg",
      [
        "-hide_banner",
        "-loglevel",
        "error",
        "-f",
        "lavfi",
        "-i",
        "color=c=black:s=256x256:d=0.04",
        "-frames:v",
        "1",
        ...buildArgsForResolvedEncoder(encoder),
        "-f",
        "null",
        "-",
      ],
      { stdio: "ignore", timeout: 5000 },
    );
    return true;
  } catch {
    return false;
  }
}

/**
 * Detects the best working H.264 hardware encoder on the current machine (cached per process),
 * gracefully falling back to `libx264`.
 */
export function resolveVideoEncoder(requested?: string | null): ResolvedVideoEncoder {
  const norm = normalizeVideoEncoder(requested);
  if (norm !== "auto") return norm;
  if (cachedAutoEncoder) return cachedAutoEncoder;

  const candidates: ResolvedVideoEncoder[] =
    process.platform === "darwin"
      ? ["h264_videotoolbox", "libx264"]
      : process.platform === "win32"
        ? ["h264_nvenc", "h264_amf", "h264_qsv", "h264_mf", "libx264"]
        : ["h264_nvenc", "h264_vaapi", "h264_qsv", "libx264"];

  for (const enc of candidates) {
    if (enc === "libx264" || testEncoderUsable(enc)) {
      cachedAutoEncoder = enc;
      return enc;
    }
  }
  cachedAutoEncoder = "libx264";
  return "libx264";
}

export const resolveEncoder = resolveVideoEncoder;

/**
 * Builds FFmpeg output video codec arguments for the resolved encoder.
 */
export function buildVideoEncoderArgs(opts: {
  encoder?: string | null;
  preset?: string;
  ffmpegThreads?: number;
}): { encoder: ResolvedVideoEncoder; args: string[] } {
  const encoder = resolveVideoEncoder(opts.encoder);
  return {
    encoder,
    args: buildArgsForResolvedEncoder(encoder, {
      preset: opts.preset,
      ffmpegThreads: opts.ffmpegThreads,
    }),
  };
}
