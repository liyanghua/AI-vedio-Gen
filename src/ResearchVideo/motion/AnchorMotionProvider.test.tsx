import {describe, expect, it} from 'vitest';
import type {VisualBeat} from '../../../shared/contracts';
import {listBeatAnchorDescriptors} from './AnchorMotionProvider';

const beat = (visualData: VisualBeat['visualData']): VisualBeat => ({id: 'beat-1', chapterId: 'chapter-1', purpose: '解释', message: '结论', narrationCues: [{id: 'cue-1', spokenText: '解释。', captionText: '解释'}], sourceClaimIds: ['claim-1'], plannedDurationSeconds: 6, visualStrategy: 'infographic', visualData, assetRequest: null});

describe('AnchorMotionProvider', () => {
  it.each([
    ['hook', {kind: 'hook', keyMessage: '问题'}, ['title', 'primary-value', 'message']],
    ['statement', {kind: 'statement', body: '结论'}, ['title', 'primary-value', 'message']],
    ['comparison', {kind: 'comparison', left: {label: '前', items: ['A']}, right: {label: '后', items: ['B']}}, ['left', 'right']],
    ['cards', {kind: 'cards', cards: [{title: 'A', body: '甲'}, {title: 'B', body: '乙'}]}, ['card-1', 'card-2']],
    ['network', {kind: 'network', nodes: [{id: 'node-a', label: 'A'}, {id: 'node-b', label: 'B'}], edges: [{from: 'node-a', to: 'node-b'}]}, ['node-a', 'node-b']],
    ['chart', {kind: 'chart', series: [{name: 'S', points: [{label: '1', value: 1}, {label: '2', value: 2}]}]}, ['series-1']],
    ['process', {kind: 'process', steps: [{title: 'A', description: '甲'}, {title: 'B', description: '乙'}]}, ['step-1', 'step-2']],
    ['layers', {kind: 'layers', layers: [{label: 'A', detail: '甲'}, {label: 'B', detail: '乙'}]}, ['layer-1', 'layer-2']],
    ['calculation', {kind: 'calculation', inputs: [{label: 'A', value: 1}], formulaLabel: 'A=1', result: {label: 'R', value: 1}}, ['inputs', 'result']],
    ['roadmap', {kind: 'roadmap', milestones: [{label: 'A', description: '甲'}, {label: 'B', description: '乙'}]}, ['milestone-1', 'milestone-2']],
    ['conclusion', {kind: 'conclusion', summary: '总结'}, ['message']],
  ] as const)('lists stable unique semantic anchors for %s', (_kind, visualData, expected) => {
    const descriptors = listBeatAnchorDescriptors(beat(visualData as VisualBeat['visualData']));
    const ids = descriptors.map((descriptor) => descriptor.id);
    expect(ids).toEqual(expect.arrayContaining(['title', 'primary-value', ...expected]));
    expect(new Set(ids).size).toBe(ids.length);
    expect(descriptors.every((descriptor) => typeof descriptor.textBearing === 'boolean' && typeof descriptor.safeForCameraFocus === 'boolean')).toBe(true);
  });
});
