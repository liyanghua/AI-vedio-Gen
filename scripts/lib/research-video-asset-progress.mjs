import {mkdir, readFile, rename, writeFile} from 'node:fs/promises';
import path from 'node:path';
import {sha256Buffer, sha256Json} from './research-video-files.mjs';

const json = (value) => `${JSON.stringify(value, null, 2)}\n`;

export const sceneAssetInputHash = ({scene, model, voice}) =>
  sha256Json({
    sceneId: scene.id,
    narration: scene.narration,
    plannedDurationSeconds: scene.plannedDurationSeconds,
    model,
    voice,
  });

export const cueAssetInputHash = ({beatId, cue, model, voice}) =>
  sha256Json({
    beatId,
    cueId: cue.id,
    spokenText: cue.spokenText,
    model,
    voice,
  });

export const createAssetBuild = ({
  projectId,
  inputHash,
  model,
  voice,
  scenes,
  timestamp = new Date().toISOString(),
}) => ({
  schemaVersion: 1,
  projectId,
  inputHash,
  model,
  voice,
  stage: 'preflight',
  status: 'pending',
  startedAt: timestamp,
  updatedAt: timestamp,
  scenes: scenes.map((scene, index) => ({
    sceneId: scene.id,
    index,
    total: scenes.length,
    title: scene.title,
    status: 'pending',
    narrationChars: [...scene.narration].length,
    subtitleCount: scene.subtitleSegments.length,
    sourceClaimIds: [...scene.sourceClaimIds],
    attempts: 0,
  })),
  imageFallbacks: [],
});

export const updateAssetBuild = (build, update) => {
  const timestamp = update.timestamp ?? new Date().toISOString();
  const scenes = update.scene
    ? build.scenes.map((scene) =>
        scene.sceneId === update.scene.sceneId ? {...scene, ...update.scene} : scene)
    : build.scenes;
  return {
    ...build,
    stage: update.stage ?? build.stage,
    status: update.status ?? build.status,
    updatedAt: timestamp,
    scenes,
    ...(update.imageFallbacks ? {imageFallbacks: update.imageFallbacks} : {}),
    ...(update.music ? {music: update.music} : {}),
    ...(update.error ? {error: update.error} : {}),
    ...(update.status === 'completed' ? {completedAt: timestamp} : {}),
  };
};

export const writeAssetBuild = async (filePath, build) => {
  const temporary = `${filePath}.tmp-${process.pid}-${Date.now()}`;
  await writeFile(temporary, json(build));
  await rename(temporary, filePath);
};

export const emitAssetProgress = (payload) => {
  process.stdout.write(`RV_PROGRESS ${JSON.stringify(payload)}\n`);
};

export const writeNarrationCache = async ({
  cacheDirectory,
  sceneId,
  inputHash,
  raw,
  final,
  metadata,
}) => {
  await mkdir(cacheDirectory, {recursive: true});
  const rawFile = path.join(cacheDirectory, `${sceneId}.raw.mp3`);
  const finalFile = path.join(cacheDirectory, `${sceneId}.final.mp3`);
  await Promise.all([writeFile(rawFile, raw), writeFile(finalFile, final)]);
  await writeFile(
    path.join(cacheDirectory, `${sceneId}.json`),
    json({
      sceneId,
      inputHash,
      rawSha256: sha256Buffer(raw),
      finalSha256: sha256Buffer(final),
      ...metadata,
    }),
  );
};

export const loadReusableNarration = async ({
  cacheDirectory,
  scene,
  model,
  voice,
  probeDuration,
}) => {
  try {
    const base = path.join(cacheDirectory, scene.id);
    const [metadata, raw, final] = await Promise.all([
      readFile(`${base}.json`, 'utf8').then(JSON.parse),
      readFile(`${base}.raw.mp3`),
      readFile(`${base}.final.mp3`),
    ]);
    if (
      metadata.inputHash !== sceneAssetInputHash({scene, model, voice}) ||
      metadata.rawSha256 !== sha256Buffer(raw) ||
      metadata.finalSha256 !== sha256Buffer(final)
    ) return null;
    const [sourceDurationSeconds, finalDurationSeconds] = await Promise.all([
      probeDuration(`${base}.raw.mp3`),
      probeDuration(`${base}.final.mp3`),
    ]);
    return {
      sceneId: scene.id,
      rawCacheFile: `${base}.raw.mp3`,
      finalCacheFile: `${base}.final.mp3`,
      sourceDurationSeconds,
      finalDurationSeconds,
      tempo: metadata.tempo,
    };
  } catch {
    return null;
  }
};

export const writeNarrationCueCache = async ({
  cacheDirectory,
  beatId,
  cue,
  inputHash,
  raw,
}) => {
  await mkdir(cacheDirectory, {recursive: true});
  const base = path.join(cacheDirectory, `${beatId}.${cue.id}`);
  const temporaryRaw = `${base}.raw.mp3.tmp-${process.pid}-${Date.now()}`;
  const temporaryMetadata = `${base}.json.tmp-${process.pid}-${Date.now()}`;
  await Promise.all([
    writeFile(temporaryRaw, raw),
    writeFile(temporaryMetadata, json({
      beatId,
      cueId: cue.id,
      inputHash,
      rawSha256: sha256Buffer(raw),
    })),
  ]);
  await Promise.all([
    rename(temporaryRaw, `${base}.raw.mp3`),
    rename(temporaryMetadata, `${base}.json`),
  ]);
};

export const loadReusableNarrationCue = async ({
  cacheDirectory,
  beatId,
  cue,
  model,
  voice,
  probeDuration,
}) => {
  try {
    const base = path.join(cacheDirectory, `${beatId}.${cue.id}`);
    const [metadata, raw] = await Promise.all([
      readFile(`${base}.json`, 'utf8').then(JSON.parse),
      readFile(`${base}.raw.mp3`),
    ]);
    if (
      metadata.inputHash !== cueAssetInputHash({beatId, cue, model, voice}) ||
      metadata.rawSha256 !== sha256Buffer(raw)
    ) return null;
    return {
      beatId,
      cueId: cue.id,
      rawCacheFile: `${base}.raw.mp3`,
      durationSeconds: await probeDuration(`${base}.raw.mp3`),
    };
  } catch {
    return null;
  }
};
