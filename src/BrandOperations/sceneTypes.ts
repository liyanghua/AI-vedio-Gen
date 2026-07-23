import type {BrandOperationsSceneContent} from './content';
import type {BrandOperationsProps} from './schema';

export type BrandOperationsSceneProps = BrandOperationsProps & {
  content: BrandOperationsSceneContent;
  globalStartFrame: number;
  durationInFrames: number;
};
