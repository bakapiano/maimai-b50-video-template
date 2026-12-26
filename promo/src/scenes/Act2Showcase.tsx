import React from "react";
import {
  OffthreadVideo,
  Sequence,
  interpolate,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { CaptionBar } from "../components/Frames";
import { FONT_FAMILY, PALETTE } from "../theme";

// Act 2 = 1020 frames (17.0s):
//   0..360    (6.00s): Real OP card (4.0s) + 0.6s crossfade + Zitronectar intro (op-crossfade-demo.mp4)
//   360..560  (3.33s): maigen-prism  (Zitronectar, aligned frame 156..356)
//   560..760  (3.33s): maigen-circle (Zitronectar, aligned frame 356..556)
//   760..1020 (4.33s): scorehub-card (Zitronectar, aligned frame 556..816 < 840!) + custom .zip skin callout
// Exact math: op-crossfade-demo has 4.0s OP + 0.6s overlap -> Song starts at 3.4s = frame 204.
// At Act2 frame 360 (6.0s), Song is at 6.0 - 3.4 = 2.6s = frame 156!
const SONG_ALIGN_BASE = 156;

const SkinBadge: React.FC<{ label: string; color: string; enterFrame: number }> = ({
  label,
  color,
  enterFrame,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const local = Math.max(0, frame - enterFrame);
  const s = spring({ frame: local, fps, config: { damping: 16, stiffness: 180 } });
  const x = interpolate(s, [0, 1], [-24, 0]);
  const opacity = interpolate(local, [0, 8], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  return (
    <div
      style={{
        position: "absolute",
        top: 34,
        left: 38,
        zIndex: 40,
        transform: `translateX(${x}px)`,
        opacity,
        display: "flex",
        alignItems: "center",
        gap: 12,
        padding: "12px 24px",
        borderRadius: 14,
        background: "rgba(11, 16, 32, 0.84)",
        backdropFilter: "blur(12px)",
        border: `1.5px solid ${color}`,
        boxShadow: "0 14px 34px rgba(0,0,0,0.38)",
      }}
    >
      <div
        style={{
          width: 12,
          height: 12,
          borderRadius: 99,
          background: color,
          boxShadow: `0 0 12px ${color}`,
        }}
      />
      <span
        style={{
          fontFamily: FONT_FAMILY,
          fontSize: 25,
          fontWeight: 700,
          color: PALETTE.inkLight,
        }}
      >
        {label}
      </span>
    </div>
  );
};

export const Act2Showcase: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const fadeIn = interpolate(frame, [0, 18], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const fadeOut = interpolate(frame, [990, 1020], [1, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  // Audio volume curve: smooth fade-in at 0, full through showcase, smooth fade-out at 980..1020
  const audioVol = (f: number) =>
    interpolate(f, [0, 20, 975, 1020], [0, 1, 1, 0], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    });

  // Custom .zip skin callout card at frame 840..1005
  const zipLocal = Math.max(0, frame - 840);
  const zipSpring = spring({ frame: zipLocal, fps, config: { damping: 16, stiffness: 150 } });
  const zipX = interpolate(zipSpring, [0, 1], [60, 0]);
  const zipOpacity = interpolate(frame, [840, 858, 985, 1010], [0, 1, 1, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  return (
    <div
      style={{
        position: "relative",
        width: "100%",
        height: "100%",
        background: "#000000",
        overflow: "hidden",
        opacity: fadeIn * fadeOut,
      }}
    >
      {/* Part 2A: Real OP + 0.6s Crossfade + Song Intro (0..360) */}
      <Sequence from={0} durationInFrames={360}>
        <OffthreadVideo
          src={staticFile("clips/op-crossfade-demo.mp4")}
          volume={(f) => audioVol(f)}
          style={{ width: "100%", height: "100%", objectFit: "cover" }}
        />
      </Sequence>

      {/* Part 2B: Frame-Synced 3-Skin Cut on Zitronectar */}
      <Sequence from={360} durationInFrames={200}>
        <OffthreadVideo
          src={staticFile("clips/zitronectar-prism.mp4")}
          startFrom={SONG_ALIGN_BASE}
          volume={(f) => audioVol(360 + f)}
          style={{ width: "100%", height: "100%", objectFit: "cover" }}
        />
      </Sequence>

      <Sequence from={560} durationInFrames={200}>
        <OffthreadVideo
          src={staticFile("clips/zitronectar-circle.mp4")}
          startFrom={SONG_ALIGN_BASE + 200}
          volume={(f) => audioVol(560 + f)}
          style={{ width: "100%", height: "100%", objectFit: "cover" }}
        />
      </Sequence>

      <Sequence from={760} durationInFrames={260}>
        <OffthreadVideo
          src={staticFile("clips/zitronectar-scorehub.mp4")}
          startFrom={SONG_ALIGN_BASE + 400}
          volume={(f) => audioVol(760 + f)}
          style={{ width: "100%", height: "100%", objectFit: "cover" }}
        />
      </Sequence>

      {/* Top-Left Live Skin Indicator */}
      {frame < 360 && (
        <SkinBadge label="真实渲染成片  1080p 60fps" color="#38bdf8" enterFrame={12} />
      )}
      {frame >= 360 && frame < 560 && (
        <SkinBadge label="maimai PRiSM 风格" color="#60a5fa" enterFrame={360} />
      )}
      {frame >= 560 && frame < 760 && (
        <SkinBadge label="maimai CiRCLE 风格" color="#f472b6" enterFrame={560} />
      )}
      {frame >= 760 && (
        <SkinBadge label="maimai score hub 网站风格" color="#34d399" enterFrame={760} />
      )}

      {/* Custom .zip skin pack floating badge */}
      {frame >= 840 && (
        <div
          style={{
            position: "absolute",
            top: 34,
            right: 38,
            zIndex: 45,
            transform: `translateX(${zipX}px)`,
            opacity: zipOpacity,
            padding: "16px 26px",
            borderRadius: 16,
            background: "rgba(15, 23, 42, 0.88)",
            backdropFilter: "blur(14px)",
            border: "1.5px solid rgba(56, 189, 248, 0.55)",
            boxShadow: "0 18px 42px rgba(0, 0, 0, 0.45)",
            display: "flex",
            flexDirection: "column",
            gap: 4,
          }}
        >
          <div
            style={{
              fontFamily: FONT_FAMILY,
              fontSize: 24,
              fontWeight: 700,
              color: "#f8fafc",
            }}
          >
            支持拖入自定义 .zip 皮肤包
          </div>
          <div
            style={{
              fontFamily: FONT_FAMILY,
              fontSize: 18,
              color: "#cbd5e1",
            }}
          >
            可自由替换背景、卡片、字体与片头片尾配乐
          </div>
        </div>
      )}

      {/* Bottom Captions */}
      {frame >= 18 && frame < 345 && (
        <CaptionBar
          text="自带片头片尾配乐，支持 0.6 秒音画淡入淡出转场"
          enterFrame={18}
          dark
          bottom={34}
        />
      )}
      {frame >= 366 && frame < 990 && (
        <CaptionBar
          text="内置 PRiSM / CiRCLE / score hub 三套皮肤，同帧实拍切换"
          enterFrame={366}
          dark
          bottom={34}
        />
      )}
    </div>
  );
};
