import React from "react";
import { Composition } from "remotion";
import { PromoBilibili, TOTAL_DURATION_FRAMES, VIDEO_FPS } from "./PromoBilibili";

export const RemotionRoot: React.FC = () => {
  return (
    <Composition
      id="PromoBilibili"
      component={PromoBilibili}
      durationInFrames={TOTAL_DURATION_FRAMES}
      fps={VIDEO_FPS}
      width={1920}
      height={1080}
    />
  );
};
