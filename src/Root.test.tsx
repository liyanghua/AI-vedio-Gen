import {Children, Fragment, isValidElement, type ReactNode} from 'react';
import {describe, expect, it} from 'vitest';
import {RemotionRoot} from './Root';
import {
  brandOperationsDefaults,
  brandOperationsSchema,
} from './BrandOperations/schema';
import {brandOperationsTimeline} from './BrandOperations/timeline';
import {
  calculateResearchVideoMetadata,
} from './ResearchVideo/ResearchVideo';
import {
  recipeFixturePreviewDefaults,
  recipeFixturePreviewSchema,
} from './ResearchVideo/RecipeFixturePreview';
import {
  researchVideoDefaults,
  researchVideoStudioSchema,
} from './ResearchVideo/schema';

type CompositionProps = {
  id?: string;
  durationInFrames?: number;
  fps?: number;
  width?: number;
  height?: number;
  schema?: unknown;
  defaultProps?: unknown;
  calculateMetadata?: unknown;
};

const getCompositions = () => {
  const root = RemotionRoot();
  const children: ReactNode =
    root.type === Fragment
      ? (root.props as {children: ReactNode}).children
      : root;

  return Children.toArray(children)
    .filter(isValidElement)
    .map((element) => element.props as CompositionProps);
};

describe('RemotionRoot', () => {
  it('preserves existing compositions and registers ResearchVideo', () => {
    expect(getCompositions().map((composition) => composition.id)).toEqual([
      'MotionKitIntro',
      'BrandOperationsWhitepaper',
      'ResearchVideo',
      'ShotRecipePreview',
    ]);
  });

  it('uses the approved whitepaper video and props metadata', () => {
    const whitepaper = getCompositions().find(
      (composition) => composition.id === 'BrandOperationsWhitepaper',
    );

    expect(whitepaper).toMatchObject({
      durationInFrames: brandOperationsTimeline.durationInFrames,
      fps: 30,
      width: 1920,
      height: 1080,
      schema: brandOperationsSchema,
      defaultProps: brandOperationsDefaults,
    });
  });

  it('registers ResearchVideo with generic defaults and dynamic metadata', () => {
    const researchVideo = getCompositions().find(
      (composition) => composition.id === 'ResearchVideo',
    );

    expect(researchVideo).toMatchObject({
      schema: researchVideoStudioSchema,
      defaultProps: researchVideoDefaults,
      calculateMetadata: calculateResearchVideoMetadata,
    });
  });

  it('registers the bounded Shot Recipe fixture preview', () => {
    const shotRecipePreview = getCompositions().find(
      (composition) => composition.id === 'ShotRecipePreview',
    );

    expect(shotRecipePreview).toMatchObject({
      durationInFrames: 180,
      fps: 30,
      width: 1920,
      height: 1080,
      schema: recipeFixturePreviewSchema,
      defaultProps: recipeFixturePreviewDefaults,
    });
  });
});
