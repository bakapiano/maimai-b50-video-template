import React from "react";
import { Img, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { StudioBackdrop } from "../components/Frames";
import { FONT_FAMILY, MONO_FONT, PALETTE } from "../theme";

export const Act0Opening: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const cardSpring = spring({
    frame: Math.max(0, frame - 4),
    fps,
    config: { damping: 16, stiffness: 130 },
  });
  const logoSpring = spring({
    frame: Math.max(0, frame - 12),
    fps,
    config: { damping: 14, stiffness: 150 },
  });
  const titleSpring = spring({
    frame: Math.max(0, frame - 24),
    fps,
    config: { damping: 16, stiffness: 130 },
  });
  const urlSpring = spring({
    frame: Math.max(0, frame - 46),
    fps,
    config: { damping: 16, stiffness: 130 },
  });

  const outroOpacity = interpolate(frame, [328, 360], [1, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const outroScale = interpolate(frame, [328, 360], [1, 1.04], {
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
        opacity: outroOpacity,
        transform: `scale(${outroScale})`,
      }}
    >
      <StudioBackdrop variant="vivid" />

      {/* Center Frosted Hero Card over CiRCLE Background */}
      <div
        style={{
          position: "relative",
          zIndex: 10,
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <div
          style={{
            transform: `scale(${interpolate(cardSpring, [0, 1], [0.92, 1])})`,
            opacity: interpolate(frame, [4, 18], [0, 1], {
              extrapolateLeft: "clamp",
              extrapolateRight: "clamp",
            }),
            padding: "56px 88px",
            borderRadius: 36,
            background: "rgba(255, 255, 255, 0.90)",
            backdropFilter: "blur(20px)",
            border: "2px solid rgba(255, 255, 255, 0.95)",
            boxShadow: "0 28px 80px rgba(157, 23, 77, 0.24), 0 8px 24px rgba(15, 23, 42, 0.12)",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: 22,
          }}
        >
          <div
            style={{
              transform: `scale(${interpolate(logoSpring, [0, 1], [0.76, 1])})`,
              width: 124,
              height: 124,
              borderRadius: 28,
              padding: 6,
              background: "#ffffff",
              border: "2px solid rgba(236, 72, 153, 0.25)",
              boxShadow: "0 14px 36px rgba(15, 23, 42, 0.16)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Img
              src={staticFile("images/logo.webp")}
              style={{ width: "100%", height: "100%", borderRadius: 22, objectFit: "cover" }}
            />
          </div>

          <div
            style={{
              transform: `translateY(${interpolate(titleSpring, [0, 1], [24, 0])}px)`,
              opacity: interpolate(frame, [20, 38], [0, 1], {
                extrapolateLeft: "clamp",
                extrapolateRight: "clamp",
              }),
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              gap: 12,
            }}
          >
            <div
              style={{
                fontFamily: FONT_FAMILY,
                fontSize: 72,
                fontWeight: 800,
                color: PALETTE.ink,
                letterSpacing: "0.01em",
              }}
            >
              舞萌 B50 视频制作工具
            </div>
            <div
              style={{
                fontFamily: FONT_FAMILY,
                fontSize: 28,
                fontWeight: 600,
                color: PALETTE.inkMuted,
              }}
            >
              B50 Studio
            </div>
          </div>

          <div
            style={{
              marginTop: 8,
              transform: `translateY(${interpolate(urlSpring, [0, 1], [20, 0])}px)`,
              opacity: interpolate(frame, [42, 62], [0, 1], {
                extrapolateLeft: "clamp",
                extrapolateRight: "clamp",
              }),
              padding: "13px 34px",
              borderRadius: 999,
              background: "#0f172a",
              boxShadow: "0 10px 26px rgba(15, 23, 42, 0.22)",
              fontFamily: MONO_FONT,
              fontSize: 27,
              fontWeight: 700,
              color: "#ffffff",
            }}
          >
            https://b50.bakapiano.com/
          </div>
        </div>
      </div>
    </div>
  );
};
