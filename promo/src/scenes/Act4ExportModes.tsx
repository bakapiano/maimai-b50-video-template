import React from "react";
import {
  Img,
  interpolate,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { BrowserFrame, StudioBackdrop } from "../components/Frames";
import { FONT_FAMILY, PALETTE } from "../theme";

interface RenderOption {
  id: string;
  audience: string;
  title: string;
  desc: string;
  note?: string;
  accent: string;
  badgeBg: string;
  badgeText: string;
  screenshot: string;
}

const OPTIONS: RenderOption[] = [
  {
    id: "github",
    audience: "能访问 GitHub 的玩家",
    title: "GitHub Actions 模板",
    desc: "使用开源模板自动并行渲染，成品直接发布到个人仓库 Releases，免费且便于长期归档",
    accent: "#0284c7",
    badgeBg: "rgba(2, 132, 199, 0.12)",
    badgeText: "#0369a1",
    screenshot: "captures/export-github.png",
  },
  {
    id: "desktop",
    audience: "使用 Windows 电脑的玩家",
    title: "Windows 桌面版 (.exe)",
    desc: "免 GitHub 配置，调用本机显卡加速，本地离线直接导出 1080p 60fps 成品视频",
    accent: "#059669",
    badgeBg: "rgba(5, 150, 105, 0.12)",
    badgeText: "#047857",
    screenshot: "captures/export-desktop.png",
  },
  {
    id: "cloud",
    audience: "使用手机或不便装软件的玩家",
    title: "网页免费云端渲染",
    desc: "登录后在浏览器中一键提交，默认 1080p 60fps 直出，完成后自动生成下载链接",
    note: "自建算力，高峰期可能需要排队（页面实时显示排队位置与预计耗时）",
    accent: "#d97706",
    badgeBg: "rgba(217, 119, 6, 0.14)",
    badgeText: "#b45309",
    screenshot: "captures/export-cloud.png",
  },
];

export const Act4ExportModes: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const enterOpacity = interpolate(frame, [0, 18], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const fadeOut = interpolate(frame, [815, 840], [1, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const activeIdx = frame < 280 ? 0 : frame < 560 ? 1 : 2;
  const activeOpt = OPTIONS[activeIdx];

  const headerSpring = spring({
    frame,
    fps,
    config: { damping: 18, stiffness: 130 },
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
      <StudioBackdrop variant="soft" />

      <div
        style={{
          position: "relative",
          zIndex: 10,
          width: "100%",
          height: "100%",
          padding: "46px 68px 44px",
          display: "flex",
          flexDirection: "column",
          gap: 30,
          boxSizing: "border-box",
        }}
      >
        {/* Top Frosted Heading Bar */}
        <div
          style={{
            transform: `translateY(${interpolate(headerSpring, [0, 1], [18, 0])}px)`,
            padding: "18px 32px",
            borderRadius: 22,
            background: "rgba(255, 255, 255, 0.92)",
            backdropFilter: "blur(16px)",
            border: "1.5px solid rgba(255, 255, 255, 0.98)",
            boxShadow: "0 14px 36px rgba(157, 23, 77, 0.16)",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <div
            style={{
              fontFamily: FONT_FAMILY,
              fontSize: 42,
              fontWeight: 800,
              color: PALETTE.ink,
            }}
          >
            三种渲染方式，根据自己的需要自行选择
          </div>
          <div
            style={{
              padding: "8px 18px",
              borderRadius: 999,
              background: "#0f172a",
              fontFamily: FONT_FAMILY,
              fontSize: 20,
              fontWeight: 700,
              color: "#ffffff",
            }}
          >
            均支持 1080p 60fps 输出
          </div>
        </div>

        {/* Main 2-column area */}
        <div
          style={{
            flex: 1,
            display: "flex",
            gap: 38,
            alignItems: "center",
          }}
        >
          {/* Left column: 3 crisp frosted cards */}
          <div
            style={{
              width: 685,
              display: "flex",
              flexDirection: "column",
              gap: 18,
              flexShrink: 0,
            }}
          >
            {OPTIONS.map((opt, idx) => {
              const isActive = idx === activeIdx;
              const startFrame = idx * 280;
              const pulse = isActive
                ? spring({
                    frame: Math.max(0, frame - startFrame),
                    fps,
                    config: { damping: 16, stiffness: 160 },
                  })
                : 0;
              const scale = isActive ? interpolate(pulse, [0, 1], [0.97, 1.02]) : 0.98;

              return (
                <div
                  key={opt.id}
                  style={{
                    transform: `scale(${scale})`,
                    padding: "22px 26px",
                    borderRadius: 22,
                    background: isActive
                      ? "rgba(255, 255, 255, 0.96)"
                      : "rgba(255, 255, 255, 0.72)",
                    backdropFilter: "blur(14px)",
                    border: isActive
                      ? `2.5px solid ${opt.accent}`
                      : "1.5px solid rgba(255, 255, 255, 0.85)",
                    boxShadow: isActive
                      ? "0 20px 44px rgba(15, 23, 42, 0.20)"
                      : "0 8px 20px rgba(15, 23, 42, 0.08)",
                    opacity: isActive ? 1 : 0.72,
                    display: "flex",
                    flexDirection: "column",
                    gap: 8,
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                    <span
                      style={{
                        padding: "4px 13px",
                        borderRadius: 999,
                        background: opt.badgeBg,
                        border: `1px solid ${opt.accent}55`,
                        fontFamily: FONT_FAMILY,
                        fontSize: 17,
                        fontWeight: 700,
                        color: opt.badgeText,
                      }}
                    >
                      {opt.audience}
                    </span>
                  </div>
                  <div
                    style={{
                      fontFamily: FONT_FAMILY,
                      fontSize: 29,
                      fontWeight: 800,
                      color: PALETTE.ink,
                    }}
                  >
                    {opt.title}
                  </div>
                  <div
                    style={{
                      fontFamily: FONT_FAMILY,
                      fontSize: 20,
                      lineHeight: 1.48,
                      color: PALETTE.inkMuted,
                    }}
                  >
                    {opt.desc}
                  </div>
                  {opt.note && (
                    <div
                      style={{
                        marginTop: 4,
                        padding: "8px 14px",
                        borderRadius: 10,
                        background: "rgba(245, 158, 11, 0.14)",
                        border: "1px solid rgba(217, 119, 6, 0.45)",
                        fontFamily: FONT_FAMILY,
                        fontSize: 17.5,
                        fontWeight: 700,
                        color: "#92400e",
                      }}
                    >
                      {opt.note}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Right column: Real ExportPage Screenshot matching active card (inner 1040x730 exact 1:1!) */}
          <div style={{ flex: 1, display: "flex", justifyContent: "center" }}>
            <BrowserFrame
              width={1040}
              height={774}
              url="https://b50.bakapiano.com/  (导出视频)"
            >
              <Img
                src={staticFile(activeOpt.screenshot)}
                style={{ width: "100%", height: "100%", objectFit: "contain", background: "#0b0f17" }}
              />
            </BrowserFrame>
          </div>
        </div>
      </div>
    </div>
  );
};
