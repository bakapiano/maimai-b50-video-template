import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdir, unlink, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { createCanvas, loadImage, type Canvas, type Image as NapiImage } from "@napi-rs/canvas";
import {
  MainRenderer,
  TimingTimeline,
  parseSimaiChart,
  type Chart,
  type ChartDifficulty,
} from "../vendor/maimai-chart-engine/src/index";
import { fetchCoverBuffer, fetchMusicAudio, fetchSimaiChart } from "./assets";
import { CHANNELS, SAMPLE_RATE, renderMixedClipAudio } from "./audio";
import {
  buildTransitionKeyframeArgs,
  buildVideoEncoderArgs,
  resolveAudioEncoder,
  supportsFfmpegRoiOverlay,
  type ResolvedVideoEncoder,
  type VideoEncoderId,
} from "./ffmpeg-encoder";
import { ensureFontsLoaded } from "./fonts";
import { selectHighlightWindow, type ClipWindow } from "./highlight";
import { buildClipStaticBackdrop, drawClipForeground } from "./layout";
import { installCanvasShims } from "./shim";
import { loadSkinPack } from "./skin-loader";
import {
  computeActiveButtonLeds,
  computeDynamicStageRoi,
  getCabinetButtonBounds,
  getSkinStageMetrics,
  renderCabinetButtonLeds,
  renderSingleCabinetButtonLed,
  renderStaticClipForeground,
  resolveProgressBarSpec,
  type CabinetButtonBounds,
} from "./skin-renderer";
import type { LoadedSkin, SkinCanvasContext, SkinStageMetrics, SkinSource } from "./skin-types";
import {
  DEFAULT_THEME,
  type B50Entry,
  type B50RenderSettings,
  type B50ThemeConfig,
  type B50User,
} from "./types";

const LED_SPRITE_LEVELS = 8;

interface LedLaneSpriteSet {
  bounds: CabinetButtonBounds;
  sprites: Array<NapiImage | Canvas>;
}

interface LedSpriteBank {
  lanes: LedLaneSpriteSet[];
}

const ledSpriteBankCache = new Map<string, Promise<LedSpriteBank>>();
const mainRendererCache = new Map<string, MainRenderer>();

async function getOrBakeLedSpriteBank(
  loadedSkin: LoadedSkin,
  metrics: SkinStageMetrics,
): Promise<LedSpriteBank | null> {
  const manifest = loadedSkin.manifest;
  if (manifest.layoutPreset !== "maigen" && manifest.layoutPreset !== "scorehub") {
    return null;
  }
  const st = manifest.chartStage;
  const cacheKey = `${manifest.layoutPreset}|${metrics.width}x${metrics.height}|${st.x},${st.y},${st.size}`;
  const existing = ledSpriteBankCache.get(cacheKey);
  if (existing) return existing;

  const bakePromise = (async (): Promise<LedSpriteBank> => {
    const lanes: LedLaneSpriteSet[] = [];
    for (let lane = 0; lane < 8; lane++) {
      const bounds = getCabinetButtonBounds(manifest, metrics, lane);
      const levelPromises: Array<Promise<NapiImage | Canvas>> = [];
      for (let q = 1; q <= LED_SPRITE_LEVELS; q++) {
        const intensity = q / LED_SPRITE_LEVELS;
        const c = createCanvas(bounds.width, bounds.height);
        const ctx = c.getContext("2d");
        ctx.translate(-bounds.x, -bounds.y);
        renderSingleCabinetButtonLed(
          ctx as unknown as SkinCanvasContext,
          metrics,
          loadedSkin,
          lane,
          intensity,
        );
        levelPromises.push(freezeNodeCanvasAsync(c));
      }
      lanes.push({ bounds, sprites: await Promise.all(levelPromises) });
    }
    return { lanes };
  })();

  ledSpriteBankCache.set(cacheKey, bakePromise);
  return bakePromise;
}

async function freezeNodeCanvasAsync(canvas: Canvas): Promise<NapiImage | Canvas> {
  try {
    const img = await loadImage(canvas.encodeSync("png"));
    if (img.width > 0 && img.height > 0) return img;
  } catch {
    // Fallback to raw canvas if PNG freeze fails
  }
  return canvas;
}

function parseHexColorRgb(css: string): { hex: string; r: number; g: number; b: number } | null {
  const s = css.trim();
  const m6 = /^#([0-9a-f]{6})$/i.exec(s);
  if (m6) {
    const v = parseInt(m6[1], 16);
    return { hex: `#${m6[1].toLowerCase()}`, r: (v >> 16) & 255, g: (v >> 8) & 255, b: v & 255 };
  }
  const m3 = /^#([0-9a-f]{3})$/i.exec(s);
  if (m3) {
    const h = m3[1]
      .split("")
      .map((c) => c + c)
      .join("")
      .toLowerCase();
    const v = parseInt(h, 16);
    return { hex: `#${h}`, r: (v >> 16) & 255, g: (v >> 8) & 255, b: v & 255 };
  }
  return null;
}

function patchRoiIntoFullFrame(
  roiRgba: Buffer,
  fullFrameRgba: Buffer,
  fullWidth: number,
  roiX: number,
  roiY: number,
  roiWidth: number,
  roiHeight: number,
): void {
  const fullStride = fullWidth * 4;
  const roiStride = roiWidth * 4;
  const dstXOff = roiX * 4;
  for (let row = 0; row < roiHeight; row++) {
    const srcStart = row * roiStride;
    const dstStart = (roiY + row) * fullStride + dstXOff;
    roiRgba.copy(fullFrameRgba, dstStart, srcStart, srcStart + roiStride);
  }
}

function paintProgressFillIntoRgba(
  fullFrameRgba: Buffer,
  fullWidth: number,
  x: number,
  y: number,
  fillW: number,
  height: number,
  r: number,
  g: number,
  b: number,
): void {
  if (fillW <= 0 || height <= 0) return;
  const fullStride = fullWidth * 4;
  const maxW = Math.min(fillW, fullWidth - x);
  for (let row = 0; row < height; row++) {
    let off = (y + row) * fullStride + x * 4;
    for (let col = 0; col < maxW; col++) {
      fullFrameRgba[off] = r;
      fullFrameRgba[off + 1] = g;
      fullFrameRgba[off + 2] = b;
      fullFrameRgba[off + 3] = 255;
      off += 4;
    }
  }
}

export interface RenderClipResult {
  outputPath: string;
  usedChart: boolean;
  usedMusic: boolean;
  clipDurationSec: number;
  frames: number;
  elapsedMs: number;
  fpsAchieved: number;
  musicStartSec: number;
  encoder: ResolvedVideoEncoder;
  skinId: string;
}

export async function renderSingleClip(opts: {
  assetRoot: string;
  entry: B50Entry;
  user: B50User;
  settings: B50RenderSettings;
  theme?: B50ThemeConfig;
  skin?: SkinSource;
  loadedSkin?: LoadedSkin;
  orderIndex: number;
  totalCount: number;
  outputPath: string;
  preset?: string;
  encoder?: VideoEncoderId | string;
  hwaccel?: string;
  ffmpegThreads?: number;
}): Promise<RenderClipResult> {
  const t0 = Date.now();
  installCanvasShims(opts.assetRoot);
  ensureFontsLoaded();

  const { width, height, fps } = opts.settings;
  const clipDurationSec =
    typeof opts.entry.clipDurationSec === "number" && opts.entry.clipDurationSec > 1
      ? opts.entry.clipDurationSec
      : opts.settings.clipDurationSec;
  const hiSpeed =
    typeof opts.entry.hiSpeed === "number" && opts.entry.hiSpeed > 0
      ? opts.entry.hiSpeed
      : opts.settings.hiSpeed;
  const theme = { ...DEFAULT_THEME, ...(opts.theme ?? {}) };

  await mkdir(dirname(opts.outputPath), { recursive: true });

  // 1. Fetch chart, music, cover, and skin pack concurrently
  const [simaiText, musicPath, coverBuf, loadedSkin] = await Promise.all([
    fetchSimaiChart(opts.entry.lxnsChartId),
    fetchMusicAudio(opts.entry.lxnsMusicId),
    fetchCoverBuffer(opts.entry),
    opts.loadedSkin
      ? Promise.resolve(opts.loadedSkin)
      : loadSkinPack({ assetRoot: opts.assetRoot, skin: opts.skin, theme }),
  ]);

  // 2. Parse simai chart (chartIndex 0..4 => Simai ChartDifficulty 2..6)
  let chart: Chart | null = null;
  if (simaiText) {
    const simaiDiff = (opts.entry.chartIndex + 2) as ChartDifficulty;
    try {
      chart = parseSimaiChart(simaiText, simaiDiff);
    } catch (err) {
      console.warn(
        `[Chart] Failed to parse simai for ${opts.entry.title} (id=${opts.entry.lxnsChartId}, diff=${simaiDiff}): ${(err as Error).message}`,
      );
    }
  }

  // 3. Pick highlight climax window (using exact Lxns leadInMs / firstMs / musicOffsetMs math)
  const musicOffsetMs = opts.settings.musicOffsetMs ?? 0;
  const clipWindow: ClipWindow = chart
    ? selectHighlightWindow(chart, clipDurationSec, opts.entry.clipStartSec, musicOffsetMs)
    : {
        startChartMs: 0,
        endChartMs: clipDurationSec * 1000,
        musicStartSec: opts.entry.clipStartSec ?? 30,
        leadInMs: 0,
        firstMs: 0,
        musicOffsetMs,
      };

  // 4. Mix audio (original music + hit sounds) to temp PCM file
  const tempPcmPath = join(dirname(opts.outputPath), `.tmp_${opts.orderIndex}_${process.pid}_${Date.now()}.pcm`);
  await renderMixedClipAudio({
    assetRoot: opts.assetRoot,
    musicPath,
    chart,
    window: clipWindow,
    durationSec: clipDurationSec,
    musicVolume: opts.settings.musicVolume,
    sfxVolume: opts.settings.sfxVolume,
    fadeSec: opts.settings.audioFadeSec,
    soundOffsetMs: opts.settings.soundOffsetMs ?? 0,
    outputPcmPath: tempPcmPath,
  });

  // 5. Render static backdrop + right score card + comment box once via Skin Pack v1
  const { canvas: bgCanvas, metrics } = await buildClipStaticBackdrop(
    opts.entry,
    opts.user,
    opts.orderIndex,
    opts.totalCount,
    coverBuf,
    width,
    height,
    theme,
    loadedSkin,
  );
  const fullStageMetrics = getSkinStageMetrics(
    loadedSkin.manifest,
    width,
    height,
    opts.entry.section,
    theme,
  );

  // 6. Compute Round 1 Dynamic Stage ROI + Round 2 Direct-Render Canvas & Frozen Static Sprites
  const totalFrames = Math.round(clipDurationSec * fps);
  const roi = computeDynamicStageRoi(loadedSkin.manifest, fullStageMetrics, loadedSkin.assets);
  const pbSpec = resolveProgressBarSpec(loadedSkin.manifest, fullStageMetrics, theme);
  const pbRgb = pbSpec.enabled ? parseHexColorRgb(pbSpec.color) : null;
  const pbEvenH = pbSpec.height >= 2 ? pbSpec.height & ~1 : 2;
  const pbEvenY = Math.min(height - pbEvenH, pbSpec.y & ~1);

  const roiAreaRatio = (roi.width * roi.height) / Math.max(1, width * height);
  const useRoi =
    roiAreaRatio <= 0.85 &&
    roi.width >= 64 &&
    roi.height >= 64 &&
    (!pbSpec.enabled || pbRgb !== null);

  const canUseFfmpegOverlay =
    useRoi &&
    supportsFfmpegRoiOverlay() &&
    (!pbSpec.enabled || (pbSpec.x === 0 && pbRgb !== null));

  const { encoder: resolvedEncoder, args: videoEncoderArgs } = buildVideoEncoderArgs({
    encoder: opts.encoder ?? opts.hwaccel,
    preset: opts.preset ?? "veryfast",
    ffmpegThreads: opts.ffmpegThreads,
  });

  const stageClipR = metrics.chartSize * 0.495;
  const stageRingWidth = (loadedSkin.manifest.chartStage.ringWidth ?? 3) * fullStageMetrics.scaleX;

  let tempBgRgbaPath: string | null = null;
  let roiCanvas: Canvas | null = null;
  let roiCtx: ReturnType<Canvas["getContext"]> | null = null;
  let roiStaticBgImg: NapiImage | Canvas | null = null;
  let roiCornerMaskImg: NapiImage | Canvas | null = null;
  let roiStaticFgImg: NapiImage | Canvas | null = null;
  let hasStaticFg = false;
  let fullFrameRgba: Buffer | null = null;
  let frameCanvas: Canvas | null = null;
  let frameCtx: ReturnType<Canvas["getContext"]> | null = null;
  let bgCanvasImg: NapiImage | Canvas | null = null;
  let fullCornerMaskImg: NapiImage | Canvas | null = null;

  if (useRoi) {
    const bgCtx = bgCanvas.getContext("2d");
    // Bake progress-bar track background ONCE onto bgCanvas before slicing ROI
    if (pbSpec.enabled) {
      bgCtx.fillStyle = pbSpec.bgColor;
      bgCtx.fillRect(pbSpec.x, pbEvenY, pbSpec.width, pbEvenH);
    }

    // Slice clean static ROI backdrop BEFORE folding frame_overlay.png onto bgCanvas
    const roiStaticBg = createCanvas(roi.width, roi.height);
    const roiBgCtx = roiStaticBg.getContext("2d");
    roiBgCtx.drawImage(
      bgCanvas,
      roi.x,
      roi.y,
      roi.width,
      roi.height,
      0,
      0,
      roi.width,
      roi.height,
    );
    roiStaticBgImg = await freezeNodeCanvasAsync(roiStaticBg);

    // Fold static full-frame overlayImage (if any) onto outside-ROI bgCanvas ONCE
    if (loadedSkin.assets?.overlayImage) {
      bgCtx.drawImage(
        loadedSkin.assets.overlayImage as unknown as Parameters<typeof bgCtx.drawImage>[0],
        0,
        0,
        width,
        height,
      );
    }

    // Pre-bake static image foreground overlays inside ROI ONLY when stageBezelImage or overlayImage exists
    if (loadedSkin.assets?.stageBezelImage || loadedSkin.assets?.overlayImage) {
      const roiStaticFg = createCanvas(roi.width, roi.height);
      const roiFgCtx = roiStaticFg.getContext("2d");
      roiFgCtx.save();
      roiFgCtx.translate(-roi.x, -roi.y);
      hasStaticFg = renderStaticClipForeground(roiFgCtx as unknown as SkinCanvasContext, {
        manifest: loadedSkin.manifest,
        assets: loadedSkin.assets,
        width,
        height,
        section: opts.entry.section,
        theme,
        drawStageRing: Boolean(chart),
      });
      roiFgCtx.restore();
      if (hasStaticFg) {
        roiStaticFgImg = await freezeNodeCanvasAsync(roiStaticFg);
      }
    }

    // Pre-bake 664x664 circular corner cutout mask (+ inline 2px stage ring) so MainRenderer
    // can draw directly onto roiCanvas without a separate chartCanvas or per-frame arc+clip!
    if (chart && (metrics.clipCircle || (!hasStaticFg && stageRingWidth > 0))) {
      const cornerMask = createCanvas(metrics.chartSize, metrics.chartSize);
      const cmCtx = cornerMask.getContext("2d");
      if (metrics.clipCircle) {
        cmCtx.drawImage(
          roiStaticBg,
          metrics.chartX - roi.x,
          metrics.chartY - roi.y,
          metrics.chartSize,
          metrics.chartSize,
          0,
          0,
          metrics.chartSize,
          metrics.chartSize,
        );
        cmCtx.globalCompositeOperation = "destination-out";
        cmCtx.beginPath();
        cmCtx.arc(metrics.chartSize / 2, metrics.chartSize / 2, stageClipR, 0, Math.PI * 2);
        cmCtx.fill();
        cmCtx.globalCompositeOperation = "source-over";
      }
      if (!hasStaticFg && stageRingWidth > 0) {
        cmCtx.beginPath();
        if (metrics.clipCircle) {
          cmCtx.arc(metrics.chartSize / 2, metrics.chartSize / 2, stageClipR, 0, Math.PI * 2);
        } else {
          cmCtx.rect(0, 0, metrics.chartSize, metrics.chartSize);
        }
        cmCtx.lineWidth = stageRingWidth;
        cmCtx.strokeStyle = fullStageMetrics.stageRingColor;
        cmCtx.stroke();
      }
      roiCornerMaskImg = await freezeNodeCanvasAsync(cornerMask);
    }

    roiCanvas = createCanvas(roi.width, roi.height);
    roiCtx = roiCanvas.getContext("2d");

    if (canUseFfmpegOverlay) {
      tempBgRgbaPath = join(
        dirname(opts.outputPath),
        `.tmp_bg_${opts.orderIndex}_${process.pid}_${Date.now()}.rgba`,
      );
      await writeFile(tempBgRgbaPath, bgCanvas.data());
    } else {
      // Slim FFmpeg fallback (no `overlay` filter): keep full RGBA buffer in RAM and patch ROI rows
      fullFrameRgba = Buffer.from(bgCanvas.data());
    }
  } else {
    frameCanvas = createCanvas(width, height);
    frameCtx = frameCanvas.getContext("2d");
    bgCanvasImg = await freezeNodeCanvasAsync(bgCanvas);
    if (chart && metrics.clipCircle) {
      const cornerMask = createCanvas(metrics.chartSize, metrics.chartSize);
      const cmCtx = cornerMask.getContext("2d");
      cmCtx.drawImage(
        bgCanvas,
        metrics.chartX,
        metrics.chartY,
        metrics.chartSize,
        metrics.chartSize,
        0,
        0,
        metrics.chartSize,
        metrics.chartSize,
      );
      cmCtx.globalCompositeOperation = "destination-out";
      cmCtx.beginPath();
      cmCtx.arc(metrics.chartSize / 2, metrics.chartSize / 2, stageClipR, 0, Math.PI * 2);
      cmCtx.fill();
      fullCornerMaskImg = await freezeNodeCanvasAsync(cornerMask);
    }
  }

  // 7. Setup MainRenderer rendering DIRECTLY onto the target canvas (zero chartCanvas snapshot!)
  //    + warm process-cached frozen 3D1 LED sprite bank in parallel
  let renderer: MainRenderer | null = null;
  let timeline: TimingTimeline | null = null;
  const directTargetCtx = useRoi ? roiCtx : frameCtx;
  const ledBankPromise = chart ? getOrBakeLedSpriteBank(loadedSkin, fullStageMetrics) : Promise.resolve(null);

  if (chart && directTargetCtx) {
    const sensorImagePath = join(opts.assetRoot, "assets", "chart", "sensor.webp");
    const externalCircleMask = Boolean(
      metrics.clipCircle && (useRoi ? roiCornerMaskImg : fullCornerMaskImg),
    );
    const directCanvasProxy = {
      width: metrics.chartSize,
      height: metrics.chartSize,
      getContext: () => directTargetCtx,
    };
    const rendererKey = `${metrics.chartSize}|${sensorImagePath}`;
    const cachedRenderer = mainRendererCache.get(rendererKey);
    if (cachedRenderer) {
      renderer = cachedRenderer;
      renderer.rebindTarget(
        directCanvasProxy as unknown as HTMLCanvasElement,
        directTargetCtx as unknown as CanvasRenderingContext2D,
        { directTrackRender: true, externalCircleMask },
      );
    } else {
      renderer = new MainRenderer(directCanvasProxy as unknown as HTMLCanvasElement, {
        sensorImagePath,
        showStatistics: false,
        directTrackRender: true,
        externalCircleMask,
      });
      renderer.resizeToSize(metrics.chartSize, 1);
      await renderer.waitForAssetsReady();
      mainRendererCache.set(rendererKey, renderer);
    }
    renderer.setHiSpeed(hiSpeed);
    renderer.setAlwaysKeepHiSpeed(false);
    renderer.setSlideDelay(0);
    renderer.setPlaybackSpeed(1);
    renderer.setSlideRotation(true);
    renderer.setMirrorMode(opts.settings.mirrorMode ?? "none");
    renderer.setJudgmentLineDesign("sensor");
    renderer.setPinkSlideStart(opts.settings.pinkSlideStart ?? false);
    renderer.setHighlightExNotes(opts.settings.highlightExNotes ?? true);
    renderer.setNormalColorBreakSlide(false);
    renderer.setShowFireworks(opts.settings.showFireworks ?? true);
    renderer.setShowHitEffect(opts.settings.showHitEffect ?? true);
    timeline = new TimingTimeline(chart.bpm, chart.bpmEvents);
  }
  const ledSpriteBank = await ledBankPromise;

  // 8. Spawn FFmpeg receiving either ROI RGBA stream + static backdrop overlay, or full-frame RGBA
  const transitionKeyframeArgs = buildTransitionKeyframeArgs(
    clipDurationSec,
    opts.settings.transitionDurationSec,
  );
  const audioEncoder = resolveAudioEncoder();
  let ffmpegArgs: string[];
  if (canUseFfmpegOverlay && tempBgRgbaPath) {
    const denom = Math.max(1, totalFrames - 1);
    const filterComplex =
      pbSpec.enabled && pbRgb
        ? `[0:v]format=yuv420p,loop=loop=-1:size=1:start=0[bg];[1:v]format=yuv420p[roi];[bg][roi]overlay=x=${roi.x}:y=${roi.y}:shortest=1[v1];color=c=${pbRgb.hex}:s=${pbSpec.width}x${pbEvenH}:r=${fps},format=yuv420p[pb];[v1][pb]overlay=x=-${pbSpec.width}+round(${pbSpec.width}*min(1\\,n/${denom})):y=${pbEvenY}:shortest=1[vout]`
        : `[0:v]format=yuv420p,loop=loop=-1:size=1:start=0[bg];[1:v]format=yuv420p[roi];[bg][roi]overlay=x=${roi.x}:y=${roi.y}:shortest=1[vout]`;

    ffmpegArgs = [
      "-y",
      "-hide_banner",
      "-loglevel",
      "error",
      "-f",
      "rawvideo",
      "-pix_fmt",
      "rgba",
      "-s",
      `${width}x${height}`,
      "-r",
      String(fps),
      "-i",
      tempBgRgbaPath,
      "-f",
      "rawvideo",
      "-pix_fmt",
      "rgba",
      "-s",
      `${roi.width}x${roi.height}`,
      "-r",
      String(fps),
      "-i",
      "pipe:0",
      "-f",
      "f32le",
      "-ar",
      String(SAMPLE_RATE),
      "-ac",
      String(CHANNELS),
      "-i",
      tempPcmPath,
      "-filter_complex",
      filterComplex,
      "-sws_flags",
      "fast_bilinear",
      "-map",
      "[vout]",
      "-map",
      "2:a:0",
      ...videoEncoderArgs,
      ...transitionKeyframeArgs,
      "-c:a",
      audioEncoder,
      "-b:a",
      "192k",
      "-movflags",
      "+faststart",
      "-shortest",
      opts.outputPath,
    ];
  } else {
    ffmpegArgs = [
      "-y",
      "-hide_banner",
      "-loglevel",
      "error",
      "-f",
      "rawvideo",
      "-pix_fmt",
      "rgba",
      "-s",
      `${width}x${height}`,
      "-r",
      String(fps),
      "-i",
      "pipe:0",
      "-f",
      "f32le",
      "-ar",
      String(SAMPLE_RATE),
      "-ac",
      String(CHANNELS),
      "-i",
      tempPcmPath,
      ...videoEncoderArgs,
      ...transitionKeyframeArgs,
      "-c:a",
      audioEncoder,
      "-b:a",
      "192k",
      "-movflags",
      "+faststart",
      "-shortest",
      opts.outputPath,
    ];
  }

  const ffmpeg = spawn("ffmpeg", ffmpegArgs, { stdio: ["pipe", "ignore", "pipe"] });
  const stderrChunks: Buffer[] = [];
  ffmpeg.stderr.on("data", (d: Buffer) => stderrChunks.push(d));

  const exitPromise = new Promise<void>((resolve, reject) => {
    ffmpeg.on("error", reject);
    ffmpeg.on("close", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`ffmpeg exited ${code}: ${Buffer.concat(stderrChunks).toString("utf8")}`));
    });
  });

  // 9. Frame rendering loop (dirty-rect ROI restore + frozen LED sprites + 1-frame write pipelining)
  const mirrorMode = opts.settings.mirrorMode ?? "none";
  let pendingDrain: Promise<void> | null = null;

  try {
    if (useRoi && roiCanvas && roiCtx && roiStaticBgImg) {
      const roiChartX = metrics.chartX - roi.x;
      const roiChartY = metrics.chartY - roi.y;

      // Paint full static ROI backdrop ONCE; per-frame loop restores only dirty LED lane rects!
      roiCtx.drawImage(roiStaticBgImg, 0, 0);
      const prevLaneLit = [false, false, false, false, false, false, false, false];
      const useDirtyRectRestore = Boolean(chart) && (!hasStaticFg || !roiStaticFgImg);

      for (let f = 0; f < totalFrames; f++) {
        // Yield before rendering only if the previous frame's pipe write hasn't drained yet
        if (pendingDrain) {
          await pendingDrain;
          pendingDrain = null;
        }

        if (!useDirtyRectRestore) {
          roiCtx.drawImage(roiStaticBgImg, 0, 0);
        } else if (ledSpriteBank) {
          for (let i = 0; i < 8; i++) {
            if (!prevLaneLit[i]) continue;
            const b = ledSpriteBank.lanes[i].bounds;
            const sx = Math.max(0, b.x - roi.x);
            const sy = Math.max(0, b.y - roi.y);
            const sw = Math.min(roi.width, b.x + b.width - roi.x) - sx;
            const sh = Math.min(roi.height, b.y + b.height - roi.y) - sy;
            if (sw > 0 && sh > 0) {
              roiCtx.drawImage(roiStaticBgImg, sx, sy, sw, sh, sx, sy, sw, sh);
            }
            prevLaneLit[i] = false;
          }
        } else {
          roiCtx.drawImage(roiStaticBgImg, 0, 0);
        }

        if (chart && renderer && timeline) {
          const currentMs = clipWindow.startChartMs + (f * 1000) / fps;
          const currentBeats = timeline.beatFromMs(currentMs);

          // Direct-render MainRenderer onto roiCanvas inside zero-cost integer rect scissor
          roiCtx.save();
          roiCtx.beginPath();
          roiCtx.rect(roiChartX, roiChartY, metrics.chartSize, metrics.chartSize);
          roiCtx.clip();
          roiCtx.translate(roiChartX, roiChartY);
          renderer.renderFrame(chart, currentBeats, 4);
          roiCtx.restore();

          // Clean anti-aliased circular corner cutout + 2px stage ring (frozen immutable Image, 0.22ms)
          if (roiCornerMaskImg) {
            roiCtx.drawImage(roiCornerMaskImg, roiChartX, roiChartY);
          }

          // Synchronized warm yellow 8-button arcade LEDs via pre-baked frozen SkImage sprite bank
          const leds = computeActiveButtonLeds(chart, currentMs, mirrorMode);
          if (ledSpriteBank) {
            for (let i = 0; i < 8; i++) {
              const raw = leds[i];
              if (raw <= 0.005) continue;
              const k = raw > 1 ? 1 : raw;
              const q = Math.max(0, Math.min(LED_SPRITE_LEVELS - 1, Math.round(k * LED_SPRITE_LEVELS) - 1));
              const laneSet = ledSpriteBank.lanes[i];
              roiCtx.drawImage(laneSet.sprites[q], laneSet.bounds.x - roi.x, laneSet.bounds.y - roi.y);
              prevLaneLit[i] = true;
            }
          } else if (
            leds[0] > 0.005 ||
            leds[1] > 0.005 ||
            leds[2] > 0.005 ||
            leds[3] > 0.005 ||
            leds[4] > 0.005 ||
            leds[5] > 0.005 ||
            leds[6] > 0.005 ||
            leds[7] > 0.005
          ) {
            roiCtx.save();
            roiCtx.translate(-roi.x, -roi.y);
            renderCabinetButtonLeds(
              roiCtx as unknown as SkinCanvasContext,
              fullStageMetrics,
              loadedSkin,
              leds,
            );
            roiCtx.restore();
          }
        }

        if (hasStaticFg && roiStaticFgImg) {
          roiCtx.drawImage(roiStaticFgImg, 0, 0);
        }

        const roiRgba = roiCanvas.data();
        if (canUseFfmpegOverlay) {
          if (!ffmpeg.stdin.write(roiRgba)) {
            pendingDrain = once(ffmpeg.stdin, "drain").then(() => undefined);
          }
        } else if (fullFrameRgba) {
          patchRoiIntoFullFrame(roiRgba, fullFrameRgba, width, roi.x, roi.y, roi.width, roi.height);
          if (pbSpec.enabled && pbRgb) {
            const progress = f / Math.max(1, totalFrames - 1);
            const fillW = Math.round(pbSpec.width * progress);
            paintProgressFillIntoRgba(
              fullFrameRgba,
              width,
              pbSpec.x,
              pbEvenY,
              fillW,
              pbEvenH,
              pbRgb.r,
              pbRgb.g,
              pbRgb.b,
            );
          }
          if (!ffmpeg.stdin.write(fullFrameRgba)) {
            await once(ffmpeg.stdin, "drain");
          }
        }
      }
      if (pendingDrain) {
        await pendingDrain;
        pendingDrain = null;
      }
    } else if (frameCanvas && frameCtx && bgCanvasImg) {
      // Full-frame fallback for custom skins with ROI > 85% or non-hex progress bar
      for (let f = 0; f < totalFrames; f++) {
        const progress = f / Math.max(1, totalFrames - 1);
        frameCtx.drawImage(bgCanvasImg, 0, 0);

        if (chart && renderer && timeline) {
          const currentMs = clipWindow.startChartMs + (f * 1000) / fps;
          const currentBeats = timeline.beatFromMs(currentMs);

          frameCtx.save();
          frameCtx.beginPath();
          frameCtx.rect(metrics.chartX, metrics.chartY, metrics.chartSize, metrics.chartSize);
          frameCtx.clip();
          frameCtx.translate(metrics.chartX, metrics.chartY);
          renderer.renderFrame(chart, currentBeats, 4);
          frameCtx.restore();

          if (fullCornerMaskImg) {
            frameCtx.drawImage(fullCornerMaskImg, metrics.chartX, metrics.chartY);
          }

          const leds = computeActiveButtonLeds(chart, currentMs, mirrorMode);
          renderCabinetButtonLeds(frameCtx as unknown as SkinCanvasContext, metrics, loadedSkin, leds);
        }

        drawClipForeground(frameCtx, {
          width,
          height,
          progress,
          section: opts.entry.section,
          theme,
          skin: loadedSkin,
          drawStageRing: Boolean(chart),
        });

        const rawRgba = frameCanvas.data();
        if (!ffmpeg.stdin.write(rawRgba)) {
          await once(ffmpeg.stdin, "drain");
        }
      }
    }

    ffmpeg.stdin.end();
    await exitPromise;
  } finally {
    await unlink(tempPcmPath).catch(() => {});
    if (tempBgRgbaPath) {
      await unlink(tempBgRgbaPath).catch(() => {});
    }
  }

  const elapsedMs = Date.now() - t0;
  return {
    outputPath: opts.outputPath,
    usedChart: Boolean(chart),
    usedMusic: Boolean(musicPath),
    clipDurationSec,
    frames: totalFrames,
    elapsedMs,
    fpsAchieved: Number(((totalFrames / elapsedMs) * 1000).toFixed(1)),
    musicStartSec: Number(clipWindow.musicStartSec.toFixed(2)),
    encoder: resolvedEncoder,
    skinId: loadedSkin.manifest.id,
  };
}
