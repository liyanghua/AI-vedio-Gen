import {describe, expect, it} from 'vitest';
import {brandOperationsScenes} from './content';
import {
  ScenePlaceholder,
  getSceneComponent,
  getSceneDisplayHeading,
} from './BrandOperationsWhitepaper';
import {DefinitionScene} from './scenes/DefinitionScene';
import {AssetsScene} from './scenes/AssetsScene';
import {HookScene} from './scenes/HookScene';
import {LoopScene} from './scenes/LoopScene';
import {ObjectiveScene} from './scenes/ObjectiveScene';
import {StructuralGapScene} from './scenes/StructuralGapScene';
import {AuthorizationScene} from './scenes/AuthorizationScene';
import {SystemScene} from './scenes/SystemScene';
import {CaseScene} from './scenes/CaseScene';
import {RoadmapScene} from './scenes/RoadmapScene';
import {ConclusionScene} from './scenes/ConclusionScene';

describe('getSceneDisplayHeading', () => {
  it('uses the public title prop for S01 without replacing later scene titles', () => {
    const customTitle = '自定义品牌经营主标题';

    expect(getSceneDisplayHeading(brandOperationsScenes[0]!, customTitle)).toBe(
      customTitle,
    );
    expect(getSceneDisplayHeading(brandOperationsScenes[1]!, customTitle)).toBe(
      '传统模式缺口',
    );
  });
});

describe('getSceneComponent', () => {
  it('routes all 11 scene ids to production scenes without placeholders', () => {
    expect(getSceneComponent('S01')).toBe(HookScene);
    expect(getSceneComponent('S02')).toBe(StructuralGapScene);
    expect(getSceneComponent('S03')).toBe(DefinitionScene);
    expect(getSceneComponent('S04')).toBe(AssetsScene);
    expect(getSceneComponent('S05')).toBe(ObjectiveScene);
    expect(getSceneComponent('S06')).toBe(LoopScene);
    expect(getSceneComponent('S07')).toBe(AuthorizationScene);
    expect(getSceneComponent('S08')).toBe(SystemScene);
    expect(getSceneComponent('S09')).toBe(CaseScene);
    expect(getSceneComponent('S10')).toBe(RoadmapScene);
    expect(getSceneComponent('S11')).toBe(ConclusionScene);
    expect(
      brandOperationsScenes.some(
        (scene) => getSceneComponent(scene.id) === ScenePlaceholder,
      ),
    ).toBe(false);
  });
});
