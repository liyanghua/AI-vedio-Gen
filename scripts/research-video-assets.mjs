import {execFile} from 'node:child_process';
import {cp, mkdir, mkdtemp, readFile, rename, rm, stat, writeFile} from 'node:fs/promises';
import path from 'node:path';
import {promisify} from 'node:util';
import {fileURLToPath} from 'node:url';
import {measureIntegratedLoudness, generateBrandAmbient, AMBIENT_NARRATION_DELTA_DB, AMBIENT_TAIL_SECONDS} from './lib/brand-ambient.mjs';
import {buildNarrationRequest, normalizeNarrationPronunciation, parseEnv} from './lib/openrouter-assets.mjs';
import {normalizeGeneratedImage, requestOpenRouterImage} from './lib/openrouter-image-client.mjs';
import {generateBeatImageCandidates} from './lib/research-video-images.mjs';
import {buildUpdatedRenderProps, chooseNarrationTempo, removeUnavailableImages} from './lib/research-video-media.mjs';
import {buildCuePlan, finalizeCuePlan, summarizeNarrationFailures} from './lib/research-video-cues.mjs';
import {buildQualityReport} from './lib/research-video-quality.mjs';
import {checkResearchVideoProject} from './lib/research-video-package.mjs';
import {advanceProjectState, recordProjectFailure, resolveProjectDirectory} from './lib/research-video-project.mjs';
import {buildNarrationAssetName, buildResearchAssetLedger, safeApiErrorMessage} from './lib/research-video-runtime.mjs';
import {readJson, sha256Buffer, sha256Json, writeJsonAtomic} from './lib/research-video-files.mjs';
import {
  createAssetBuild,
  cueAssetInputHash,
  emitAssetProgress,
  loadReusableNarrationCue,
  loadReusableNarration,
  sceneAssetInputHash,
  updateAssetBuild,
  writeAssetBuild,
  writeNarrationCache,
  writeNarrationCueCache,
} from './lib/research-video-asset-progress.mjs';

const execFileAsync = promisify(execFile);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const valueAfter = (flag) => {
  const index = process.argv.indexOf(flag);
  return index === -1 ? null : process.argv[index + 1] ?? null;
};

const measureDuration = async (filePath) => {
  const {stdout} = await execFileAsync('ffprobe', [
    '-v', 'error', '-show_entries', 'format=duration',
    '-of', 'default=noprint_wrappers=1:nokey=1', filePath,
  ]);
  const value = Number(stdout.trim());
  if (!Number.isFinite(value) || value <= 0) throw new Error(`Invalid audio duration: ${filePath}.`);
  return Number(value.toFixed(3));
};

const generateNarration = async ({apiKey, model, scene, index, rawPath, text = scene.narration}) => {
  const response = await fetch('https://openrouter.ai/api/v1/audio/speech', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
      'HTTP-Referer': 'https://local.motionkit.invalid',
      'X-Title': 'MotionKit Research Video Generator',
    },
    body: JSON.stringify(buildNarrationRequest({
      model,
      input: normalizeNarrationPronunciation(text),
      instructions: [
        '使用清晰、沉稳、专业的中文普通话。',
        '保持信息图解释视频的自然节奏，不使用广告腔。',
        '数字、单位、公式与英文缩写需要清楚发音，并在关键结论前后短暂停顿。',
      ].join('\n'),
    })),
    signal: AbortSignal.timeout(300_000),
  });
  if (!response.ok) {
    throw new Error(`${scene.id} TTS HTTP ${response.status}: ${safeApiErrorMessage(await response.text())}`);
  }
  const buffer = Buffer.from(await response.arrayBuffer());
  if (buffer.length < 1024) throw new Error(`${scene.id} TTS returned an empty or invalid audio file.`);
  await writeFile(rawPath, buffer);
  process.stdout.write(`[${index + 1}] ${scene.id}: generated narration.\n`);
};

const concatenateAudio = async ({inputs, output}) => {
  if (inputs.length === 1) { await cp(inputs[0], output); return; }
  const listPath = `${output}.concat.txt`;
  await writeFile(listPath, inputs.map((file) => `file '${file.replaceAll("'", "'\\''")}'`).join('\n'));
  try {
    await execFileAsync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', listPath, '-c:a', 'libmp3lame', '-q:a', '2', output]);
  } finally { await rm(listPath, {force: true}); }
};

const normalizeNarration = async ({rawPath, finalPath, tempo}) => {
  if (tempo === 1) {
    await cp(rawPath, finalPath);
    return;
  }
  await execFileAsync('ffmpeg', [
    '-hide_banner', '-loglevel', 'error', '-y', '-i', rawPath,
    '-filter:a', `atempo=${tempo}`, '-c:a', 'libmp3lame', '-q:a', '2', finalPath,
  ]);
};

const requestGeneratedImage = async ({apiKey, model, prompt, timeoutMs}) => {
  const image = await requestOpenRouterImage({apiKey, model, prompt, timeoutMs});
  const normalized = await normalizeGeneratedImage(image);
  return {...normalized, usage: image.usage, attempts: image.attempts};
};

const assetEntry = async ({publicDirectory, file, kind, extra = {}}) => {
  const filePath = path.join(publicDirectory, file);
  const buffer = await readFile(filePath);
  const fileStat = await stat(filePath);
  return {kind, file, bytes: fileStat.size, sha256: sha256Buffer(buffer), ...extra};
};

const run = async () => {
  const projectId = valueAfter('--project');
  if (!projectId) throw new Error('Usage: npm run video:assets -- --project <id>');
  await Promise.all([execFileAsync('ffmpeg', ['-version']), execFileAsync('ffprobe', ['-version'])]);
  const directory = resolveProjectDirectory(root, projectId);
  const checked = await checkResearchVideoProject({directory, formal: true});
  if (!checked.ok) throw new Error(`Research video package is invalid:\n- ${checked.issues.join('\n- ')}`);
  if (checked.state.status !== 'approved') {
    if (['assets_ready', 'preview_ready', 'technical_qc_passed', 'awaiting_preview_approval', 'qc_passed', 'final_ready'].includes(checked.state.status)) {
      process.stdout.write(`Assets already completed for ${projectId}; no changes made.\n`);
      return;
    }
    throw new Error(`video:assets requires state approved, received ${checked.state.status}.`);
  }

  let envFile = '';
  try { envFile = await readFile(path.join(root, '.env'), 'utf8'); } catch { /* Environment variables may be supplied directly. */ }
  const env = {...parseEnv(envFile), ...process.env};
  const apiKey = env.OPENROUTER_API_KEY;
  const model = env.OPENROUTER_TTS_MODEL || 'x-ai/grok-voice-tts-1.0';
  const imageProvider = env.IMAGE_PROVIDER || 'openrouter';
  const imageModel = env.OPENROUTER_IMAGE_MODEL || 'google/gemini-3.1-flash-lite-image';
  const imageTimeoutMs = Number(env.IMAGE_REQUEST_TIMEOUT_MS || 600_000);
  const voice = 'Ara';
  if (!apiKey) throw new Error('OPENROUTER_API_KEY is missing from .env or the process environment.');

  const publicDirectory = path.join(directory, 'public');
  let planningSource = null;
  try { planningSource = await readJson(path.join(directory, 'planning-bundle.json')); } catch { /* Legacy package. */ }
  const beatById = new Map(planningSource?.schemaVersion === 2 ? planningSource.beats.map((beat) => [beat.id, beat]) : []);
  const inputHash = sha256Json(checked.renderProps);
  const buildPath = path.join(directory, 'asset-build.json');
  const cacheDirectory = path.join(directory, '.asset-cache', 'narration');
  const legacyCacheDirectory = path.join(directory, '.asset-cache', inputHash);
  try {
    await cp(legacyCacheDirectory, cacheDirectory, {recursive: true, force: false});
  } catch {
    // The stable cue cache may already exist or this project may have no legacy cache.
  }
  let assetBuild = createAssetBuild({
    projectId,
    inputHash,
    model,
    voice,
    scenes: checked.renderProps.scenes,
  });
  const report = async (payload, update = {}) => {
    assetBuild = updateAssetBuild(assetBuild, {
      stage: payload.stage,
      status: payload.status === 'failed' ? 'failed' : payload.status === 'completed' && payload.stage === 'commit' ? 'completed' : 'running',
      ...(payload.scene ? {scene: payload.scene} : {}),
      ...update,
    });
    await writeAssetBuild(buildPath, assetBuild);
    emitAssetProgress(payload);
  };
  await report({
    stage: 'preflight',
    status: 'completed',
    progress: {completed: 1, total: 1},
    message: '素材生成预检通过。',
  });
  const stagedPublic = await mkdtemp(path.join(directory, '.public-assets-'));
  const stagedRaw = path.join(stagedPublic, 'audio/narration/raw');
  const stagedFinal = path.join(stagedPublic, 'audio/narration/final');
  const stagedMusic = path.join(stagedPublic, 'audio/music');
  await mkdir(stagedRaw, {recursive: true});
  await mkdir(stagedFinal, {recursive: true});
  await mkdir(stagedMusic, {recursive: true});
  try {
    try { await cp(path.join(publicDirectory, 'images'), path.join(stagedPublic, 'images'), {recursive: true}); } catch { await mkdir(path.join(stagedPublic, 'images'), {recursive: true}); }
    await cp(path.join(publicDirectory, 'fonts'), path.join(stagedPublic, 'fonts'), {recursive: true});
    const narration = [];
    const qualityBeats = [];
    const timingFailures = [];
    for (const [index, scene] of checked.renderProps.scenes.entries()) {
      const fileName = buildNarrationAssetName(index);
      const rawPath = path.join(stagedRaw, fileName);
      const finalPath = path.join(stagedFinal, fileName);
      const baseScene = assetBuild.scenes[index];
      await report({
        stage: 'narration',
        status: 'running',
        progress: {completed: index, total: checked.renderProps.scenes.length},
        message: `正在处理场景 ${index + 1}/${checked.renderProps.scenes.length} 的配音。`,
        scene: {...baseScene, status: 'running', attempts: baseScene.attempts + 1},
      });
      const beat = beatById.get(scene.id);
      const cues = buildCuePlan({scene, beat});
      const reusable = beat ? null : await loadReusableNarration({
        cacheDirectory,
        scene,
        model,
        voice,
        probeDuration: measureDuration,
      });
      let sourceDurationSeconds;
      let finalDurationSeconds;
      let tempo;
      let cueSegments;
      if (reusable) {
        await Promise.all([
          cp(reusable.rawCacheFile, rawPath),
          cp(reusable.finalCacheFile, finalPath),
        ]);
        ({sourceDurationSeconds, finalDurationSeconds, tempo} = reusable);
      } else if (beat) {
        const cueRawFiles = [];
        const sourceDurations = [];
        for (const [cueIndex, cue] of cues.entries()) {
          const cueRaw = path.join(stagedRaw, `${path.basename(fileName, '.mp3')}-c${cueIndex + 1}.mp3`);
          const reusableCue = await loadReusableNarrationCue({
            cacheDirectory,
            beatId: scene.id,
            cue,
            model,
            voice,
            probeDuration: measureDuration,
          });
          if (reusableCue) {
            await cp(reusableCue.rawCacheFile, cueRaw);
          } else {
            await generateNarration({apiKey, model, scene, index, rawPath: cueRaw, text: cue.spokenText});
          }
          cueRawFiles.push(cueRaw);
          const cueDuration = reusableCue?.durationSeconds ?? await measureDuration(cueRaw);
          sourceDurations.push(cueDuration);
          if (!reusableCue) {
            await writeNarrationCueCache({
              cacheDirectory,
              beatId: scene.id,
              cue,
              inputHash: cueAssetInputHash({beatId: scene.id, cue, model, voice}),
              raw: await readFile(cueRaw),
            });
          }
        }
        await concatenateAudio({inputs: cueRawFiles, output: rawPath});
        sourceDurationSeconds = Number(sourceDurations.reduce((sum, value) => sum + value, 0).toFixed(3));
        tempo = chooseNarrationTempo({durationSeconds: sourceDurationSeconds, plannedSeconds: scene.plannedDurationSeconds});
        await normalizeNarration({rawPath, finalPath, tempo});
        finalDurationSeconds = await measureDuration(finalPath);
        const finalDurations = sourceDurations.map((value) => Number((value / tempo).toFixed(3)));
        const cueResult = finalizeCuePlan({beatId: scene.id, plannedSeconds: scene.plannedDurationSeconds, cues, sourceDurations, finalDurations, tempo});
        cueSegments = cueResult.cueSegments;
        qualityBeats.push({
          id: scene.id, displayTitle: beat.displayTitle, message: beat.message, plannedSeconds: scene.plannedDurationSeconds, finalSeconds: cueResult.finalSeconds,
          claimIds: scene.sourceClaimIds, requestedImage: Boolean(beat.assetRequest), requiredImage: beat.assetRequest?.required ?? false,
          imageAvailable: !beat.assetRequest, captionSegments: cueSegments,
        });
        if (cueResult.blocked) {
          timingFailures.push(cueResult);
        }
      } else {
        await generateNarration({apiKey, model, scene, index, rawPath});
        sourceDurationSeconds = await measureDuration(rawPath);
        tempo = chooseNarrationTempo({durationSeconds: sourceDurationSeconds, plannedSeconds: scene.plannedDurationSeconds});
        await normalizeNarration({rawPath, finalPath, tempo});
        finalDurationSeconds = await measureDuration(finalPath);
        await writeNarrationCache({
          cacheDirectory,
          sceneId: scene.id,
          inputHash: sceneAssetInputHash({scene, model, voice}),
          raw: await readFile(rawPath),
          final: await readFile(finalPath),
          metadata: {sourceDurationSeconds, finalDurationSeconds, tempo},
        });
      }
      narration.push({
        sceneId: scene.id,
        file: `audio/narration/final/${fileName}`,
        rawFile: `audio/narration/raw/${fileName}`,
        sourceDurationSeconds,
        finalDurationSeconds,
        tempo,
        ...(cueSegments ? {cueSegments} : {}),
      });
      await report({
        stage: 'normalization',
        status: 'completed',
        progress: {completed: index + 1, total: checked.renderProps.scenes.length},
        message: reusable ? `场景 ${scene.id} 已复用验证缓存。` : `场景 ${scene.id} 配音及标准化完成。`,
        scene: {
          ...assetBuild.scenes[index],
          status: 'completed',
          rawFile: `audio/narration/raw/${fileName}`,
          finalFile: `audio/narration/final/${fileName}`,
          sourceDurationSeconds,
          finalDurationSeconds,
          tempo,
        },
      });
    }

    const narrationTimingError = summarizeNarrationFailures(timingFailures);
    if (narrationTimingError) {
      await writeJsonAtomic(path.join(directory, 'quality-report.json'), buildQualityReport({projectId, inputHash, beats: qualityBeats}));
      throw narrationTimingError;
    }

    const generatedImages = [];
    const imageRequests = [];
    if (planningSource?.schemaVersion === 2) {
      if (imageProvider.toLowerCase() !== 'openrouter' && planningSource.beats.some((beat) => beat.assetRequest)) throw new Error(`Unsupported IMAGE_PROVIDER: ${imageProvider}.`);
      const candidateDirectory = path.join(stagedPublic, 'images/candidates');
      await mkdir(candidateDirectory, {recursive: true});
      for (const beat of planningSource.beats.filter((item) => item.assetRequest)) {
        const generated = await generateBeatImageCandidates({
          beat, model: imageModel, provider: 'OpenRouter',
          requestImage: ({model: requestedModel, prompt}) => requestGeneratedImage({apiKey, model: requestedModel, prompt, timeoutMs: imageTimeoutMs}),
        });
        imageRequests.push({beatId: beat.id, required: beat.assetRequest.required, fallback: generated.fallback, errors: generated.errors});
        for (const candidate of generated.candidates) {
          const file = `images/candidates/${candidate.candidateId}.png`;
          await writeFile(path.join(stagedPublic, file), candidate.buffer);
          const {buffer: _buffer, ...metadata} = candidate;
          void _buffer;
          generatedImages.push({...metadata, file});
        }
        const selected = generated.candidates.find((candidate) => candidate.selected);
        if (selected) {
          const selectedFile = `images/${beat.id}.png`;
          await writeFile(path.join(stagedPublic, selectedFile), selected.buffer);
          const scene = checked.renderProps.scenes.find((item) => item.id === beat.id);
          if (scene) scene.imageAsset = selectedFile;
        }
        const qualityBeat = qualityBeats.find((item) => item.id === beat.id);
        if (qualityBeat) qualityBeat.imageAvailable = Boolean(selected);
      }
    }
    const provisionalWithImages = buildUpdatedRenderProps({
      spec: checked.renderProps,
      narration,
      musicAsset: 'audio/music/ambient-bed.mp3',
    });
    const imageResult = await removeUnavailableImages({spec: provisionalWithImages, publicDirectory: stagedPublic});
    const provisional = imageResult.spec;
    if (planningSource?.schemaVersion !== 2) {
      for (const [index, scene] of provisional.scenes.entries()) qualityBeats.push({
        id: scene.id, displayTitle: scene.title, message: scene.title, plannedSeconds: checked.renderProps.scenes[index].plannedDurationSeconds,
        finalSeconds: narration[index].finalDurationSeconds, claimIds: scene.sourceClaimIds,
        requiredImage: false, imageAvailable: Boolean(scene.imageAsset), captionSegments: scene.subtitleSegments,
      });
    }
    for (const [index, entry] of provisional.timeline.entries.entries()) {
      const scene = provisional.scenes[index];
      await report({
        stage: 'timeline',
        status: index === provisional.timeline.entries.length - 1 ? 'completed' : 'running',
        progress: {completed: index + 1, total: provisional.timeline.entries.length},
        message: `已按实测配音更新场景 ${scene.id} 的时间线。`,
        scene: {
          ...assetBuild.scenes[index],
          timelineFrames: entry.endFrame - entry.startFrame,
        },
      });
    }
    await report({
      stage: 'images',
      status: 'completed',
      progress: {completed: provisional.scenes.length, total: provisional.scenes.length},
      message: imageResult.fallbacks.length
        ? `${imageResult.fallbacks.length} 个图片引用已回退为信息图。`
        : '图片检查完成，无缺失引用。',
    }, {imageFallbacks: imageResult.fallbacks});
    const compositionDurationSeconds = provisional.timeline.entries.at(-1).endFrame / provisional.timeline.fps;
    const finalNarrationPaths = narration.map((entry) => path.join(stagedPublic, entry.file));
    const narrationLoudness = await measureIntegratedLoudness(finalNarrationPaths);
    const targetIntegratedLufs = Number((narrationLoudness.integratedLufs - AMBIENT_NARRATION_DELTA_DB).toFixed(2));
    const musicPath = path.join(stagedMusic, 'ambient-bed.mp3');
    await generateBrandAmbient(musicPath, targetIntegratedLufs, compositionDurationSeconds + AMBIENT_TAIL_SECONDS);
    const musicDurationSeconds = await measureDuration(musicPath);
    const music = {
      file: 'audio/music/ambient-bed.mp3',
      durationSeconds: musicDurationSeconds,
      targetIntegratedLufs,
    };
    await report({
      stage: 'music',
      status: 'completed',
      progress: {completed: 1, total: 1},
      message: '背景音乐已按旁白响度生成。',
    }, {music});

    const entries = [];
    for (const narrationEntry of narration) {
      entries.push(await assetEntry({
        publicDirectory: stagedPublic,
        file: narrationEntry.rawFile,
        kind: 'audio',
        extra: {sceneId: narrationEntry.sceneId, role: 'narration-raw', durationSeconds: narrationEntry.sourceDurationSeconds},
      }));
      entries.push(await assetEntry({
        publicDirectory: stagedPublic,
        file: narrationEntry.file,
        kind: 'audio',
        extra: {sceneId: narrationEntry.sceneId, role: 'narration-final', durationSeconds: narrationEntry.finalDurationSeconds, tempo: narrationEntry.tempo},
      }));
    }
    entries.push(await assetEntry({
      publicDirectory: stagedPublic,
      file: 'audio/music/ambient-bed.mp3',
      kind: 'audio',
      extra: {role: 'music', durationSeconds: musicDurationSeconds, targetIntegratedLufs},
    }));
    for (const scene of provisional.scenes) {
      if (!scene.imageAsset) continue;
      entries.push(await assetEntry({publicDirectory: stagedPublic, file: scene.imageAsset, kind: 'image', extra: {sceneId: scene.id, role: 'scene-image'}}));
    }
    for (const file of ['fonts/NotoSansSC-VariableFont_wght.ttf', 'fonts/OFL.txt']) {
      entries.push(await assetEntry({publicDirectory: stagedPublic, file, kind: 'font', extra: {role: 'bundled-font'}}));
    }
    const ledger = buildResearchAssetLedger({projectId, model, voice, assets: entries});
    ledger.imageFallbacks = imageResult.fallbacks;
    ledger.imageGeneration = {provider: imageProvider, model: imageModel, candidates: generatedImages, requests: imageRequests};
    const metadata = {schemaVersion: 1, projectId, model, voice, narration, compositionDurationSeconds, musicDurationSeconds};
    await writeFile(path.join(stagedFinal, 'metadata.json'), `${JSON.stringify(metadata, null, 2)}\n`);
    await report({
      stage: 'ledger',
      status: 'completed',
      progress: {completed: entries.length, total: entries.length},
      message: `已验证并登记 ${entries.length} 个资源文件。`,
    });

    const backupPublic = `${publicDirectory}.backup-${process.pid}-${Date.now()}`;
    await rename(publicDirectory, backupPublic);
    try {
      await rename(stagedPublic, publicDirectory);
    } catch (error) {
      await rename(backupPublic, publicDirectory);
      throw error;
    }
    await rm(backupPublic, {recursive: true, force: true});

    const nextState = advanceProjectState(checked.state, 'assets_ready', {
      inputHash: sha256Json(checked.renderProps),
      outputHash: sha256Json({renderProps: provisional, assets: ledger}),
      model,
    });
    await Promise.all([
      writeJsonAtomic(path.join(directory, 'render-props.json'), provisional),
      writeJsonAtomic(path.join(directory, 'timeline.json'), {schemaVersion: 1, ...provisional.timeline}),
      writeJsonAtomic(path.join(directory, 'subtitles.json'), {schemaVersion: 1, projectId, scenes: provisional.scenes.map(({id, subtitleSegments}) => ({sceneId: id, subtitleSegments}))}),
      writeJsonAtomic(path.join(directory, 'assets.json'), ledger),
      writeJsonAtomic(path.join(directory, 'quality-report.json'), buildQualityReport({projectId, inputHash, beats: qualityBeats})),
      writeJsonAtomic(path.join(directory, 'state.json'), nextState),
    ]);
    await report({
      stage: 'commit',
      status: 'completed',
      progress: {completed: 1, total: 1},
      message: '素材已原子提交并可用于预览。',
    });
    process.stdout.write(`Research video assets ready: ${projectId}.\n`);
  } catch (error) {
    await rm(stagedPublic, {recursive: true, force: true});
    const currentState = await readJson(path.join(directory, 'state.json'));
    await writeJsonAtomic(path.join(directory, 'state.json'), recordProjectFailure(currentState, 'assets_ready', error));
    const message = error instanceof Error ? error.message : String(error);
    assetBuild = updateAssetBuild(assetBuild, {status: 'failed', error: message});
    await writeAssetBuild(buildPath, assetBuild);
    emitAssetProgress({
      stage: assetBuild.stage,
      status: 'failed',
      progress: {
        completed: assetBuild.scenes.filter((scene) => scene.status === 'completed').length,
        total: assetBuild.scenes.length,
      },
      message,
    });
    throw error;
  }
};

run().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
