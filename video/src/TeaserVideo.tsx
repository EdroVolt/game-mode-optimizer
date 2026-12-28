import React from 'react';
import { AbsoluteFill, staticFile } from 'remotion';
import { Audio } from '@remotion/media';
import { linearTiming, TransitionSeries } from '@remotion/transitions';
import { fade } from '@remotion/transitions/fade';
import { slide } from '@remotion/transitions/slide';
import { Scene1BootHook } from './scenes/Scene1BootHook';
import { Scene2OneClickEngage } from './scenes/Scene2OneClickEngage';
import { Scene3OverlayHud } from './scenes/Scene3OverlayHud';
import { Scene4ConsoleMode } from './scenes/Scene4ConsoleMode';
import { Scene5NetworkAndRestore } from './scenes/Scene5NetworkAndRestore';
import { Scene6FinaleCta } from './scenes/Scene6FinaleCta';
import { COLORS } from './theme';

export const TRANSITION_FRAMES = 12;

export const SCENE_DURATIONS = {
  boot: 126,
  engage: 174,
  hud: 180,
  console: 186,
  network: 156,
  finale: 138
} as const;

// 126 + 174 + 180 + 186 + 156 + 138 - (5 * 12) = 900 frames (30.0s @ 30fps)
export const TOTAL_DURATION_FRAMES =
  SCENE_DURATIONS.boot +
  SCENE_DURATIONS.engage +
  SCENE_DURATIONS.hud +
  SCENE_DURATIONS.console +
  SCENE_DURATIONS.network +
  SCENE_DURATIONS.finale -
  5 * TRANSITION_FRAMES;

export const TeaserVideo: React.FC = () => {
  const timing = linearTiming({ durationInFrames: TRANSITION_FRAMES });

  return (
    <AbsoluteFill style={{ backgroundColor: COLORS.canvas }}>
      <Audio src={staticFile('soundtrack.wav')} volume={1} />

      <TransitionSeries>
        <TransitionSeries.Sequence durationInFrames={SCENE_DURATIONS.boot}>
          <Scene1BootHook />
        </TransitionSeries.Sequence>

        <TransitionSeries.Transition presentation={fade()} timing={timing} />

        <TransitionSeries.Sequence durationInFrames={SCENE_DURATIONS.engage}>
          <Scene2OneClickEngage />
        </TransitionSeries.Sequence>

        <TransitionSeries.Transition
          presentation={slide({ direction: 'from-right' })}
          timing={timing}
        />

        <TransitionSeries.Sequence durationInFrames={SCENE_DURATIONS.hud}>
          <Scene3OverlayHud />
        </TransitionSeries.Sequence>

        <TransitionSeries.Transition presentation={fade()} timing={timing} />

        <TransitionSeries.Sequence durationInFrames={SCENE_DURATIONS.console}>
          <Scene4ConsoleMode />
        </TransitionSeries.Sequence>

        <TransitionSeries.Transition
          presentation={slide({ direction: 'from-bottom' })}
          timing={timing}
        />

        <TransitionSeries.Sequence durationInFrames={SCENE_DURATIONS.network}>
          <Scene5NetworkAndRestore />
        </TransitionSeries.Sequence>

        <TransitionSeries.Transition presentation={fade()} timing={timing} />

        <TransitionSeries.Sequence durationInFrames={SCENE_DURATIONS.finale}>
          <Scene6FinaleCta />
        </TransitionSeries.Sequence>
      </TransitionSeries>
    </AbsoluteFill>
  );
};
