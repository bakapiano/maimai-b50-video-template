import React from "react";
import {
  Img,
  OffthreadVideo,
  interpolate,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { BrowserFrame, CaptionBar, PhoneFrame, StudioBackdrop } from "../components/Frames";
import { FONT_FAMILY, PALETTE } from "../theme";

export const Act3MobileSync: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const enterOpacity = interpolate(frame, [0, 18], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const fadeOut = interpolate(frame, [575, 600], [1, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  // Phase 1 (0..310): Phone on left + clean feature list on right
  // Phase 2 (310..600): Phone shifts slightly left + Desktop browser slides in on right with "云端已同步"
  const handoffSpring = spring({
    frame: Math.max(0, frame - 310),
    fps,
    config: { damping: 18, stiffness: 110 },
  });

  const phoneX = interpolate(handoffSpring, [0, 1], [340, 130]);
  const bulletsOpacity = interpolate(frame, [295, 325], [1, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const desktopOpacity = interpolate(frame, [315, 345], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const desktopX = interpolate(handoffSpring, [0, 1], [120, 0]);

  const syncBadgeSpring = spring({
    frame: Math.max(0, frame - 360),
    fps,
    config: { damping: 14, stiffness: 150 },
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

      {/* Mobile Phone Frame (inner 376x814 matches 390x844 exact 0.462 aspect -> 0px crop!) */}
      <div
        style={{
          position: "absolute",
          left: phoneX,
          top: 66,
          zIndex: 20,
        }}
      >
        <PhoneFrame width={402} height={842}>
          <OffthreadVideo
            src={staticFile("captures/mobile-editor.mp4")}
            startFrom={30}
            playbackRate={1.35}
            muted
            style={{ width: "100%", height: "100%", objectFit: "contain", background: "#0b0f17" }}
          />
        </PhoneFrame>
      </div>

      {/* Phase 1 Right-Side Feature Highlights */}
      <div
        style={{
          position: "absolute",
          left: 830,
          top: 205,
          width: 780,
          opacity: bulletsOpacity,
          display: "flex",
          flexDirection: "column",
          gap: 24,
          zIndex: 15,
        }}
      >
        <div
          style={{
            alignSelf: "flex-start",
            padding: "14px 30px",
            borderRadius: 20,
            background: "rgba(255, 255, 255, 0.94)",
            border: "1.5px solid rgba(255, 255, 255, 0.98)",
            boxShadow: "0 14px 36px rgba(157, 23, 77, 0.16)",
            fontFamily: FONT_FAMILY,
            fontSize: 44,
            fontWeight: 800,
            color: PALETTE.ink,
            lineHeight: 1.2,
          }}
        >
          手机浏览器直接剪辑
        </div>
        {[
          {
            title: "快捷按钮微调起点与时长",
            desc: "提供 -5 / -1 / +1 / +5 按键，竖屏单手即可精准选段",
          },
          {
            title: "底部唱片栏切歌与触摸拖拽排序",
            desc: "展开播放列表按住左侧手柄即可调整顺序，自动定位当前曲目",
          },
          {
            title: "移动端资源按需加载优化",
            desc: "首屏贴图与音频轻量化处理，流量环境下同样流畅预览",
          },
        ].map((item, idx) => {
          const itemSpring = spring({
            frame: Math.max(0, frame - (18 + idx * 16)),
            fps,
            config: { damping: 18, stiffness: 140 },
          });
          return (
            <div
              key={item.title}
              style={{
                transform: `translateY(${interpolate(itemSpring, [0, 1], [24, 0])}px)`,
                opacity: interpolate(frame, [14 + idx * 16, 30 + idx * 16], [0, 1], {
                  extrapolateLeft: "clamp",
                  extrapolateRight: "clamp",
                }),
                padding: "22px 28px",
                borderRadius: 20,
                background: "rgba(255, 255, 255, 0.90)",
                border: "1px solid rgba(15, 23, 42, 0.08)",
                boxShadow: "0 12px 30px rgba(15, 23, 42, 0.06)",
                display: "flex",
                flexDirection: "column",
                gap: 6,
              }}
            >
              <div
                style={{
                  fontFamily: FONT_FAMILY,
                  fontSize: 27,
                  fontWeight: 700,
                  color: PALETTE.ink,
                }}
              >
                {item.title}
              </div>
              <div
                style={{
                  fontFamily: FONT_FAMILY,
                  fontSize: 21,
                  color: PALETTE.inkMuted,
                }}
              >
                {item.desc}
              </div>
            </div>
          );
        })}
      </div>

      {/* Phase 2 Right-Side Synced Desktop Browser (inner 1120x700 = exact 1.600 aspect -> 0px crop!) */}
      <div
        style={{
          position: "absolute",
          left: 650 + desktopX,
          top: 118,
          opacity: desktopOpacity,
          zIndex: 15,
        }}
      >
        <BrowserFrame width={1120} height={744} url="https://b50.bakapiano.com/">
          <Img
            src={staticFile("captures/desktop-synced.png")}
            style={{ width: "100%", height: "100%", objectFit: "contain", background: "#0b0f17" }}
          />
        </BrowserFrame>

        {/* Floating Sync Pill connecting phone -> desktop */}
        <div
          style={{
            position: "absolute",
            left: -82,
            top: 295,
            transform: `scale(${interpolate(syncBadgeSpring, [0, 1], [0.7, 1])})`,
            opacity: interpolate(frame, [355, 375], [0, 1], {
              extrapolateLeft: "clamp",
              extrapolateRight: "clamp",
            }),
            padding: "14px 24px",
            borderRadius: 999,
            background: "#059669",
            color: "#ffffff",
            fontFamily: FONT_FAMILY,
            fontSize: 22,
            fontWeight: 700,
            boxShadow: "0 14px 36px rgba(5, 150, 105, 0.42)",
            border: "2px solid rgba(255, 255, 255, 0.8)",
          }}
        >
          云端已同步 →
        </div>
      </div>

      {frame < 315 ? (
        <CaptionBar
          text="手机端支持快捷微调起点时长与拖拽排序"
          enterFrame={12}
          dark
          bottom={30}
        />
      ) : (
        <CaptionBar
          text="登录后自动保存云端草稿，手机电脑随时同步"
          enterFrame={320}
          dark
          bottom={30}
        />
      )}
    </div>
  );
};
