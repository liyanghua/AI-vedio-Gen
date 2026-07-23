import {
  brandOperationsScenes,
  type BrandOperationsSceneContent,
  type BrandOperationsSceneId,
} from './content';
import {
  brandNarrationDurationsSeconds,
  brandNarrationTimelineManifest,
} from './narrationManifest';

export const BRAND_OPERATIONS_FPS = 30;
export const NARRATION_TAIL_BUFFER_FRAMES = 12;

export type NarrationDurationsSeconds = Partial<
  Record<BrandOperationsSceneId, number>
>;

export type BrandOperationsTimelineScene = {
  content: BrandOperationsSceneContent;
  startFrame: number;
  endFrame: number;
  durationInFrames: number;
};

export type BrandOperationsTimeline = {
  fps: number;
  durationInFrames: number;
  scenes: readonly BrandOperationsTimelineScene[];
};

export type SubtitleCue = {
  text: string;
  startFrame: number;
  endFrame: number;
};

type TimelineOptions = {
  fps?: number;
  narrationDurationsSeconds?: NarrationDurationsSeconds;
};

export const secondsToFrames = (
  seconds: number,
  fps = BRAND_OPERATIONS_FPS,
) => Math.round(seconds * fps);

export const buildBrandOperationsTimeline = ({
  fps = BRAND_OPERATIONS_FPS,
  narrationDurationsSeconds = {},
}: TimelineOptions = {}): BrandOperationsTimeline => {
  let cursor = 0;

  const scenes = brandOperationsScenes.map((content) => {
    const sourceDuration = secondsToFrames(
      content.endSeconds - content.startSeconds,
      fps,
    );
    const measuredSeconds = narrationDurationsSeconds[content.id];
    const measuredFrames =
      measuredSeconds === undefined ? 0 : Math.ceil(measuredSeconds * fps);
    const durationInFrames = Math.max(
      sourceDuration,
      measuredFrames + NARRATION_TAIL_BUFFER_FRAMES,
    );
    const startFrame = cursor;
    const endFrame = startFrame + durationInFrames;

    cursor = endFrame;

    return {content, startFrame, endFrame, durationInFrames};
  });

  return {fps, scenes, durationInFrames: cursor};
};

export const constrainSubtitleCueToScene = (
  scene: BrandOperationsTimelineScene,
  cue: SubtitleCue,
): SubtitleCue => {
  const startFrame = Math.max(
    scene.startFrame,
    Math.min(cue.startFrame, scene.endFrame - 1),
  );
  const endFrame = Math.max(
    startFrame + 1,
    Math.min(cue.endFrame, scene.endFrame),
  );

  return {...cue, startFrame, endFrame};
};

const measuredBrandOperationsTimeline = buildBrandOperationsTimeline({
  narrationDurationsSeconds: brandNarrationDurationsSeconds,
});

if (
  measuredBrandOperationsTimeline.durationInFrames !==
  brandNarrationTimelineManifest.compositionDurationInFrames
) {
  throw new Error('Computed brand timeline does not match narration metadata.');
}
for (const [index, scene] of measuredBrandOperationsTimeline.scenes.entries()) {
  const manifestScene = brandNarrationTimelineManifest.scenes[index];
  if (
    !manifestScene ||
    manifestScene.sceneId !== scene.content.id ||
    manifestScene.startFrame !== scene.startFrame ||
    manifestScene.endFrame !== scene.endFrame ||
    manifestScene.durationInFrames !== scene.durationInFrames
  ) {
    throw new Error(`${scene.content.id} timeline does not match narration metadata.`);
  }
}

export const brandOperationsTimeline = measuredBrandOperationsTimeline;
