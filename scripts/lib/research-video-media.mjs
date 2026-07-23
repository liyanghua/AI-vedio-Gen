import {createHash} from 'node:crypto';
import {access, readFile} from 'node:fs/promises';
import path from 'node:path';

export const NARRATION_TAIL_FRAMES = 12;

const durationSecondsWithinFrames = ({durationInFrames, fps}) =>
  Math.floor((durationInFrames / fps) * 1_000) / 1_000;

export const chooseNarrationTempo = ({durationSeconds, plannedSeconds}) =>
  durationSeconds > plannedSeconds * 1.05 ? 1.05 : 1;

export const buildNarrationTimeline = ({fps, scenes, narration}) => {
  let cursor = 0;
  const narrationByScene = new Map(narration.map((entry) => [entry.sceneId, entry]));
  const entries = scenes.map((scene) => {
    const audio = narrationByScene.get(scene.id);
    const plannedFrames = Math.round(scene.plannedDurationSeconds * fps);
    const narrationFrames = audio ? Math.ceil(audio.finalDurationSeconds * fps) : 0;
    const durationInFrames = Math.max(plannedFrames, narrationFrames + NARRATION_TAIL_FRAMES);
    const entry = {sceneId: scene.id, startFrame: cursor, endFrame: cursor + durationInFrames};
    cursor = entry.endFrame;
    return entry;
  });
  return {fps, width: 1920, height: 1080, entries, durationInFrames: cursor};
};

export const deriveRequiredMediaAssets = (spec) => {
  const assets = [];
  const seen = new Set();
  const add = (entry) => {
    if (!entry.file || seen.has(entry.file)) return;
    seen.add(entry.file);
    assets.push(entry);
  };
  for (const scene of spec.scenes ?? []) {
    if (scene.imageAsset) add({kind: 'image', file: scene.imageAsset, sceneId: scene.id});
    if (scene.narrationAsset) add({kind: 'audio', file: scene.narrationAsset, sceneId: scene.id});
  }
  if (spec.musicAsset) add({kind: 'audio', file: spec.musicAsset, sceneId: null});
  return assets;
};

export const buildUpdatedRenderProps = ({spec, narration, musicAsset}) => {
  const timeline = buildNarrationTimeline({
    fps: spec.timeline?.fps ?? 30,
    scenes: spec.scenes,
    narration,
  });
  const narrationByScene = new Map(narration.map((entry) => [entry.sceneId, entry]));
  return {
    ...spec,
    scenes: spec.scenes.map((scene, index) => {
      const narrationEntry = narrationByScene.get(scene.id);
      const timelineEntry = timeline.entries[index];
      const plannedDurationSeconds = timelineEntry
        ? durationSecondsWithinFrames({
            durationInFrames: timelineEntry.endFrame - timelineEntry.startFrame,
            fps: timeline.fps,
          })
        : scene.plannedDurationSeconds;
      const subtitleSegments = narrationEntry?.cueSegments?.length
        ? narrationEntry.cueSegments.map(({text, startSeconds, endSeconds}) => ({text, startSeconds, endSeconds}))
        : scene.subtitleSegments.map((segment, segmentIndex, segments) => (
            narrationEntry && segmentIndex === segments.length - 1
              ? {...segment, endSeconds: Math.max(segment.endSeconds, narrationEntry.finalDurationSeconds)}
              : segment
          ));
      return {
        ...scene,
        plannedDurationSeconds,
        subtitleSegments,
        narrationAsset: narrationEntry?.file,
      };
    }),
    timeline: {
      fps: timeline.fps,
      width: spec.timeline?.width ?? timeline.width,
      height: spec.timeline?.height ?? timeline.height,
      entries: timeline.entries,
    },
    musicAsset,
  };
};

const defaultAssetExists = async (filePath) => {
  try { await access(filePath); return true; } catch { return false; }
};

export const removeUnavailableImages = async ({
  spec,
  publicDirectory,
  assetExists = defaultAssetExists,
}) => {
  const fallbacks = [];
  const scenes = [];
  for (const scene of spec.scenes ?? []) {
    if (!scene.imageAsset || await assetExists(path.join(publicDirectory, scene.imageAsset))) {
      scenes.push(scene);
      continue;
    }
    fallbacks.push({sceneId: scene.id, file: scene.imageAsset});
    const {imageAsset: _unused, ...fallbackScene} = scene;
    void _unused;
    scenes.push(fallbackScene);
  }
  return {spec: {...spec, scenes}, fallbacks};
};

const sha256 = (value) => createHash('sha256').update(value).digest('hex');

const defaultReadAsset = (filePath) => readFile(filePath);

export const validateResearchMediaAssets = async ({
  directory,
  spec,
  ledger,
  readAsset = defaultReadAsset,
  probeAsset,
}) => {
  const issues = [];
  const scenesMissingNarration = (spec.scenes ?? []).filter((scene) => !scene.narrationAsset);
  for (const scene of scenesMissingNarration) {
    issues.push(`${scene.id} narration asset is missing.`);
  }
  if (!spec.musicAsset) issues.push('Background music asset is missing.');

  const ledgerEntries = new Map((ledger?.assets ?? []).map((entry) => [entry.file, entry]));
  const publicDirectory = path.resolve(directory, 'public');
  for (const asset of deriveRequiredMediaAssets(spec)) {
    const absolutePath = path.resolve(publicDirectory, asset.file);
    if (absolutePath !== publicDirectory && !absolutePath.startsWith(`${publicDirectory}${path.sep}`)) {
      issues.push(`${asset.file} escapes the project public directory.`);
      continue;
    }
    const ledgerEntry = ledgerEntries.get(asset.file);
    if (!ledgerEntry) {
      issues.push(`${asset.file} is missing from assets.json.`);
      continue;
    }
    let buffer;
    try {
      buffer = await readAsset(absolutePath);
    } catch {
      issues.push(`${asset.file} is missing or unreadable.`);
      continue;
    }
    if (sha256(buffer) !== ledgerEntry.sha256) {
      issues.push(`${asset.file} hash differs from assets.json.`);
    }
    if (probeAsset) {
      try {
        const probe = await probeAsset(absolutePath);
        const expectedType = asset.kind === 'image' ? 'video' : 'audio';
        if (!(probe.streams ?? []).some((stream) => stream.codec_type === expectedType)) {
          issues.push(`${asset.file} does not contain a decodable ${asset.kind} stream.`);
        }
      } catch {
        issues.push(`${asset.file} could not be decoded.`);
      }
    }
  }
  return {ok: issues.length === 0, issues};
};
