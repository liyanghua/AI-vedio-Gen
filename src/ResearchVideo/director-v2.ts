import {z} from 'zod';
import type {PlanningBundleV2, VisualBeat} from '../../shared/contracts';
import {directorSpecSchema, getSemanticAnchors} from './director';
import {
  intentionalHoldSchema,
  recipeBindingSchema,
  safeDirectorIdSchema,
  sha256Schema,
  soundPatternSchema,
  transitionRecipeBindingSchema,
  type RecipeBinding,
} from './recipes/contracts';
import {getCompatibleRecipes, getRecipe, getRegistryVersion, validateRegistry} from './recipes/registry';

const styleProfileSchema = z.object({
  name: z.literal('Editorial Systems'),
  background: z.enum(['neutral-light', 'neutral-dark']).optional(),
  structureTone: z.enum(['ink', 'soft', 'high-contrast']).optional(),
  signalColor: z.enum(['blue', 'cyan', 'green', 'amber', 'red']).optional(),
  positiveColor: z.enum(['green', 'blue', 'cyan']).optional(),
  negativeColor: z.enum(['red', 'amber']).optional(),
  density: z.enum(['compact', 'balanced', 'spacious']),
  subtitlePlacement: z.enum(['contextual-bottom', 'bottom', 'contextual']).optional(),
  motionCharacter: z.enum(['precise', 'calm', 'energetic']).optional(),
}).strict();

export const directorSpecV2Schema = z.object({
  schemaVersion: z.literal(2),
  projectId: z.string().regex(/^[a-z0-9][a-z0-9-]{1,62}$/u),
  planningHash: sha256Schema,
  registryVersion: z.string().regex(/^[a-z0-9][a-z0-9.-]{0,63}$/u),
  styleProfile: styleProfileSchema,
  chapters: z.array(z.object({chapterId: safeDirectorIdSchema, intent: z.string().trim().min(1).max(240).optional(), motif: z.enum(['grid', 'flow', 'layers', 'network', 'editorial']).optional(), pacing: z.enum(['measured', 'progressive', 'decisive']), spatialModel: z.enum(['centered', 'left-to-right', 'radial', 'stacked']).optional()}).strict()).min(1).max(10),
  beats: z.array(z.object({
    beatId: safeDirectorIdSchema,
    recipe: recipeBindingSchema,
    continuityIn: transitionRecipeBindingSchema,
    continuityOut: transitionRecipeBindingSchema,
    soundPattern: soundPatternSchema,
    intentionalHolds: z.array(intentionalHoldSchema).max(2),
  }).strict()).min(12).max(18),
}).strict();

export const directorSpecAnyVersionSchema = z.union([directorSpecSchema, directorSpecV2Schema]);
export type DirectorSpecV2 = z.infer<typeof directorSpecV2Schema>;

export type DirectorV2Issue = {
  code: 'PLANNING_HASH' | 'REGISTRY_VERSION' | 'CHAPTER_MISMATCH' | 'BEAT_MISMATCH' | 'UNKNOWN_RECIPE' | 'RECIPE_INCOMPATIBLE' | 'ANCHOR_BINDING_INVALID' | 'RECIPE_PARAMETERS_INVALID' | 'RECIPE_PHASE_INVALID' | 'TRANSITION_ADJACENCY' | 'ADJACENT_RECIPE_FAMILY' | 'RECIPE_USAGE_LIMIT';
  beatId: string;
  message: string;
};

export const createRecipeBinding = (beat: VisualBeat, recipeId: string): RecipeBinding => {
  const definition = getRecipe(recipeId);
  if (!definition || definition.kind !== 'beat') throw new TypeError(`Unknown Beat recipe: ${recipeId}`);
  const anchors = getSemanticAnchors(beat);
  const detailAnchors = anchors.filter((anchor) => !['title', 'primary-value'].includes(anchor));
  const anchorBindings = Object.fromEntries(definition.anchorSlots.map((slot, index) => {
    if (slot === 'title') return [slot, 'title'];
    if (slot === 'primary') return [slot, detailAnchors[0] ?? 'primary-value'];
    if (slot === 'secondary') return [slot, detailAnchors[1] ?? detailAnchors[0] ?? 'primary-value'];
    return [slot, detailAnchors[index - 1] ?? detailAnchors.at(-1) ?? 'primary-value'];
  }));
  return recipeBindingSchema.parse({recipeId: definition.id, recipeVersion: 1, anchorBindings, parameters: definition.defaultParameters});
};

const cut = (fromBeatId: string | null, toBeatId: string | null) => transitionRecipeBindingSchema.parse({
  recipeId: 'cut',
  recipeVersion: 1,
  fromBeatId,
  toBeatId,
  anchorBindings: {},
  parameters: {durationSeconds: 0},
  reason: fromBeatId && toBeatId ? '显式硬切，保持旁白节奏。' : '视频边界。',
});

export const createDirectorSpecV2 = (planning: PlanningBundleV2, planningHash: string): DirectorSpecV2 => {
  let previousFamily: string | null = null;
  const usage = new Map<string, number>();
  const selected = planning.beats.map((beat) => {
    const compatible = getCompatibleRecipes(beat);
    const definition = compatible.find((recipe) =>
      recipe.family !== previousFamily &&
      (usage.get(recipe.id) ?? 0) < recipe.usageLimits.maxPerVideo,
    ) ?? compatible.find((recipe) => (usage.get(recipe.id) ?? 0) < recipe.usageLimits.maxPerVideo) ?? compatible[0];
    if (!definition) throw new TypeError(`No compatible recipe for ${beat.id}.`);
    previousFamily = definition.family;
    usage.set(definition.id, (usage.get(definition.id) ?? 0) + 1);
    return createRecipeBinding(beat, definition.id);
  });
  return directorSpecV2Schema.parse({
    schemaVersion: 2,
    projectId: planning.brief.projectId,
    planningHash,
    registryVersion: getRegistryVersion(),
    styleProfile: {name: 'Editorial Systems', background: 'neutral-light', structureTone: 'ink', signalColor: 'blue', positiveColor: 'green', negativeColor: 'red', density: 'balanced', subtitlePlacement: 'contextual-bottom', motionCharacter: 'precise'},
    chapters: planning.chapters.map((chapter, index) => ({chapterId: chapter.id, intent: chapter.purpose, motif: index % 2 === 0 ? 'grid' : 'flow', pacing: index === planning.chapters.length - 1 ? 'decisive' : 'progressive', spatialModel: 'centered'})),
    beats: planning.beats.map((beat, index) => ({
      beatId: beat.id,
      recipe: selected[index],
      continuityIn: cut(planning.beats[index - 1]?.id ?? null, beat.id),
      continuityOut: cut(beat.id, planning.beats[index + 1]?.id ?? null),
      soundPattern: {events: [{id: `${beat.id}-pulse`, phase: 'action', kind: 'pulse', gainDb: -24, narrationCueId: beat.narrationCues[0]?.id}]},
      intentionalHolds: [{atSeconds: Math.max(0, beat.plannedDurationSeconds - 0.6), durationSeconds: 0.5, reason: '结论阅读'}],
    })),
  });
};

const phaseIssue = (binding: RecipeBinding): boolean => {
  if (!binding.phaseOverrides) return false;
  const ranges = ['anticipation', 'action', 'settle', 'hold'].flatMap((phase) => {
    const value = binding.phaseOverrides?.[phase as keyof typeof binding.phaseOverrides];
    return value ? [value] : [];
  });
  return ranges.some((range, index) => index > 0 && range.startRatio < ranges[index - 1]!.endRatio);
};

export const validateDirectorSpecV2 = (planning: PlanningBundleV2, director: DirectorSpecV2, expectedPlanningHash = director.planningHash): DirectorV2Issue[] => {
  const issues: DirectorV2Issue[] = [];
  const add = (code: DirectorV2Issue['code'], beatId: string, message: string) => issues.push({code, beatId, message});
  if (director.planningHash !== expectedPlanningHash) add('PLANNING_HASH', planning.beats[0]?.id ?? 'planning', 'DirectorSpec planning Hash is stale.');
  if (director.registryVersion !== getRegistryVersion() || validateRegistry().length > 0) add('REGISTRY_VERSION', planning.beats[0]?.id ?? 'planning', 'Recipe registry version is unavailable or invalid.');
  const chapterIds = new Set(planning.chapters.map((chapter) => chapter.id));
  if (director.chapters.length !== chapterIds.size || director.chapters.some((chapter) => !chapterIds.has(chapter.chapterId))) add('CHAPTER_MISMATCH', planning.beats[0]?.id ?? 'planning', 'Director chapters must match PlanningBundle chapters.');
  const counts = new Map<string, number>();
  planning.beats.forEach((beat, index) => {
    const direction = director.beats[index];
    if (!direction || direction.beatId !== beat.id) { add('BEAT_MISMATCH', beat.id, 'Director Beat order must match PlanningBundle.'); return; }
    const definition = getRecipe(direction.recipe.recipeId);
    if (!definition || definition.kind !== 'beat') { add('UNKNOWN_RECIPE', beat.id, `Unknown recipe ${direction.recipe.recipeId}.`); return; }
    if (!definition.compatibleSceneKinds.includes(beat.visualData.kind) || beat.plannedDurationSeconds < definition.durationRangeSeconds[0] || beat.plannedDurationSeconds > definition.durationRangeSeconds[1]) add('RECIPE_INCOMPATIBLE', beat.id, `${definition.id} is incompatible with ${beat.visualData.kind}.`);
    const anchors = new Set(getSemanticAnchors(beat));
    if (definition.anchorSlots.some((slot) => !direction.recipe.anchorBindings[slot]) || Object.values(direction.recipe.anchorBindings).some((anchor) => !anchors.has(anchor))) add('ANCHOR_BINDING_INVALID', beat.id, 'Recipe anchor bindings are incomplete or unknown.');
    if (!recipeBindingSchema.safeParse(direction.recipe).success) add('RECIPE_PARAMETERS_INVALID', beat.id, 'Recipe parameters are invalid.');
    if (phaseIssue(direction.recipe)) add('RECIPE_PHASE_INVALID', beat.id, 'Recipe phases overlap.');
    const expectedPrevious = planning.beats[index - 1]?.id ?? null;
    const expectedNext = planning.beats[index + 1]?.id ?? null;
    if (direction.continuityIn.fromBeatId !== expectedPrevious || direction.continuityIn.toBeatId !== beat.id || direction.continuityOut.fromBeatId !== beat.id || direction.continuityOut.toBeatId !== expectedNext) add('TRANSITION_ADJACENCY', beat.id, 'Transition contracts must connect adjacent Beats.');
    const previous = director.beats[index - 1];
    const previousDefinition = previous ? getRecipe(previous.recipe.recipeId) : null;
    if (previousDefinition?.family === definition.family) add('ADJACENT_RECIPE_FAMILY', beat.id, `Adjacent Beats use ${definition.family}.`);
    const count = (counts.get(definition.id) ?? 0) + 1;
    counts.set(definition.id, count);
    if (count > definition.usageLimits.maxPerVideo) add('RECIPE_USAGE_LIMIT', beat.id, `${definition.id} exceeds its usage limit.`);
  });
  if (director.beats.length !== planning.beats.length) add('BEAT_MISMATCH', planning.beats[0]?.id ?? 'planning', 'Director Beat count must match PlanningBundle.');
  return issues;
};
