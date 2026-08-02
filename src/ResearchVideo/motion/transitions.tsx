import {AbsoluteFill, interpolate, useCurrentFrame} from 'remotion';
import type {MotionProgramV2} from '../recipes/contracts';

type BeatProgram = MotionProgramV2['beats'][number];

export const TransitionFrame = ({program, children}: {program: BeatProgram; children: React.ReactNode}) => {
  const localFrame = useCurrentFrame();
  const frame = localFrame + (program.visualStartFrame ?? program.startFrame);
  const transition = program.tracks.transition.find((track) => frame >= track.startFrame && frame < track.endFrame);
  if (!transition || transition.recipeId === 'cut') return <AbsoluteFill>{children}</AbsoluteFill>;
  const progress = interpolate(frame, [transition.startFrame, Math.max(transition.startFrame + 1, transition.endFrame)], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
  const incoming = transition.role === 'incoming';
  const opacity = incoming ? progress : 1 - progress;
  const x = transition.recipeId === 'line-carry' ? (incoming ? (1 - progress) * 28 : -progress * 28) : 0;
  const scale = transition.recipeId === 'shared-element-match' ? (incoming ? 0.97 + progress * 0.03 : 1 + progress * 0.02) : 1;
  return <AbsoluteFill data-transition-role={transition.role} style={{opacity, transform: `translateX(${x}px) scale(${scale})`, transformOrigin: 'center'}}>{children}</AbsoluteFill>;
};
