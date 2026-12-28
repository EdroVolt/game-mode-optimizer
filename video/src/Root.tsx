import React from 'react';
import { Composition } from 'remotion';
import { TeaserVideo, TOTAL_DURATION_FRAMES } from './TeaserVideo';

export const RemotionRoot: React.FC = () => {
  return (
    <Composition
      id="GameModeTeaser"
      component={TeaserVideo}
      durationInFrames={TOTAL_DURATION_FRAMES}
      fps={30}
      width={1920}
      height={1080}
    />
  );
};
