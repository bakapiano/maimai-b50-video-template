import React from "react";
import { Audio, Sequence, interpolate, staticFile } from "remotion";
import { Act0Opening } from "./scenes/Act0Opening";
import { Act1Editing } from "./scenes/Act1Editing";
import { Act2Showcase } from "./scenes/Act2Showcase";
import { Act3MobileSync } from "./scenes/Act3MobileSync";
import { Act4ExportModes } from "./scenes/Act4ExportModes";
import { Act5Outro } from "./scenes/Act5Outro";

export const VIDEO_FPS = 60;
export const TOTAL_DURATION_FRAMES = 4320; // 72.0s @ 60fps

export const PromoBilibili: React.FC = () => {
  return (
    <div style={{ position: "relative", width: 1920, height: 1080, background: "#0b1020" }}>
      {/* === VISUAL ACTS === */}
      {/* Act 0: 0:00 - 0:06 (360f) */}
      <Sequence from={0} durationInFrames={360}>
        <Act0Opening />
      </Sequence>

      {/* Act 1: 0:06 - 0:20 (840f) */}
      <Sequence from={360} durationInFrames={840}>
        <Act1Editing />
      </Sequence>

      {/* Act 2: 0:20 - 0:37 (1020f) — Real 1080p60 rendered clips with native audio */}
      <Sequence from={1200} durationInFrames={1020}>
        <Act2Showcase />
      </Sequence>

      {/* Act 3: 0:37 - 0:47 (600f) */}
      <Sequence from={2220} durationInFrames={600}>
        <Act3MobileSync />
      </Sequence>

      {/* Act 4: 0:47 - 1:01 (840f) */}
      <Sequence from={2820} durationInFrames={840}>
        <Act4ExportModes />
      </Sequence>

      {/* Act 5: 1:01 - 1:12 (660f) */}
      <Sequence from={3660} durationInFrames={660}>
        <Act5Outro />
      </Sequence>

      {/* === MASTER AUDIO BED === */}
      {/* Bed 1 (0:00 - 0:20.3): CiRCLE Opening BGM gently ducking out before Act 2 real showcase audio */}
      <Sequence from={0} durationInFrames={1220}>
        <Audio
          src={staticFile("audio/circle-opening.m4a")}
          volume={(f) =>
            interpolate(f, [0, 30, 1170, 1220], [0, 0.56, 0.56, 0], {
              extrapolateLeft: "clamp",
              extrapolateRight: "clamp",
            })
          }
        />
      </Sequence>

      {/* Bed 2 (0:37 - 1:01.3): CiRCLE Opening BGM resumes from upbeat section (t=24s = 1440f) */}
      <Sequence from={2210} durationInFrames={1470}>
        <Audio
          src={staticFile("audio/circle-opening.m4a")}
          startFrom={1440}
          volume={(f) =>
            interpolate(f, [0, 35, 1410, 1470], [0, 0.52, 0.52, 0], {
              extrapolateLeft: "clamp",
              extrapolateRight: "clamp",
            })
          }
        />
      </Sequence>

      {/* Bed 3 (1:01 - 1:12): CiRCLE Ending BGM warm resolution & clean fade-out */}
      <Sequence from={3655} durationInFrames={665}>
        <Audio
          src={staticFile("audio/circle-ending.m4a")}
          volume={(f) =>
            interpolate(f, [0, 35, 570, 665], [0, 0.60, 0.60, 0], {
              extrapolateLeft: "clamp",
              extrapolateRight: "clamp",
            })
          }
        />
      </Sequence>

      {/* Subtle Crisp UI Transition Accents */}
      {[360, 2220, 2820, 3100, 3380].map((at) => (
        <Sequence key={at} from={at} durationInFrames={45}>
          <Audio src={staticFile("audio/answer.m4a")} volume={0.20} />
        </Sequence>
      ))}
    </div>
  );
};
