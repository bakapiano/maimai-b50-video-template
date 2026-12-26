import React from "react";
import {
  Img,
  OffthreadVideo,
  Sequence,
  interpolate,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { BrowserFrame, CaptionBar, StudioBackdrop } from "../components/Frames";

export const Act1Editing: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const enterSpring = spring({
    frame,
    fps,
    config: { damping: 18, stiffness: 120 },
  });
  const enterY = interpolate(enterSpring, [0, 1], [48, 0]);
  const enterOpacity = interpolate(frame, [0, 20], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  // Crossfade from Onboarding Modal (0..240) to Live Editor Video (240..840)
  const importOpacity = interpolate(frame, [215, 245], [1, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const editorOpacity = interpolate(frame, [215, 245], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  // Keep exact 16:10 (1440x900) viewport uncropped so the full waveform track is 100% visible
  const frameScale = interpolate(frame, [0, 240, 520, 840], [0.98, 1.0, 1.0, 1.0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const fadeOut = interpolate(frame, [815, 840], [1, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  return (
    <div
      style={{
        position: "relative",
        width: "100%",
        height: "100%",
        overflow: "hidden",
        opacity: enterOpacity * fadeOut,
      }}
    >
      <StudioBackdrop variant="light" />

      <div
        style={{
          position: "relative",
          zIndex: 10,
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          paddingBottom: 94,
          transform: `translateY(${enterY}px) scale(${frameScale})`,
        }}
      >
        {/* Inner content = 1360x850 (exact 1.600 aspect ratio matching 1440x900 capture -> 0px crop!) */}
        <BrowserFrame width={1360} height={894} url="https://b50.bakapiano.com/">
          {/* Phase 1A: Onboarding / Import Modal */}
          <div
            style={{
              position: "absolute",
              inset: 0,
              opacity: importOpacity,
            }}
          >
            <Img
              src={staticFile("captures/desktop-import.png")}
              style={{ width: "100%", height: "100%", objectFit: "contain", background: "#0b0f17" }}
            />
          </div>

          {/* Phase 1B: Live Interactive Desktop Editor Recording */}
          <div
            style={{
              position: "absolute",
              inset: 0,
              opacity: editorOpacity,
            }}
          >
            <Sequence from={210} layout="none">
              <OffthreadVideo
                src={staticFile("captures/desktop-editor.mp4")}
                startFrom={150}
                playbackRate={1.55}
                muted
                style={{ width: "100%", height: "100%", objectFit: "contain", background: "#0b0f17" }}
              />
            </Sequence>
          </div>
        </BrowserFrame>
      </div>

      {/* Captions synced to phases */}
      {frame < 245 && (
        <CaptionBar
          text="登录 maimai score hub 同步成绩，也支持离线导入 b50.json"
          enterFrame={14}
          dark
          bottom={24}
        />
      )}
      {frame >= 245 && frame < 550 && (
        <CaptionBar
          text="60fps 实时谱面与打击音预览"
          enterFrame={248}
          dark
          bottom={24}
        />
      )}
      {frame >= 550 && (
        <CaptionBar
          text="拖动波形自由选段，实时编辑评语与片头片尾"
          enterFrame={552}
          dark
          bottom={24}
        />
      )}
    </div>
  );
};
