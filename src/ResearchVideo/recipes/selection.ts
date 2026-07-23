import type {PlanningBundleV2} from '../../../shared/contracts';
import {createRecipeBinding} from '../director-v2';
import type {RecipeFamily, RecipeRecommendation} from './contracts';
import {getCompatibleRecipes} from './registry';

export type BeatRecipeFamily = Exclude<RecipeFamily, 'transition'>;
export type RankedRecipeRecommendation = RecipeRecommendation & {family: BeatRecipeFamily};

export interface RecommendRecipesInput {
  planning: PlanningBundleV2;
  beatIndex: number;
  previousFamily: BeatRecipeFamily | null;
  usage: Record<string, number>;
  modelAvailable: boolean;
  humanFeedback?: Record<string, number>;
}

const isNumericRecipe = (recipeId: string) => ['axis-rescale', 'metric-roll-resolve'].includes(recipeId);

const scoreRecipe = ({family, previousFamily, feedback}: {family: BeatRecipeFamily; previousFamily: BeatRecipeFamily | null; feedback: number}) => {
  const semantic = 35;
  const purpose = 20;
  const energy = 15;
  const continuity = previousFamily === null ? 15 : 12;
  const diversity = family === previousFamily ? 0 : 10;
  const history = Math.max(0, Math.min(5, feedback));
  return semantic + purpose + energy + continuity + diversity + history;
};

export const recommendRecipes = (input: RecommendRecipesInput): RankedRecipeRecommendation[] => {
  const beat = input.planning.beats[input.beatIndex];
  if (!beat) return [];
  const numericClaimIds = new Set(input.planning.claims.filter((claim) => claim.claimType === 'number').map((claim) => claim.id));
  const hasNumericClaim = beat.sourceClaimIds.some((claimId) => numericClaimIds.has(claimId));
  const candidates = getCompatibleRecipes(beat).filter((recipe) =>
    recipe.kind === 'beat' &&
    recipe.family !== input.previousFamily &&
    (input.usage[recipe.id] ?? 0) < recipe.usageLimits.maxPerVideo &&
    (!isNumericRecipe(recipe.id) || hasNumericClaim),
  );
  const ranked = candidates.map((recipe, registryIndex): RankedRecipeRecommendation & {registryIndex: number} => {
    const family = recipe.family as BeatRecipeFamily;
    const score = scoreRecipe({family, previousFamily: input.previousFamily, feedback: input.humanFeedback?.[recipe.id] ?? 2.5});
    const warnings = [
      ...(!input.modelAvailable ? ['MODEL_RECOMMENDATION_UNAVAILABLE'] : []),
      ...(score < 65 ? ['LOW_RECIPE_CONFIDENCE'] : []),
      ...(beat.plannedDurationSeconds - recipe.durationRangeSeconds[0] < 0.25 || recipe.durationRangeSeconds[1] - beat.plannedDurationSeconds < 0.25 ? ['RECIPE_NEAR_DURATION_LIMIT'] : []),
    ];
    return {
      beatId: beat.id,
      recipeId: recipe.id as RankedRecipeRecommendation['recipeId'],
      family,
      score,
      reasons: [
        `兼容 ${beat.visualData.kind} 场景和 ${beat.plannedDurationSeconds} 秒时长。`,
        `使用 ${recipe.family} 配方表达：${recipe.purpose}。`,
        `绑定 ${recipe.anchorSlots.length} 个语义 anchor。`,
      ],
      warnings,
      proposedBinding: createRecipeBinding(beat, recipe.id),
      registryIndex,
    };
  }).sort((left, right) => right.score - left.score || left.registryIndex - right.registryIndex);

  const selected: RankedRecipeRecommendation[] = [];
  const families = new Set<BeatRecipeFamily>();
  for (const candidate of ranked) {
    if (families.has(candidate.family)) continue;
    const recommendation: RankedRecipeRecommendation = {
      beatId: candidate.beatId,
      recipeId: candidate.recipeId,
      family: candidate.family,
      score: candidate.score,
      reasons: candidate.reasons,
      warnings: candidate.warnings,
      proposedBinding: candidate.proposedBinding,
    };
    selected.push(recommendation);
    families.add(candidate.family);
    if (selected.length === 3) break;
  }
  return selected;
};
