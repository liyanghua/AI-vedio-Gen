import {execFile} from 'node:child_process';
import {mkdir, mkdtemp, readFile, rm, writeFile} from 'node:fs/promises';
import path from 'node:path';
import {promisify} from 'node:util';
import {fileURLToPath} from 'node:url';
import ts from 'typescript';
import {
  buildNarrationRequest,
  normalizeNarrationPronunciation,
  parseEnv,
  sha256,
} from './lib/openrouter-assets.mjs';
import {
  replaceDirectorySafely,
  validateNarrationBatchDirectory,
} from './lib/brand-narration-batch.mjs';

const execFileAsync = promisify(execFile);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const narrationDir = path.join(root, 'public/brand-operations/audio/narration');
const rawDir = path.join(narrationDir, 'raw');
const instructions = [
  'Voice Affect: 沉稳、专业、克制，像高端管理咨询商业纪录片。',
  'Tone: 清晰理性，有判断力但不夸张。',
  'Pacing: 中文普通话，中等偏慢且稳定；案例数字段进一步放慢。',
  'Pronunciation: 字母缩写逐字母清楚发音；智能体按中文词语发音。',
  'Pauses: 冒号、分号、公式关系和关键结论前后做短停顿。',
  'Delivery: 保持自然连贯，不使用广告腔。',
].join('\n');

const loadEnvironment = async () => {
  const fileValues = parseEnv(await readFile(path.join(root, '.env'), 'utf8'));
  return {...fileValues, ...process.env};
};

const loadScenes = async () => {
  const sourcePath = path.join(root, 'src/BrandOperations/content.ts');
  const source = await readFile(sourcePath, 'utf8');
  const javascript = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.ESNext,
      target: ts.ScriptTarget.ES2022,
    },
    fileName: sourcePath,
  }).outputText;
  const moduleUrl = `data:text/javascript;base64,${Buffer.from(javascript).toString('base64')}`;
  const module = await import(moduleUrl);
  return module.brandOperationsScenes;
};

const measureDuration = async (filePath) => {
  const {stdout} = await execFileAsync('ffprobe', [
    '-v',
    'error',
    '-show_entries',
    'format=duration',
    '-of',
    'default=noprint_wrappers=1:nokey=1',
    filePath,
  ]);
  const duration = Number(stdout.trim());
  if (!Number.isFinite(duration) || duration <= 0) {
    throw new Error('ffprobe did not return a valid duration.');
  }
  return Number(duration.toFixed(3));
};

const safeApiError = async (response) => {
  const body = await response.text();
  try {
    const parsed = JSON.parse(body);
    return JSON.stringify({
      error: parsed.error?.message ?? parsed.error ?? parsed.message ?? 'Unknown API error',
      code: parsed.error?.code ?? parsed.code,
    });
  } catch {
    return body.slice(0, 500);
  }
};

const run = async () => {
  const env = await loadEnvironment();
  const apiKey = env.OPENROUTER_API_KEY;
  const model = env.OPENROUTER_TTS_MODEL || 'x-ai/grok-voice-tts-1.0';
  if (!apiKey) throw new Error('OPENROUTER_API_KEY is missing from .env.');

  const scenes = await loadScenes();
  if (scenes.length !== 11) {
    throw new Error(`Expected 11 scenes from content.ts, received ${scenes.length}.`);
  }

  await mkdir(narrationDir, {recursive: true});
  const stagedDir = await mkdtemp(path.join(narrationDir, '.raw-batch-'));
  const metadataPath = path.join(stagedDir, 'metadata.json');
  const entries = [];
  let totalCost = 0;

  try {
    for (const [index, scene] of scenes.entries()) {
    const sceneNumber = String(index + 1).padStart(2, '0');
    const fileName = `s${sceneNumber}.mp3`;
    const destination = path.join(stagedDir, fileName);
    const spokenText = normalizeNarrationPronunciation(scene.narration);
    process.stdout.write(`[${index + 1}/${scenes.length}] Generating ${scene.id}... `);

    const response = await fetch('https://openrouter.ai/api/v1/audio/speech', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        'HTTP-Referer': 'https://local.motionkit.invalid',
        'X-Title': 'MotionKit Brand Operations Video',
      },
      body: JSON.stringify(
        buildNarrationRequest({model, input: spokenText, instructions}),
      ),
      signal: AbortSignal.timeout(300_000),
    });
    if (!response.ok) {
      throw new Error(`${scene.id} HTTP ${response.status}: ${await safeApiError(response)}`);
    }

    const contentType = response.headers.get('content-type') ?? '';
    if (!contentType.includes('audio') && !contentType.includes('mpeg')) {
      throw new Error(`${scene.id} expected audio/mpeg, received ${contentType || 'unknown'}.`);
    }

    const audio = Buffer.from(await response.arrayBuffer());
    if (audio.length < 1024) {
      throw new Error(`${scene.id} returned an unexpectedly small MP3 (${audio.length} bytes).`);
    }
    await writeFile(destination, audio);
    const durationSeconds = await measureDuration(destination);
    const costHeader = Number(response.headers.get('x-openrouter-cost') ?? 0);
    if (Number.isFinite(costHeader)) totalCost += costHeader;
    entries.push({
      sceneId: scene.id,
      file: fileName,
      originalText: scene.narration,
      originalTextSha256: sha256(scene.narration),
      spokenTextSha256: sha256(spokenText),
      model,
      voice: 'Ara',
      responseFormat: 'mp3',
      bytes: audio.length,
      durationSeconds,
      sha256: sha256(audio),
      generatedAt: new Date().toISOString(),
      aiGenerated: true,
    });
      console.log(`${durationSeconds}s, ${audio.length} bytes`);
    }

  const metadata = {
    schemaVersion: 1,
    disclosure: '本视频旁白由人工智能语音模型生成。',
    provider: 'OpenRouter',
    model,
    voice: 'Ara',
    responseFormat: 'mp3',
    instructions,
    generatedAt: new Date().toISOString(),
    totalDurationSeconds: Number(
      entries.reduce((sum, entry) => sum + entry.durationSeconds, 0).toFixed(3),
    ),
    reportedCostUsd: totalCost || null,
    scenes: entries,
  };
    await writeFile(metadataPath, `${JSON.stringify(metadata, null, 2)}\n`);
    await validateNarrationBatchDirectory(stagedDir);
    await replaceDirectorySafely({stagedDir, targetDir: rawDir});
    console.log(
      `Atomically replaced ${path.relative(root, rawDir)} with ${entries.length} validated raw narration files. Run npm run brand:normalize before preview or render.`,
    );
  } finally {
    await rm(stagedDir, {recursive: true, force: true});
  }
};

run().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
