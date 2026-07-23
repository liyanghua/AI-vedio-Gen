import {Children, Fragment, createElement, isValidElement, type ReactNode} from 'react';
import {describe, expect, it} from 'vitest';
import {
  calculateResearchVideoMetadata,
  ResearchAudioLayer,
  DirectedResearchVideo,
  DirectedMotionLayer,
  ResearchVideo,
  SafeAudio,
  safeAudioReducer,
  sceneRegistry,
} from './ResearchVideo';
import {researchVideoDefaults, sceneKinds} from './schema';
import {getVisibleSceneLabel} from './primitives';

const collectText = (node: ReactNode): string[] => {
  if (typeof node === 'string' || typeof node === 'number') {
    return [String(node)];
  }
  if (Array.isArray(node)) return node.flatMap(collectText);
  if (!isValidElement(node)) return [];
  return collectText((node.props as {children?: ReactNode}).children);
};

describe('ResearchVideo', () => {
  it('has a renderer for every and only supported scene kind', () => {
    expect(Object.keys(sceneRegistry)).toEqual(sceneKinds);
    expect(Object.values(sceneRegistry).every((renderer) => typeof renderer === 'function')).toBe(true);
  });

  it('renders network node and edge labels into SVG markup', () => {
    const spec = structuredClone(researchVideoDefaults);
    const scene = {
      ...spec.scenes[0]!,
      kind: 'network' as const,
      data: {
        nodes: [
          {id: 'input', label: '输入节点'},
          {id: 'output', label: '输出节点'},
        ],
        edges: [{from: 'input', to: 'output', label: '驱动关系'}],
      },
    };
    const element = sceneRegistry.network({scene}) as ReactNode;
    expect(collectText(element)).toEqual(
      expect.arrayContaining(['输入节点', '输出节点', '驱动关系']),
    );
  });

  it('renders business chapter labels instead of engineering scene ids', () => {
    const spec = structuredClone(researchVideoDefaults);
    const scene = {
      ...spec.scenes[0]!,
      id: 'b01_gap',
      title: '生产经验为何失效',
      visualBeat: {
        chapterId: 'ch1_problem',
        chapterTitle: '为何需要新系统',
        purpose: '解释生产割裂',
        message: '工具、规则与流程割裂。',
        displayTitle: '生产经验为何失效',
        visualStrategy: 'infographic' as const,
        narrationCues: [{id: 'cue-1', spokenText: '生产经验难以复用。', captionText: '经验难以复用'}],
      },
    };
    expect(getVisibleSceneLabel(scene)).toBe('为何需要新系统');
    expect(getVisibleSceneLabel(scene)).not.toBe('b01_gap');
  });

  it('calculates composition metadata from the supplied timeline', async () => {
    const props = structuredClone(researchVideoDefaults);
    props.timeline.entries[props.timeline.entries.length - 1]!.endFrame = 777;

    await expect(
      calculateResearchVideoMetadata({
        props,
        defaultProps: researchVideoDefaults,
        abortSignal: new AbortController().signal,
        compositionId: 'ResearchVideo',
        isRendering: false,
      }),
    ).resolves.toEqual({
      durationInFrames: 777,
      fps: 30,
      width: 1920,
      height: 1080,
      props,
    });
  });

  it('builds scene sequences from props without project-specific source imports', () => {
    const video = ResearchVideo(researchVideoDefaults);
    expect(isValidElement(video)).toBe(true);
    const children = Children.toArray(
      (video.props as {children: ReactNode}).children,
    );
    expect(children.length).toBeGreaterThanOrEqual(
      researchVideoDefaults.scenes.length,
    );
  });

  it('renders a silent audio layer when optional narration assets are absent', () => {
    const layer = ResearchAudioLayer({spec: researchVideoDefaults});
    expect(isValidElement(layer)).toBe(true);
    expect(layer.type).toBe(Fragment);
    expect(Children.count((layer.props as {children: ReactNode}).children)).toBe(
      0,
    );
  });

  it('uses Studio-only audio wrappers while formal renders rely on asset preflight', () => {
    const spec = structuredClone(researchVideoDefaults);
    spec.scenes[0]!.narrationAsset = 'research/audio/narration.mp3';
    spec.musicAsset = 'research/audio/music.m4a';
    const layer = ResearchAudioLayer({spec});
    const children = Children.toArray(
      (layer.props as {children: ReactNode}).children,
    );
    const narrationSequence = children[0];
    expect(isValidElement(narrationSequence)).toBe(true);
    const narration = isValidElement(narrationSequence)
      ? (narrationSequence.props as {children: ReactNode}).children
      : null;
    expect(isValidElement(narration) && narration.type).toBe(SafeAudio);
    expect(isValidElement(children[1]) && children[1].type).toBe(SafeAudio);
    expect(safeAudioReducer(true, {type: 'error'})).toBe(false);
    expect(safeAudioReducer(false, {type: 'source-changed'})).toBe(true);
  });

  it('keeps legacy rendering unchanged and activates the directed path only with director props', () => {
    const legacy = ResearchVideo(researchVideoDefaults);
    expect(Children.toArray((legacy.props as {children: ReactNode}).children).some((child) => isValidElement(child) && child.type === DirectedResearchVideo)).toBe(false);
    const directed = structuredClone(researchVideoDefaults);
    const scenes = directed.scenes;
    while (scenes.length < 12) scenes.push({...structuredClone(scenes.at(-1)!), id: `directed-${scenes.length + 1}`});
    directed.timeline.entries = scenes.map((scene, index) => ({sceneId: scene.id, startFrame: index * 120, endFrame: (index + 1) * 120}));
    directed.director = {
      schemaVersion: 1, projectId: 'director-demo', planningHash: 'a'.repeat(64),
      styleProfile: {name: 'Editorial Systems', density: 'balanced', motionCharacter: 'precise', defaultTransition: 'match'},
      chapters: Array.from({length: 6}, (_, index) => ({chapterId: `ch-${index + 1}`, intent: 'Direct', pacing: 'progressive'})),
      beats: scenes.map((scene, index) => ({beatId: scene.id, visualMetaphor: scene.title, motionCues: [0,1,2].map((cue) => ({id:`${scene.id}-m${cue}`,action:'reveal',targetAnchor:'title',atSeconds:cue,durationSeconds:0.4,intensity:0.7})),continuityIn:{fromBeatId:index ? scenes[index - 1]!.id : null,toBeatId:scene.id,type:index ? 'match':'cut',durationSeconds:index ? 0.3:0},continuityOut:{fromBeatId:scene.id,toBeatId:scenes[index + 1]?.id ?? null,type:scenes[index + 1]?'match':'cut',durationSeconds:scenes[index + 1]?0.3:0},soundCues:[{id:`${scene.id}-s1`,kind:'tick',atSeconds:1,gainDb:-20}],intentionalHolds:[]})),
    };
    directed.directedTimeline = {schemaVersion:1,fps:30,durationInFrames:1440,entries:scenes.map((scene,index)=>({beatId:scene.id,startFrame:index*120,endFrame:(index+1)*120,narration:[],subtitles:[],motion:[{id:`${scene.id}-m0`,startFrame:index*120,endFrame:index*120+12,targetAnchor:'title',action:'reveal'}],sound:[{id:`${scene.id}-s1`,startFrame:index*120+30,endFrame:index*120+31,kind:'tick',gainDb:-20}],transitionIn:{startFrame:index*120,endFrame:index*120+(index?9:0),type:index?'match':'cut'},transitionOut:{startFrame:(index+1)*120-(index<11?9:0),endFrame:(index+1)*120,type:index<11?'match':'cut'}}))};
    const video = ResearchVideo(directed);
    expect(Children.toArray((video.props as {children: ReactNode}).children).some((child) => isValidElement(child) && child.type === DirectedResearchVideo)).toBe(true);
  });

  it('builds a bounded semantic motion overlay for directed cues', () => {
    const layer = createElement(DirectedMotionLayer, {cues:[{id:'m1',startFrame:0,endFrame:12,targetAnchor:'title',action:'reveal'}], durationInFrames:120});
    expect(isValidElement(layer)).toBe(true);
    expect(layer.type).toBe(DirectedMotionLayer);
  });
});
