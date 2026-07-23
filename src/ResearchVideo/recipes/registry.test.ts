import {describe, expect, it} from 'vitest';
import {beatRecipeIds, recipeFamilies, transitionRecipeIds} from './contracts';
import {getRecipe, getRecipeParameterControls, getRegistryVersion, listRecipes, validateRegistry} from './registry';
import {listRecipeFixtures} from './fixtures';

describe('ShotRecipeRegistry', () => {
  it('contains the complete unique versioned catalog', () => {
    const recipes = listRecipes();
    const ids = recipes.map((recipe) => recipe.id);
    expect(recipes).toHaveLength(18);
    expect(new Set(ids)).toHaveLength(18);
    expect(ids).toEqual(expect.arrayContaining([...beatRecipeIds, ...transitionRecipeIds]));
    expect(recipes.filter((recipe) => recipe.kind === 'beat')).toHaveLength(16);
    expect(recipes.filter((recipe) => recipe.kind === 'transition')).toHaveLength(2);
    expect(new Set(recipes.map((recipe) => recipe.family))).toEqual(new Set(recipeFamilies));
    expect(recipes.every((recipe) => recipe.version === 1)).toBe(true);
    expect(recipes.every((recipe) => /^.{2,20}$/u.test(recipe.displayName))).toBe(true);
    expect(new Set(recipes.map((recipe) => recipe.displayName))).toHaveLength(18);
    expect(getRegistryVersion()).toBe('research-explainer-1');
  });

  it('has bounded defaults, fallbacks, phases, fixtures, QA frames and attribution', () => {
    expect(validateRegistry()).toEqual([]);
    for (const recipe of listRecipes()) {
      expect(recipe.fixtureId).toMatch(/^[a-z0-9-]+-v1$/u);
      expect(recipe.parameterSchemaId).toBe(`${recipe.id}@1`);
      expect(recipe.attribution.length).toBeGreaterThan(4);
      expect(recipe.qaFrameRatios[0]).toBeLessThan(recipe.qaFrameRatios[1]);
      expect(recipe.qaFrameRatios[1]).toBeLessThanOrEqual(1);
      expect(Object.values(recipe.phases).reduce((sum, value) => sum + value, 0)).toBeCloseTo(1);
      expect(recipe.fallbackRecipeId === 'cut' || getRecipe(recipe.fallbackRecipeId)).toBeTruthy();
      expect(JSON.stringify(recipe)).not.toMatch(/https?:|\.tsx|javascript:|<script|cssText/iu);
    }
  });

  it('provides one local no-network loop fixture for every recipe', () => {
    const fixtures = listRecipeFixtures();
    expect(fixtures).toHaveLength(18);
    expect(new Set(fixtures.map((fixture) => fixture.recipeId))).toEqual(new Set(listRecipes().map((recipe) => recipe.id)));
    expect(fixtures.every((fixture) => fixture.durationInFrames === 180 && fixture.externalAssets.length === 0)).toBe(true);
  });

  it('exposes bounded editor controls for every persisted Beat recipe parameter', () => {
    for (const recipe of listRecipes().filter((item) => item.kind === 'beat')) {
      const controls = getRecipeParameterControls(recipe.id);
      expect(Object.keys(controls).sort()).toEqual(Object.keys(recipe.defaultParameters).sort());
      for (const [name, value] of Object.entries(recipe.defaultParameters)) {
        const control = controls[name];
        expect(control).toBeDefined();
        if (control?.type === 'number' || control?.type === 'integer') {
          expect(value).toEqual(expect.any(Number));
          expect(value as number).toBeGreaterThanOrEqual(control.min);
          expect(value as number).toBeLessThanOrEqual(control.max);
          expect(control.step).toBeGreaterThan(0);
        } else if (control?.type === 'select') {
          expect(control.options).toContain(value);
          expect(control.options.length).toBeGreaterThan(1);
        } else {
          expect(value).toEqual(expect.any(Boolean));
        }
      }
    }
  });
});
