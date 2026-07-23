import {cp, mkdir, mkdtemp, readFile, rename, rm, stat, writeFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {normalizeGeneratedImage, requestOpenRouterImage} from './lib/openrouter-image-client.mjs';
import {parseEnv, sha256} from './lib/openrouter-assets.mjs';
import {generateBeatImageCandidates} from './lib/research-video-images.mjs';
import {mergeImageRegenerationLedger, selectRegenerationBeats} from './lib/research-video-image-regeneration.mjs';
import {advanceProjectState, resolveProjectDirectory} from './lib/research-video-project.mjs';
import {readJson, writeJsonAtomic} from './lib/research-video-files.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const valueAfter = (flag) => {
  const index = process.argv.indexOf(flag);
  return index === -1 ? null : process.argv[index + 1] ?? null;
};
const emit = (stage, status, completed, total, message) => process.stdout.write(`RV_PROGRESS ${JSON.stringify({stage, status, progress: {completed, total}, message})}\n`);

const assetEntry = async (directory, file, sceneId) => {
  const buffer = await readFile(path.join(directory, file));
  const fileStat = await stat(path.join(directory, file));
  return {kind: 'image', file, sceneId, role: 'scene-image', bytes: fileStat.size, sha256: sha256(buffer)};
};

const run = async () => {
  const projectId = valueAfter('--project');
  if (!projectId) throw new Error('Usage: node scripts/research-video-images.mjs --project <approved-revision-id>');
  const directory = resolveProjectDirectory(root, projectId);
  const [planning, manifest, state, renderProps, ledger] = await Promise.all([
    readJson(path.join(directory, 'planning-bundle.json')),
    readJson(path.join(directory, 'image-regeneration.json')),
    readJson(path.join(directory, 'state.json')),
    readJson(path.join(directory, 'render-props.json')),
    readJson(path.join(directory, 'assets.json')),
  ]);
  if (planning.schemaVersion !== 2) throw new Error('Image regeneration requires PlanningBundle V2.');
  if (state.status !== 'approved') throw new Error(`Image regeneration requires state approved, received ${state.status}.`);
  if (manifest.projectId !== projectId) throw new Error('Image regeneration manifest does not match the project.');
  const beats = selectRegenerationBeats(planning, manifest);

  let envFile = '';
  try { envFile = await readFile(path.join(root, '.env'), 'utf8'); } catch { /* Process environment may provide configuration. */ }
  const env = {...parseEnv(envFile), ...process.env};
  const apiKey = env.OPENROUTER_API_KEY;
  const provider = (env.IMAGE_PROVIDER || 'openrouter').toLowerCase();
  const model = env.OPENROUTER_IMAGE_MODEL || 'google/gemini-3.1-flash-lite-image';
  const timeoutMs = Number(env.IMAGE_REQUEST_TIMEOUT_MS || 1_200_000);
  if (!apiKey) throw new Error('OPENROUTER_API_KEY is missing from .env or the process environment.');
  if (provider !== 'openrouter') throw new Error(`Unsupported IMAGE_PROVIDER: ${provider}.`);

  emit('preflight', 'completed', 1, 1, `准备为 ${beats.length} 个片段重新生成图片。`);
  const publicDirectory = path.join(directory, 'public');
  const liveImages = path.join(publicDirectory, 'images');
  const stagedImages = await mkdtemp(path.join(publicDirectory, '.images-regeneration-'));
  try {
    await cp(liveImages, stagedImages, {recursive: true, force: true});
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  const candidates = [];
  const requests = [];
  const imageAssets = [];
  try {
    await mkdir(path.join(stagedImages, 'candidates'), {recursive: true});
    for (const [index, beat] of beats.entries()) {
      emit('images', 'running', index, beats.length, `正在生成 ${beat.id} 的图片候选。`);
      for (let candidateIndex = 1; candidateIndex <= 3; candidateIndex += 1) {
        await rm(path.join(stagedImages, 'candidates', `${beat.id}-c${candidateIndex}.png`), {force: true});
      }
      const generated = await generateBeatImageCandidates({
        beat,
        model,
        provider: 'OpenRouter',
        requestImage: async ({model: requestedModel, prompt}) => {
          const image = await requestOpenRouterImage({apiKey, model: requestedModel, prompt, timeoutMs});
          const normalized = await normalizeGeneratedImage(image);
          return {...normalized, usage: image.usage, attempts: image.attempts};
        },
      });
      requests.push({beatId: beat.id, required: beat.assetRequest.required, fallback: generated.fallback, errors: generated.errors});
      for (const candidate of generated.candidates) {
        const file = `images/candidates/${candidate.candidateId}.png`;
        await writeFile(path.join(publicDirectory, file.replace(/^images\//u, `${path.basename(stagedImages)}/`)), candidate.buffer);
        const {buffer: _buffer, ...metadata} = candidate;
        void _buffer;
        candidates.push({...metadata, file});
      }
      const selected = generated.candidates.find((candidate) => candidate.selected);
      const scene = renderProps.scenes.find((item) => item.id === beat.id);
      if (selected) {
        const relative = `images/${beat.id}.png`;
        await writeFile(path.join(stagedImages, `${beat.id}.png`), selected.buffer);
        if (scene) scene.imageAsset = relative;
        imageAssets.push(await assetEntry(publicDirectory, `${path.basename(stagedImages)}/${beat.id}.png`, beat.id).then((entry) => ({...entry, file: relative})));
      } else if (scene) {
        delete scene.imageAsset;
        await rm(path.join(stagedImages, `${beat.id}.png`), {force: true});
      }
      emit('images', 'completed', index + 1, beats.length, `${beat.id} 图片候选处理完成。`);
    }

    const mergedLedger = mergeImageRegenerationLedger({
      ledger, projectId, provider, model, selectedBeatIds: beats.map((beat) => beat.id),
      assets: imageAssets, candidates, requests,
    });
    mergedLedger.imageGeneration.generatedAt = new Date().toISOString();
    const nextState = advanceProjectState(state, 'assets_ready', {model, imageOnly: true, beatIds: beats.map((beat) => beat.id)});
    const backup = `${liveImages}.backup-${process.pid}-${Date.now()}`;
    await rename(liveImages, backup);
    try {
      await rename(stagedImages, liveImages);
      await Promise.all([
        writeJsonAtomic(path.join(directory, 'assets.json'), mergedLedger),
        writeJsonAtomic(path.join(directory, 'render-props.json'), renderProps),
        writeJsonAtomic(path.join(directory, 'state.json'), nextState),
      ]);
      await rm(backup, {recursive: true, force: true});
    } catch (error) {
      await rm(liveImages, {recursive: true, force: true});
      await rename(backup, liveImages);
      throw error;
    }
    emit('ledger', 'completed', imageAssets.length, Math.max(1, imageAssets.length), '图片台账已更新。');
    emit('commit', 'completed', 1, 1, `图片专项重生完成：${projectId}。`);
  } finally {
    await rm(stagedImages, {recursive: true, force: true});
  }
};

run().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
