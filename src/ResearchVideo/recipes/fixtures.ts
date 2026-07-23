import {listRecipes} from './registry';

export interface RecipeFixture {
  fixtureId: string;
  recipeId: string;
  title: string;
  message: string;
  durationInFrames: 180;
  externalAssets: [];
}

export const listRecipeFixtures = (): RecipeFixture[] => listRecipes().map((recipe) => ({
  fixtureId: recipe.fixtureId,
  recipeId: recipe.id,
  title: recipe.id.split('-').map((part) => part[0]?.toUpperCase() + part.slice(1)).join(' '),
  message: recipe.purpose,
  durationInFrames: 180,
  externalAssets: [],
}));

export const getRecipeFixture = (recipeId: string) => listRecipeFixtures().find((fixture) => fixture.recipeId === recipeId) ?? null;
