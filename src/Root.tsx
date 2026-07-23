import {Composition} from 'remotion';
import {BrandOperationsWhitepaper} from './BrandOperations/BrandOperationsWhitepaper';
import {
  brandOperationsDefaults,
  brandOperationsSchema,
} from './BrandOperations/schema';
import {
  BRAND_OPERATIONS_FPS,
  brandOperationsTimeline,
} from './BrandOperations/timeline';
import {MotionKitIntro} from './MotionKitIntro/MotionKitIntro';
import {motionKitDefaults, motionKitSchema} from './MotionKitIntro/schema';
import {
  calculateResearchVideoMetadata,
  ResearchVideo,
} from './ResearchVideo/ResearchVideo';
import {
  researchVideoDefaults,
  researchVideoStudioSchema,
  type ResearchVideoSpec,
} from './ResearchVideo/schema';
import {RecipeFixturePreview, recipeFixturePreviewDefaults, recipeFixturePreviewSchema} from './ResearchVideo/RecipeFixturePreview';

export const RemotionRoot = () => {
  return (
    <>
      <Composition
        id="MotionKitIntro"
        component={MotionKitIntro}
        durationInFrames={180}
        fps={30}
        width={1920}
        height={1080}
        schema={motionKitSchema}
        defaultProps={motionKitDefaults}
      />
      <Composition
        id="BrandOperationsWhitepaper"
        component={BrandOperationsWhitepaper}
        durationInFrames={brandOperationsTimeline.durationInFrames}
        fps={BRAND_OPERATIONS_FPS}
        width={1920}
        height={1080}
        schema={brandOperationsSchema}
        defaultProps={brandOperationsDefaults}
      />
      <Composition<typeof researchVideoStudioSchema, ResearchVideoSpec>
        id="ResearchVideo"
        component={ResearchVideo}
        schema={researchVideoStudioSchema}
        defaultProps={researchVideoDefaults}
        calculateMetadata={calculateResearchVideoMetadata}
      />
      <Composition
        id="ShotRecipePreview"
        component={RecipeFixturePreview}
        durationInFrames={180}
        fps={30}
        width={1920}
        height={1080}
        schema={recipeFixturePreviewSchema}
        defaultProps={recipeFixturePreviewDefaults}
      />
    </>
  );
};
