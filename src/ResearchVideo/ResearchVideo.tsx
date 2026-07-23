import {Fragment, useEffect, useReducer} from 'react';
import type {CalculateMetadataFunction} from 'remotion';
import {AbsoluteFill, Audio, Sequence, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig} from 'remotion';
import {researchVideoSchema, type ResearchVideoSpec} from './schema';
import {sceneRegistry} from './scenes';
import {researchTheme} from './theme';
import {ResearchFontLoader} from './font';
import {DirectedResearchVideoV2} from './DirectedResearchVideoV2';

export {sceneRegistry} from './scenes';

type SafeAudioEvent = {type: 'error' | 'source-changed'};

export const safeAudioReducer = (
  available: boolean,
  event: SafeAudioEvent,
) => (event.type === 'error' ? false : true);

export const SafeAudio = ({
  src,
  volume,
}: {
  src: string;
  volume: number;
}) => {
  const [available, dispatch] = useReducer(safeAudioReducer, true);
  useEffect(() => dispatch({type: 'source-changed'}), [src]);
  if (!available) return null;
  return (
    <Audio
      src={src}
      volume={volume}
      onError={() => dispatch({type: 'error'})}
    />
  );
};

export const calculateResearchVideoMetadata: CalculateMetadataFunction<ResearchVideoSpec> = async ({props}) => {
  const spec = researchVideoSchema.parse(props);
  const lastEndFrame = Math.max(
    ...spec.timeline.entries.map((entry) => entry.endFrame),
  );
  return {
    durationInFrames: lastEndFrame,
    fps: spec.timeline.fps,
    width: spec.timeline.width,
    height: spec.timeline.height,
    props: spec,
  };
};

export const ResearchSubtitleLayer = ({spec}: {spec: ResearchVideoSpec}) => {
  const frame = useCurrentFrame();
  const entryIndex = spec.timeline.entries.findIndex(
    (entry) => frame >= entry.startFrame && frame < entry.endFrame,
  );
  if (entryIndex < 0) return null;
  const entry = spec.timeline.entries[entryIndex];
  const scene = spec.scenes[entryIndex];
  if (!entry || !scene) return null;
  const relativeSeconds = (frame - entry.startFrame) / spec.timeline.fps;
  const subtitle = scene.subtitleSegments.find(
    (segment) =>
      relativeSeconds >= segment.startSeconds &&
      relativeSeconds < segment.endSeconds,
  );
  if (!subtitle) return null;

  return (
    <div
      style={{
        position: 'absolute',
        left: '50%',
        bottom: 78,
        width: 1480,
        minHeight: 72,
        transform: 'translateX(-50%)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '14px 34px',
        boxSizing: 'border-box',
        borderTop: `4px solid ${researchTheme.colors.brightBlue}`,
        borderRadius: 5,
        backgroundColor: 'rgba(16, 42, 67, 0.94)',
        color: researchTheme.colors.white,
        fontFamily: researchTheme.fontFamily,
        fontSize: 34,
        fontWeight: 650,
        lineHeight: 1.3,
        textAlign: 'center',
        whiteSpace: 'pre-line',
        zIndex: 100,
      }}
    >
      {subtitle.text}
    </div>
  );
};

export const ResearchAudioLayer = ({spec}: {spec: ResearchVideoSpec}) => {
  const elements = spec.scenes.flatMap((scene, index) => {
    if (!scene.narrationAsset) return [];
    const entry = spec.timeline.entries[index];
    if (!entry) return [];
    return [
      <Sequence
        key={`narration-${scene.id}`}
        from={entry.startFrame}
        durationInFrames={entry.endFrame - entry.startFrame}
        name={`${scene.id} narration`}
      >
        <SafeAudio
          src={staticFile(scene.narrationAsset)}
          volume={spec.narrationVolume ?? 1}
        />
      </Sequence>,
    ];
  });

  if (spec.musicAsset) {
    elements.push(
      <SafeAudio
        key="research-music"
        src={staticFile(spec.musicAsset)}
        volume={spec.musicVolume ?? 0.12}
      />,
    );
  }

  return <Fragment>{elements}</Fragment>;
};

type DirectedCue = NonNullable<ResearchVideoSpec['directedTimeline']>['entries'][number]['motion'][number];

const cueProgress = (frame: number, cue: DirectedCue, fps: number) => {
  const duration = Math.max(1, cue.endFrame - cue.startFrame);
  if (cue.action === 'reveal' || cue.action === 'resolve') {
    return spring({frame: frame - cue.startFrame, fps, config: {damping: 18, stiffness: 150}, durationInFrames: duration});
  }
  return interpolate(frame, [cue.startFrame, cue.endFrame], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
};

export const DirectedMotionLayer = ({
  cues,
  durationInFrames,
}: {
  cues: DirectedCue[];
  durationInFrames: number;
}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  return <AbsoluteFill style={{pointerEvents: 'none', zIndex: 80}} data-directed-motion="true">
    {cues.map((cue, index) => {
      const progress = cueProgress(frame, cue, fps);
      const active = frame >= cue.startFrame && frame <= cue.endFrame;
      const lineWidth = active ? 100 + progress * 260 : 0;
      return <div key={cue.id} data-director-anchor={cue.targetAnchor} data-motion-action={cue.action} style={{position:'absolute', left: 84, top: 120 + index * 8, width: lineWidth, height: 2, opacity: active ? 0.75 : 0, backgroundColor: researchTheme.colors.brightBlue, transformOrigin:'left center'}}><span style={{position:'absolute',width:1,height:1,overflow:'hidden',opacity:0}}>{cue.targetAnchor}</span></div>;
    })}
    <div style={{position:'absolute',right:78,bottom:56,width:Math.max(0, Math.min(1, frame / Math.max(1, durationInFrames))) * 190,height:3,backgroundColor:researchTheme.colors.brightBlue,opacity:0.5}}/>
  </AbsoluteFill>;
};

const DirectedScene = ({
  scene,
  cues,
  transitionIn,
  transitionOut,
  durationInFrames,
}: {
  scene: ResearchVideoSpec['scenes'][number];
  cues: DirectedCue[];
  transitionIn: NonNullable<ResearchVideoSpec['directedTimeline']>['entries'][number]['transitionIn'];
  transitionOut: NonNullable<ResearchVideoSpec['directedTimeline']>['entries'][number]['transitionOut'];
  durationInFrames: number;
}) => {
  const frame = useCurrentFrame();
  const SceneRenderer = sceneRegistry[scene.kind];
  const localInEnd = Math.max(1, transitionIn.endFrame - transitionIn.startFrame);
  const localOutStart = durationInFrames - Math.max(1, transitionOut.endFrame - transitionOut.startFrame);
  const enterProgress = transitionIn.type === 'cut' ? 1 : interpolate(frame, [0, localInEnd], [0, 1], {extrapolateLeft:'clamp',extrapolateRight:'clamp'});
  const exitProgress = transitionOut.type === 'cut' ? 0 : interpolate(frame, [localOutStart, durationInFrames], [0, 1], {extrapolateLeft:'clamp',extrapolateRight:'clamp'});
  const focusCue = [...cues].reverse().find((cue) => frame >= cue.startFrame);
  const focusProgress = focusCue ? cueProgress(frame, focusCue, 30) : 0;
  const x = transitionIn.type === 'push' || transitionIn.type === 'wipe' ? (1 - enterProgress) * 48 : transitionOut.type === 'push' || transitionOut.type === 'wipe' ? -exitProgress * 48 : 0;
  const scale = focusCue?.action === 'camera' ? 1 + focusProgress * 0.035 : focusCue?.action === 'focus' ? 1 + focusProgress * 0.012 : 1;
  const anchor = focusCue?.targetAnchor ?? 'primary-value';
  const anchorEffect = focusCue?.action === 'reveal'
    ? `opacity:${Math.max(0.15, focusProgress)};transform:translateY(${(1-focusProgress)*18}px)`
    : focusCue?.action === 'camera'
      ? `transform:scale(${1 + focusProgress * 0.07})`
      : focusCue?.action === 'connect' || focusCue?.action === 'accumulate'
        ? `box-shadow:inset 0 -6px 0 rgba(42,126,164,${0.15 + focusProgress * 0.55});transform:translateY(${-focusProgress*4}px)`
        : `transform:scale(${1 + focusProgress * 0.045});filter:saturate(${1 + focusProgress * 0.3});outline:${Math.max(0, focusProgress * 3)}px solid rgba(42,126,164,${focusProgress * 0.45})`;
  return <AbsoluteFill data-directed-scene={scene.id} data-focus-anchor={anchor} style={{opacity:Math.min(enterProgress, 1 - exitProgress * 0.65), transform:`translateX(${x}px) scale(${scale})`, transformOrigin:'center center'}}>
    <style>{`[data-directed-scene="${scene.id}"] [data-director-anchor="${anchor}"]{${anchorEffect};transform-origin:center center;transition:none}`}</style>
    <SceneRenderer scene={scene}/>
    <DirectedMotionLayer cues={cues} durationInFrames={durationInFrames}/>
  </AbsoluteFill>;
};

const proceduralSoundDataUri = (kind: 'tick' | 'whoosh' | 'impact' | 'pulse' | 'riser') => {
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
    const start = kind === 'impact' ? 85 : kind === 'pulse' ? 140 : kind === 'riser' ? 190 : 780;
    const frequency = kind === 'riser' ? start + 540 * index / count : kind === 'whoosh' ? start + 160 * index / count : start;
    const noise = Math.sin(index * 12.9898) * 0.12;
    const sample = Math.max(-1, Math.min(1, (Math.sin(2 * Math.PI * frequency * t) + (kind === 'whoosh' ? noise : 0)) * envelope * 0.45));
    view.setInt16(44 + index * 2, Math.round(sample * 32767), true);
  }
  let binary = '';
  bytes.forEach((byte) => {binary += String.fromCharCode(byte);});
  return `data:audio/wav;base64,${btoa(binary)}`;
};

const DirectedSoundLayer = ({spec}: {spec: ResearchVideoSpec}) => {
  if (!spec.directedTimeline) return null;
  return <Fragment>{spec.directedTimeline.entries.flatMap((entry) => entry.sound.map((cue) => <Sequence key={cue.id} from={cue.startFrame} durationInFrames={Math.max(1, cue.endFrame - cue.startFrame)} name={`${entry.beatId} ${cue.kind ?? 'sound'}`}><SafeAudio src={proceduralSoundDataUri(cue.kind ?? 'tick')} volume={Math.pow(10, (cue.gainDb ?? -24) / 20)}/></Sequence>))}</Fragment>;
};

export const DirectedResearchVideo = ({spec}: {spec: ResearchVideoSpec}) => {
  if (spec.director?.schemaVersion !== 1 || !spec.directedTimeline) return null;
  return <AbsoluteFill style={{backgroundColor:researchTheme.colors.surface}}>
    <ResearchFontLoader/>
    {spec.scenes.map((scene, index) => {
      const entry = spec.timeline.entries[index];
      const directed = spec.directedTimeline?.entries[index];
      if (!entry || !directed) return null;
      const durationInFrames = entry.endFrame - entry.startFrame;
      const localCues = directed.motion.map((cue) => ({...cue, startFrame:cue.startFrame-entry.startFrame, endFrame:cue.endFrame-entry.startFrame}));
      return <Sequence key={scene.id} from={entry.startFrame} durationInFrames={durationInFrames} name={`${scene.id} directed`}><DirectedScene scene={scene} cues={localCues} transitionIn={directed.transitionIn} transitionOut={directed.transitionOut} durationInFrames={durationInFrames}/></Sequence>;
    })}
    <ResearchSubtitleLayer spec={spec}/>
    <ResearchAudioLayer spec={spec}/>
    <DirectedSoundLayer spec={spec}/>
  </AbsoluteFill>;
};

export const ResearchVideo = (spec: ResearchVideoSpec) => {
  if (spec.director?.schemaVersion === 2 && spec.motionProgram) {
    return <AbsoluteFill style={{backgroundColor: researchTheme.colors.surface}}><DirectedResearchVideoV2 spec={spec}/><ResearchSubtitleLayer spec={spec}/><ResearchAudioLayer spec={spec}/></AbsoluteFill>;
  }
  if (spec.director?.schemaVersion === 1 && spec.directedTimeline) {
    return <AbsoluteFill style={{backgroundColor: researchTheme.colors.surface}}><DirectedResearchVideo spec={spec}/></AbsoluteFill>;
  }
  return <AbsoluteFill style={{backgroundColor: researchTheme.colors.surface}}>
    <ResearchFontLoader />
    {spec.scenes.map((scene, index) => {
      const entry = spec.timeline.entries[index];
      if (!entry) return null;
      const SceneRenderer = sceneRegistry[scene.kind];
      return (
        <Sequence
          key={scene.id}
          from={entry.startFrame}
          durationInFrames={entry.endFrame - entry.startFrame}
          name={`${scene.id} ${scene.title}`}
        >
          <SceneRenderer scene={scene} />
        </Sequence>
      );
    })}
    <ResearchSubtitleLayer spec={spec} />
    <ResearchAudioLayer spec={spec} />
  </AbsoluteFill>;
};
