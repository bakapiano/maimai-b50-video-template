import React from "react";
import { Img, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { FONT_FAMILY, MONO_FONT, PALETTE } from "../theme";

export const BrowserFrame: React.FC<{
  url?: string;
  width: number;
  height: number;
  children: React.ReactNode;
  style?: React.CSSProperties;
}> = ({ url = "https://b50.bakapiano.com/", width, height, children, style }) => {
  return (
    <div
      style={{
        width,
        height,
        borderRadius: 22,
        overflow: "hidden",
        background: "#ffffff",
        boxShadow:
          "0 36px 90px rgba(2, 6, 23, 0.42), 0 0 0 1px rgba(255, 255, 255, 0.16)",
        display: "flex",
        flexDirection: "column",
        ...style,
      }}
    >
      {/* Top browser chrome */}
      <div
        style={{
          height: 44,
          background: "#f1f5f9",
          borderBottom: "1px solid #e2e8f0",
          display: "flex",
          alignItems: "center",
          padding: "0 18px",
          gap: 12,
          flexShrink: 0,
        }}
      >
        <div style={{ display: "flex", gap: 8 }}>
          <div style={{ width: 12, height: 12, borderRadius: 99, background: "#f87171" }} />
          <div style={{ width: 12, height: 12, borderRadius: 99, background: "#fbbf24" }} />
          <div style={{ width: 12, height: 12, borderRadius: 99, background: "#34d399" }} />
        </div>
        <div
          style={{
            marginLeft: 12,
            flex: 1,
            maxWidth: 460,
            height: 28,
            borderRadius: 8,
            background: "#ffffff",
            border: "1px solid #cbd5e1",
            display: "flex",
            alignItems: "center",
            padding: "0 12px",
            fontFamily: MONO_FONT,
            fontSize: 13,
            color: "#334155",
          }}
        >
          {url}
        </div>
      </div>
      <div style={{ position: "relative", flex: 1, overflow: "hidden", background: "#f8fafc" }}>
        {children}
      </div>
    </div>
  );
};

export const PhoneFrame: React.FC<{
  width: number;
  height: number;
  children: React.ReactNode;
  style?: React.CSSProperties;
}> = ({ width, height, children, style }) => {
  return (
    <div
      style={{
        width,
        height,
        borderRadius: 48,
        padding: 13,
        background: "linear-gradient(145deg, #1e293b 0%, #0f172a 100%)",
        boxShadow:
          "0 36px 80px rgba(2, 6, 23, 0.50), inset 0 0 0 2px rgba(255, 255, 255, 0.14)",
        display: "flex",
        flexDirection: "column",
        ...style,
      }}
    >
      <div
        style={{
          position: "relative",
          flex: 1,
          borderRadius: 36,
          overflow: "hidden",
          background: "#0b0f17",
        }}
      >
        {children}
      </div>
    </div>
  );
};

export const CaptionBar: React.FC<{
  text: string;
  subtext?: string;
  enterFrame?: number;
  dark?: boolean;
  bottom?: number;
}> = ({ text, subtext, enterFrame = 0, dark = true, bottom = 44 }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const local = frame - enterFrame;
  const progress = spring({
    frame: Math.max(0, local),
    fps,
    config: { damping: 18, stiffness: 160, mass: 0.7 },
  });
  const opacity = interpolate(local, [0, 12], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const translateY = interpolate(progress, [0, 1], [24, 0]);

  return (
    <div
      style={{
        position: "absolute",
        left: "50%",
        bottom,
        transform: `translateX(-50%) translateY(${translateY}px)`,
        opacity,
        zIndex: 50,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        gap: 6,
        padding: subtext ? "16px 34px" : "14px 32px",
        borderRadius: 18,
        background: dark ? "rgba(11, 16, 32, 0.86)" : "rgba(255, 255, 255, 0.94)",
        backdropFilter: "blur(16px)",
        border: dark
          ? "1px solid rgba(255, 255, 255, 0.16)"
          : "1px solid rgba(15, 23, 42, 0.12)",
        boxShadow: "0 18px 46px rgba(2, 6, 23, 0.34)",
        maxWidth: 1480,
      }}
    >
      <div
        style={{
          fontFamily: FONT_FAMILY,
          fontSize: 32,
          fontWeight: 700,
          color: dark ? PALETTE.inkLight : PALETTE.ink,
          letterSpacing: "0.01em",
          whiteSpace: "nowrap",
        }}
      >
        {text}
      </div>
      {subtext && (
        <div
          style={{
            fontFamily: FONT_FAMILY,
            fontSize: 21,
            fontWeight: 500,
            color: dark ? PALETTE.inkLightMuted : PALETTE.inkMuted,
            whiteSpace: "nowrap",
          }}
        >
          {subtext}
        </div>
      )}
    </div>
  );
};

export const StudioBackdrop: React.FC<{ variant?: "dark" | "light" | "vivid" | "soft" }> = ({
  variant = "vivid",
}) => {
  const frame = useCurrentFrame();
  // Subtle gentle breathing motion on the CiRCLE background
  const scale = 1.02 + Math.sin(frame / 110) * 0.015;
  const isSoft = variant === "soft" || variant === "dark";

  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        overflow: "hidden",
        background: "#ff88b8",
      }}
    >
      <Img
        src={staticFile("images/bg-circle.jpg")}
        style={{
          width: "100%",
          height: "100%",
          objectFit: "cover",
          transform: `scale(${scale})`,
          filter: isSoft ? "blur(3px) saturate(0.95)" : "none",
        }}
      />
      {/* Gentle frosted veil so UI frames and text stay crisp and effortless to read */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          background: isSoft
            ? "linear-gradient(135deg, rgba(255,255,255,0.28) 0%, rgba(255,245,250,0.20) 100%)"
            : "linear-gradient(135deg, rgba(255,255,255,0.10) 0%, rgba(255,255,255,0.04) 100%)",
        }}
      />
    </div>
  );
};
