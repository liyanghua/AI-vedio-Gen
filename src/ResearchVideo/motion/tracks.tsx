import {useMemo} from 'react';
import {AbsoluteFill, interpolate, useCurrentFrame, useVideoConfig} from 'remotion';
import type {MotionProgramV2} from '../recipes/contracts';
import {researchTheme} from '../theme';

type BeatProgram = MotionProgramV2['beats'][number];

const progressFor = (frame: number, startFrame: number, endFrame: number) => interpolate(frame, [startFrame, Math.max(startFrame + 1, endFrame)], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});

export const AnchorTrackStyles = ({program}: {program: BeatProgram}) => {
  const localFrame = useCurrentFrame();
  const {width, height} = useVideoConfig();
  const frame = localFrame + (program.visualStartFrame ?? program.startFrame);
  const css = useMemo(() => {
    const states = new Map<string, {opacity: number; x: number; y: number; scale: number; rotation: number; emphasis: number}>();
    for (const track of program.tracks.anchor) {
      const state = states.get(track.anchorId) ?? {opacity: 1, x: 0, y: 0, scale: 1, rotation: 0, emphasis: 0};
      const value = interpolate(frame, [track.startFrame, Math.max(track.startFrame + 1, track.endFrame)], [track.from, track.to], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
      if (track.property === 'opacity') state.opacity = value;
      if (track.property === 'translateX') state.x = value * width;
      if (track.property === 'translateY') state.y = value * height;
      if (track.property === 'scale') state.scale = value;
      if (track.property === 'rotation') state.rotation = value;
      if (track.property === 'emphasis') state.emphasis = value;
      states.set(track.anchorId, state);
    }
    return [...states].map(([anchorId, state]) => `[data-v2-beat="${program.beatId}"] [data-director-anchor="${anchorId}"]{opacity:${state.opacity}!important;transform:translate3d(${state.x}px,${state.y}px,0) scale(${state.scale}) rotate(${state.rotation}deg)!important;transform-origin:center!important;filter:saturate(${1 + state.emphasis * 0.25})!important;outline:${state.emphasis * 3}px solid rgba(42,126,164,${state.emphasis * 0.35})!important;}`).join('\n');
  }, [frame, height, program, width]);
  return <style>{css}</style>;
};

export const CameraTrackFrame = ({program, children}: {program: BeatProgram; children: React.ReactNode}) => {
  const localFrame = useCurrentFrame();
  const frame = localFrame + (program.visualStartFrame ?? program.startFrame);
  const active = program.tracks.camera.find((track) => frame >= track.startFrame && frame <= track.endFrame) ?? program.tracks.camera.at(-1);
  const progress = active ? progressFor(frame, active.startFrame, active.endFrame) : 0;
  const scale = active ? active.scaleFrom + (active.scaleTo - active.scaleFrom) * progress : 1;
  const x = active ? active.translateX * 1920 * progress : 0;
  const y = active ? active.translateY * 1080 * progress : 0;
  return <AbsoluteFill style={{transform: `translate3d(${x}px, ${y}px, 0) scale(${scale})`, transformOrigin: 'center'}}>{children}</AbsoluteFill>;
};

export const MotionTrackOverlay = ({program}: {program: BeatProgram}) => {
  const localFrame = useCurrentFrame();
  const frame = localFrame + (program.visualStartFrame ?? program.startFrame);
  return <AbsoluteFill style={{pointerEvents: 'none', zIndex: 70}}>
    {program.tracks.overlay.map((track) => {
      const progress = progressFor(frame, track.startFrame, track.endFrame);
      if (frame < track.startFrame || frame > track.endFrame) return null;
      return <div key={track.id} data-overlay-kind={track.kind} style={{position: 'absolute', left: 70 + progress * 36, top: 112, right: 70, bottom: 150, border: `${Math.max(1, track.intensity * 4)}px solid rgba(42,126,164,${0.12 + track.intensity * 0.28})`, opacity: progress, boxSizing: 'border-box'}}/>;
    })}
    {program.tracks.path.map((track, index) => {
      const progress = progressFor(frame, track.startFrame, track.endFrame);
      return <div key={track.id} data-path-from={track.fromAnchor} data-path-to={track.toAnchor} style={{position: 'absolute', left: 180, top: 420 + index * 18, width: `${progress * 72}%`, height: track.lineWidth, backgroundColor: researchTheme.colors.brightBlue, transformOrigin: 'left center', opacity: frame < track.startFrame ? 0 : 0.75}}/>;
    })}
    <div style={{position: 'absolute', left: 92, bottom: 46, width: `${Math.min(100, Math.max(0, (frame - program.startFrame) / Math.max(1, program.endFrame - program.startFrame) * 100))}%`, maxWidth: 240, height: 3, backgroundColor: researchTheme.colors.brightBlue, opacity: 0.45}}/>
  </AbsoluteFill>;
};
