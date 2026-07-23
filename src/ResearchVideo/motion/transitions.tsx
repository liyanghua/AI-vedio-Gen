import {AbsoluteFill, interpolate, useCurrentFrame} from 'remotion';
import type {MotionProgramV2} from '../recipes/contracts';

type BeatProgram = MotionProgramV2['beats'][number];

export const TransitionFrame = ({program, children}: {program: BeatProgram; children: React.ReactNode}) => {
  const localFrame = useCurrentFrame();
  const frame = localFrame + program.startFrame;
  const transition = program.tracks.transition[0];
  if (!transition || transition.recipeId === 'cut') return <AbsoluteFill>{children}</AbsoluteFill>;
  const progress = interpolate(frame, [transition.startFrame, Math.max(transition.startFrame + 1, transition.endFrame)], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
  const x = transition.recipeId === 'line-carry' ? -progress * 18 : 0;
  return <AbsoluteFill style={{opacity: 1 - progress * 0.12, transform: `translateX(${x}px) scale(${1 - progress * 0.015})`, transformOrigin: 'center'}}>{children}</AbsoluteFill>;
};
