import metadata from '../../public/brand-operations/audio/narration/metadata.json';
import type {BrandOperationsSceneId} from './content';

export type BrandNarrationAsset = {
  sceneId: BrandOperationsSceneId;
  file: string;
  sourceFile: string;
  sourceDurationSeconds: number;
  tempo: number;
  finalDurationSeconds: number;
  sourceSha256: string;
  finalSha256: string;
  aiGenerated: boolean;
};

export type BrandNarrationTimelineManifest = {
  fps: number;
  narrationTailBufferFrames: number;
  compositionDurationInFrames: number;
  compositionDurationSeconds: number;
  scenes: Array<{
    sceneId: BrandOperationsSceneId;
    startFrame: number;
    endFrame: number;
    durationInFrames: number;
    storyboardDurationInFrames: number;
    narrationDurationInFrames: number;
    narrationTailFrames: number;
  }>;
};

const assets = metadata.scenes as BrandNarrationAsset[];

export const brandNarrationAssets = Object.freeze(assets);

export const brandNarrationAssetByScene = Object.freeze(
  Object.fromEntries(assets.map((asset) => [asset.sceneId, asset])) as Record<
    BrandOperationsSceneId,
    BrandNarrationAsset
  >,
);

export const brandNarrationDurationsSeconds = Object.freeze(
  Object.fromEntries(
    assets.map((asset) => [asset.sceneId, asset.finalDurationSeconds]),
  ) as Record<BrandOperationsSceneId, number>,
);

export const brandNarrationTimelineManifest = Object.freeze(
  metadata.timeline as BrandNarrationTimelineManifest,
);
