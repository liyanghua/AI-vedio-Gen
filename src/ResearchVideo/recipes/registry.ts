import type {VisualBeat} from '../../../shared/contracts';
import {editorialRecipes} from './definitions/editorial';
import {flowRecipes} from './definitions/flow';
import {modularRecipes} from './definitions/modular';
import {quantitativeRecipes} from './definitions/quantitative';
import {spatialRecipes} from './definitions/spatial';
import {transitionRecipes} from './definitions/transitions';
import {beatRecipeIds, recipeParameterSchemas, transitionRecipeIds, type BeatRecipeId, type ShotRecipeDefinition} from './contracts';

export type RecipeParameterControl =
  | {type: 'number' | 'integer'; min: number; max: number; step: number}
  | {type: 'select'; options: Array<string | number>}
  | {type: 'toggle'};

const number = (min: number, max: number, step = 0.01): RecipeParameterControl => ({type: 'number', min, max, step});
const integer = (min: number, max: number): RecipeParameterControl => ({type: 'integer', min, max, step: 1});
const select = (...options: Array<string | number>): RecipeParameterControl => ({type: 'select', options});

const recipeParameterControls: Record<BeatRecipeId, Record<string, RecipeParameterControl>> = {
  'statement-spotlight': {entryDirection: select('up', 'left', 'right'), focusScale: number(1.03, 1.1), spotlightOpacity: number(0.08, 0.22)},
  'split-text-stagger': {splitAxis: select('horizontal', 'vertical'), staggerSeconds: number(0.08, 0.2), emphasisSide: select('left', 'right', 'balanced')},
  'fragmented-grid-build': {columns: integer(2, 4), scatterRatio: number(0.05, 0.22), resolveMode: select('align', 'converge', 'connect')},
  'card-deal-accumulate': {dealDirection: select('left', 'right', 'bottom'), staggerSeconds: number(0.08, 0.18), finalLayout: select('row', 'grid', 'stack')},
  'list-stack-press': {itemStaggerSeconds: number(0.06, 0.16), compressionRatio: number(0.05, 0.2), activeMode: select('sequential', 'narration')},
  'row-embed': {entryDirection: select('left', 'right'), embedDepthRatio: number(0.02, 0.1), focusPulse: integer(0, 2)},
  'compile-pipeline': {flowDirection: select('left-to-right', 'top-to-bottom'), pulseCount: integer(1, 3), resultScale: number(1.03, 1.1)},
  'diagram-cascade': {cascadeDirection: select('down', 'right', 'radial'), levelStaggerSeconds: number(0.1, 0.22), branchMode: select('breadth-first', 'depth-first')},
  'draw-path-trace': {traceDirection: select('forward', 'reverse'), lineWidth: number(2, 8, 0.5), nodePulse: integer(0, 2)},
  'integration-hub-map': {orbitRadiusRatio: number(0.2, 0.38), connectionStaggerSeconds: number(0.08, 0.18), hubPulse: integer(0, 2)},
  'axis-rescale': {axisMode: select('x', 'y', 'both'), rescaleFactor: number(0.6, 1.8, 0.05), highlightSeries: integer(1, 3)},
  'dot-swarm-regroup': {dotCount: integer(12, 48), clusterCount: integer(2, 5), regroupPattern: select('cluster', 'lanes', 'rank')},
  'comparison-scrub': {scrubAxis: select('horizontal', 'vertical'), dividerStart: number(0.25, 0.45), dividerEnd: number(0.55, 0.75), resolveSide: select('left', 'right', 'balanced')},
  'metric-roll-resolve': {rollRatio: number(0.25, 0.55), decimalPlaces: integer(0, 2), resolveScale: number(1.02, 1.1)},
  'layered-runtime-dolly': {depthScale: number(0.94, 1.1), layerGapRatio: number(0.03, 0.1), focusLayer: integer(1, 5)},
  'timeline-travel': {travelDirection: select('right', 'down'), milestoneStaggerSeconds: number(0.1, 0.22), cameraFollow: select('none', 'soft')},
};

export const SHOT_RECIPE_REGISTRY_VERSION = 'research-explainer-1';
const recipeDisplayNames: Record<(typeof beatRecipeIds)[number] | (typeof transitionRecipeIds)[number], string> = {
  'statement-spotlight': '聚光陈述',
  'split-text-stagger': '分栏文字递进',
  'fragmented-grid-build': '碎片网格构建',
  'card-deal-accumulate': '卡片累积展开',
  'list-stack-press': '列表堆叠收束',
  'row-embed': '行列嵌入',
  'compile-pipeline': '编译管线',
  'diagram-cascade': '图解级联',
  'draw-path-trace': '路径描绘',
  'integration-hub-map': '集成枢纽图',
  'axis-rescale': '坐标轴重标',
  'dot-swarm-regroup': '点阵重组',
  'comparison-scrub': '对比滑动',
  'metric-roll-resolve': '指标滚动收束',
  'layered-runtime-dolly': '分层空间推进',
  'timeline-travel': '时间线巡游',
  'line-carry': '线条接力',
  'shared-element-match': '共享元素匹配',
};
export const shotRecipeRegistry: readonly ShotRecipeDefinition[] = Object.freeze([
  ...editorialRecipes,
  ...modularRecipes,
  ...flowRecipes,
  ...quantitativeRecipes,
  ...spatialRecipes,
  ...transitionRecipes,
].map((recipe) => Object.freeze({...recipe, displayName: recipeDisplayNames[recipe.id], parameterSchemaId: `${recipe.id}@${recipe.version}`})));

const byId = new Map<string, ShotRecipeDefinition>(shotRecipeRegistry.map((recipe) => [recipe.id, recipe]));

export const getRegistryVersion = () => SHOT_RECIPE_REGISTRY_VERSION;
export const listRecipes = () => [...shotRecipeRegistry];
export const getRecipe = (id: string) => byId.get(id) ?? null;
export const getRecipeParameterControls = (id: string): Record<string, RecipeParameterControl> =>
  id in recipeParameterControls ? {...recipeParameterControls[id as BeatRecipeId]} : {};

export const getCompatibleRecipes = (beat: VisualBeat): ShotRecipeDefinition[] => shotRecipeRegistry.filter((recipe) =>
  recipe.kind === 'beat' &&
  recipe.compatibleSceneKinds.includes(beat.visualData.kind) &&
  beat.plannedDurationSeconds >= recipe.durationRangeSeconds[0] &&
  beat.plannedDurationSeconds <= recipe.durationRangeSeconds[1],
);

export const validateRegistry = (): string[] => {
  const issues: string[] = [];
  const ids = new Set<string>();
  for (const recipe of shotRecipeRegistry) {
    if (ids.has(recipe.id)) issues.push(`Duplicate recipe ${recipe.id}.`);
    ids.add(recipe.id);
    if (!byId.has(recipe.fallbackRecipeId) && recipe.fallbackRecipeId !== 'cut') issues.push(`Unknown fallback ${recipe.fallbackRecipeId}.`);
    if (recipe.qaFrameRatios[0] >= recipe.qaFrameRatios[1]) issues.push(`Invalid QA frames for ${recipe.id}.`);
    const phaseTotal = Object.values(recipe.phases).reduce((sum, value) => sum + value, 0);
    if (Math.abs(phaseTotal - 1) > 0.0001) issues.push(`Invalid phase total for ${recipe.id}.`);
    if (recipe.kind === 'beat') {
      const schema = recipeParameterSchemas[recipe.id as BeatRecipeId];
      if (!schema?.safeParse(recipe.defaultParameters).success) issues.push(`Invalid defaults for ${recipe.id}.`);
    }
  }
  for (const id of beatRecipeIds) if (!ids.has(id)) issues.push(`Missing recipe ${id}.`);
  if (shotRecipeRegistry.length !== 18) issues.push(`Expected 18 recipes, received ${shotRecipeRegistry.length}.`);
  return issues;
};
