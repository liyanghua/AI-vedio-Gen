import {readFileSync} from 'node:fs';
import {describe, expect, it} from 'vitest';

const sceneSources = [
  'HookScene.tsx',
  'StructuralGapScene.tsx',
  'DefinitionScene.tsx',
  'AssetsScene.tsx',
  'ObjectiveScene.tsx',
  'LoopScene.tsx',
  'AuthorizationScene.tsx',
  'SystemScene.tsx',
  'CaseScene.tsx',
  'RoadmapScene.tsx',
  'ConclusionScene.tsx',
].map((fileName) =>
  readFileSync(new URL(fileName, import.meta.url), 'utf8'),
);

describe('scene copy boundary', () => {
  it('keeps visible Chinese copy in typed data modules instead of scene JSX', () => {
    for (const source of sceneSources) {
      expect(source).not.toMatch(/[\u3400-\u9fff]/u);
    }
  });
});
