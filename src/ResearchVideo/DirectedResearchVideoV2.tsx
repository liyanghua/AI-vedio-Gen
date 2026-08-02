import {Fragment} from 'react';
import {AbsoluteFill, Audio, Sequence} from 'remotion';
import type {ResearchVideoSpec} from './schema';
import {ResearchFontLoader} from './font';
import {sceneRegistry} from './scenes';
import {AnchorTrackStyles, CameraTrackFrame, MotionTrackOverlay} from './motion/tracks';
import {TransitionFrame} from './motion/transitions';
import {researchTheme} from './theme';

const soundDataUri = (kind: 'tick' | 'whoosh' | 'impact' | 'pulse' | 'riser') => {
  const sampleRate = 8000;
  const seconds = kind === 'riser' ? 0.32 : kind === 'whoosh' ? 0.24 : 0.14;
  const count = Math.floor(sampleRate * seconds);
  const bytes = new Uint8Array(44 + count * 2);
  const view = new DataView(bytes.buffer);
  const write = (offset: number, value: string) => [...value].forEach((character, index) => view.setUint8(offset + index, character.charCodeAt(0)));
  write(0, 'RIFF'); view.setUint32(4, 36 + count * 2, true); write(8, 'WAVEfmt '); view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true); view.setUint32(24, sampleRate, true); view.setUint32(28, sampleRate * 2, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true); write(36, 'data'); view.setUint32(40, count * 2, true);
  for (let index = 0; index < count; index++) {
    const t = index / sampleRate;
    const envelope = Math.pow(1 - index / count, kind === 'whoosh' ? 1.2 : 2.6);
    const frequency = kind === 'impact' ? 85 : kind === 'pulse' ? 140 : kind === 'riser' ? 190 + 540 * index / count : kind === 'whoosh' ? 240 + 160 * index / count : 780;
    const sample = Math.sin(2 * Math.PI * frequency * t) * envelope * 0.35;
    view.setInt16(44 + index * 2, Math.round(sample * 32767), true);
  }
  let binary = '';
  bytes.forEach((byte) => { binary += String.fromCharCode(byte); });
  return `data:audio/wav;base64,${btoa(binary)}`;
};

export const DirectedResearchVideoV2 = ({spec}: {spec: ResearchVideoSpec}) => {
  if (spec.director?.schemaVersion !== 2 || !spec.motionProgram) return null;
  return <AbsoluteFill style={{backgroundColor: researchTheme.colors.surface}} data-directed-version="2">
    <ResearchFontLoader/>
    {spec.scenes.map((scene, index) => {
      const program = spec.motionProgram?.beats[index];
      if (!program) return null;
      const SceneRenderer = sceneRegistry[scene.kind];
      const visualStartFrame = program.visualStartFrame ?? program.startFrame;
      return <Sequence key={scene.id} from={visualStartFrame} durationInFrames={program.endFrame - visualStartFrame} name={`${scene.id} ${program.recipeId}`}>
        <AbsoluteFill data-v2-beat={scene.id} data-recipe-id={program.recipeId}>
          <TransitionFrame program={program}>
            <CameraTrackFrame program={program}>
              <SceneRenderer scene={scene}/>
              <AnchorTrackStyles program={program}/>
            </CameraTrackFrame>
          </TransitionFrame>
          <MotionTrackOverlay program={program}/>
        </AbsoluteFill>
      </Sequence>;
    })}
    <Fragment>{spec.motionProgram.beats.flatMap((beat) => beat.tracks.sound.map((track) => <Sequence key={track.id} from={track.startFrame} durationInFrames={Math.max(1, track.endFrame - track.startFrame)}><Audio src={soundDataUri(track.kind)} volume={Math.pow(10, track.gainDb / 20)}/></Sequence>))}</Fragment>
  </AbsoluteFill>;
};

export const getActiveVisualBeatIds = (spec: ResearchVideoSpec, frame: number): string[] => (spec.motionProgram?.beats ?? [])
  .filter((beat) => frame >= (beat.visualStartFrame ?? beat.startFrame) && frame < beat.endFrame)
  .map((beat) => beat.beatId);
