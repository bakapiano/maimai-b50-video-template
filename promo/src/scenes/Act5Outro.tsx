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
import { StudioBackdrop } from "../components/Frames";
import { FONT_FAMILY, MONO_FONT, PALETTE } from "../theme";

// Act 5 = 660 frames (11s):
//   0..300   (5.0s): Dedicated 特别鸣谢 page (Lxns-Network + mai-gen-videob50) on CiRCLE bg
//   300..540 (4.0s): Project Links & Ending Card on CiRCLE bg
//   540..660 (2.0s): Real ED Circle slide seamless transition & fade out
export const Act5Outro: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const creditsOpacity = interpolate(frame, [0, 18, 280, 305], [0, 1, 1, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const ctaOpacity = interpolate(frame, [295, 320, 520, 550], [0, 1, 1, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const edOpacity = interpolate(frame, [535, 560, 635, 660], [0, 1, 1, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const c1Spring = spring({
    frame: Math.max(0, frame - 14),
    fps,
    config: { damping: 18, stiffness: 130 },
  });
  const c2Spring = spring({
    frame: Math.max(0, frame - 32),
    fps,
    config: { damping: 18, stiffness: 130 },
  });
  const ctaSpring = spring({
    frame: Math.max(0, frame - 305),
    fps,
    config: { damping: 18, stiffness: 130 },
  });

  return (
    <div style={{ position: "relative", width: "100%", height: "100%", background: "#000000" }}>
      <StudioBackdrop variant={frame < 300 ? "soft" : "vivid"} />

      {/* 5A: Dedicated 特别鸣谢 Page (0..305) */}
      {frame < 310 && (
        <div
          style={{
            position: "absolute",
            inset: 0,
            zIndex: 10,
            opacity: creditsOpacity,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            padding: "0 120px",
            gap: 28,
          }}
        >
          <div
            style={{
              padding: "16px 46px",
              borderRadius: 24,
              background: "rgba(255, 255, 255, 0.94)",
              border: "2px solid rgba(255, 255, 255, 0.98)",
              boxShadow: "0 16px 40px rgba(157, 23, 77, 0.18)",
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              gap: 6,
            }}
          >
            <div
              style={{
                fontFamily: FONT_FAMILY,
                fontSize: 48,
                fontWeight: 800,
                color: PALETTE.ink,
              }}
            >
              特别鸣谢
            </div>
            <div
              style={{
                fontFamily: FONT_FAMILY,
                fontSize: 22,
                fontWeight: 500,
                color: PALETTE.inkMuted,
              }}
            >
              本项目离不开以下开源社区项目与资源支持
            </div>
          </div>

          <div
            style={{
              width: "100%",
              maxWidth: 1440,
              display: "flex",
              flexDirection: "column",
              gap: 22,
            }}
          >
            {/* Credit 1: Lxns-Network */}
            <div
              style={{
                transform: `translateY(${interpolate(c1Spring, [0, 1], [28, 0])}px)`,
                padding: "30px 40px",
                borderRadius: 24,
                background: "rgba(255, 255, 255, 0.95)",
                border: "2px solid rgba(2, 132, 199, 0.40)",
                boxShadow: "0 20px 50px rgba(15, 23, 42, 0.14)",
                display: "flex",
                flexDirection: "column",
                gap: 10,
              }}
            >
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 24,
                }}
              >
                <div
                  style={{
                    fontFamily: FONT_FAMILY,
                    fontSize: 32,
                    fontWeight: 800,
                    color: "#0369a1",
                    whiteSpace: "nowrap",
                  }}
                >
                  落雪咖啡屋（Lxns-Network）
                </div>
                <div
                  style={{
                    fontFamily: MONO_FONT,
                    fontSize: 19,
                    fontWeight: 600,
                    color: "#475569",
                    whiteSpace: "nowrap",
                  }}
                >
                  github.com/Lxns-Network/maimai-prober-frontend
                </div>
              </div>
              <div
                style={{
                  fontFamily: FONT_FAMILY,
                  fontSize: 24,
                  fontWeight: 500,
                  color: PALETTE.ink,
                  lineHeight: 1.5,
                }}
              >
                提供本项目核心的舞萌 DX 谱面解析与实时预览引擎，以及谱面、曲绘、音频等公开曲库资源
              </div>
            </div>

            {/* Credit 2: mai-gen-videob50 (clean single-line title + repo URL, zero awkward wrap!) */}
            <div
              style={{
                transform: `translateY(${interpolate(c2Spring, [0, 1], [28, 0])}px)`,
                padding: "30px 40px",
                borderRadius: 24,
                background: "rgba(255, 255, 255, 0.95)",
                border: "2px solid rgba(219, 39, 119, 0.40)",
                boxShadow: "0 20px 50px rgba(15, 23, 42, 0.14)",
                display: "flex",
                flexDirection: "column",
                gap: 10,
              }}
            >
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 24,
                }}
              >
                <div
                  style={{
                    fontFamily: FONT_FAMILY,
                    fontSize: 32,
                    fontWeight: 800,
                    color: "#be185d",
                    whiteSpace: "nowrap",
                  }}
                >
                  mai-gen-videob50（Python 版 B50 生成器）
                </div>
                <div
                  style={{
                    fontFamily: MONO_FONT,
                    fontSize: 19,
                    fontWeight: 600,
                    color: "#475569",
                    whiteSpace: "nowrap",
                  }}
                >
                  github.com/Nick-bit233/mai-gen-videob50
                </div>
              </div>
              <div
                style={{
                  fontFamily: FONT_FAMILY,
                  fontSize: 24,
                  fontWeight: 500,
                  color: PALETTE.ink,
                  lineHeight: 1.5,
                }}
              >
                提供 PRiSM 与 CiRCLE 皮肤版式设计、成绩卡片素材，以及默认片头片尾文案与配乐参考
              </div>
            </div>
          </div>

          <div
            style={{
              padding: "10px 26px",
              borderRadius: 999,
              background: "rgba(255, 255, 255, 0.88)",
              border: "1px solid rgba(255, 255, 255, 0.95)",
              fontFamily: FONT_FAMILY,
              fontSize: 20,
              fontWeight: 600,
              color: "#334155",
            }}
          >
            同时感谢 FFmpeg、Tauri 等开源基础组件，以及 maimai score hub 提供的成绩与云端服务
          </div>
        </div>
      )}

      {/* 5B: Clean Ending Links Card (295..550) */}
      {frame >= 290 && frame < 555 && (
        <div
          style={{
            position: "absolute",
            inset: 0,
            zIndex: 20,
            opacity: ctaOpacity,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <div
            style={{
              transform: `translateY(${interpolate(ctaSpring, [0, 1], [24, 0])}px)`,
              padding: "52px 80px",
              borderRadius: 36,
              background: "rgba(255, 255, 255, 0.92)",
              backdropFilter: "blur(20px)",
              border: "2px solid rgba(255, 255, 255, 0.98)",
              boxShadow: "0 28px 80px rgba(157, 23, 77, 0.24)",
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              gap: 20,
            }}
          >
            <Img
              src={staticFile("images/logo.webp")}
              style={{
                width: 108,
                height: 108,
                borderRadius: 24,
                boxShadow: "0 14px 36px rgba(15, 23, 42, 0.18)",
              }}
            />
            <div
              style={{
                fontFamily: FONT_FAMILY,
                fontSize: 60,
                fontWeight: 800,
                color: PALETTE.ink,
                letterSpacing: "0.01em",
              }}
            >
              舞萌 B50 视频制作工具
            </div>
            <div
              style={{
                marginTop: 4,
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                gap: 14,
              }}
            >
              <div
                style={{
                  padding: "13px 36px",
                  borderRadius: 999,
                  background: "#0f172a",
                  boxShadow: "0 10px 26px rgba(15, 23, 42, 0.22)",
                  fontFamily: MONO_FONT,
                  fontSize: 29,
                  fontWeight: 700,
                  color: "#ffffff",
                }}
              >
                https://b50.bakapiano.com/
              </div>
              <div
                style={{
                  fontFamily: MONO_FONT,
                  fontSize: 23,
                  fontWeight: 600,
                  color: "#334155",
                }}
              >
                github.com/bakapiano/maimai-b50-video-template
              </div>
              <div
                style={{
                  marginTop: 4,
                  fontFamily: FONT_FAMILY,
                  fontSize: 22,
                  fontWeight: 600,
                  color: "#475569",
                }}
              >
                Windows 桌面端可在网页导出页或 GitHub Releases 下载，项目开源免费，欢迎体验与反馈
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 5C: Real ED Circle Slide Seamless Fade-Out (535..660) */}
      {frame >= 530 && (
        <div
          style={{
            position: "absolute",
            inset: 0,
            zIndex: 30,
            opacity: edOpacity,
          }}
        >
          <Sequence from={530} durationInFrames={130}>
            <OffthreadVideo
              src={staticFile("clips/ed-circle.mp4")}
              muted
              style={{ width: "100%", height: "100%", objectFit: "cover" }}
            />
          </Sequence>
        </div>
      )}
    </div>
  );
};
