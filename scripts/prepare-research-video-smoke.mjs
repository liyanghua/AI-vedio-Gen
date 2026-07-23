import {execFile} from 'node:child_process';
import {mkdir, readFile, stat, writeFile} from 'node:fs/promises';
import path from 'node:path';
import {promisify} from 'node:util';
import {fileURLToPath} from 'node:url';
import {buildResearchAssetLedger} from './lib/research-video-runtime.mjs';
import {advanceProjectState, createResearchVideoProject} from './lib/research-video-project.mjs';
import {readJson, sha256Buffer, sha256Json, writeJsonAtomic} from './lib/research-video-files.mjs';

const execFileAsync = promisify(execFile);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const projectId = 'research-pipeline-smoke';
const inputPath = path.join(root, 'fixtures/research-video/no-numbers-opinion.md');

const claim = {
  id: 'C01',
  statement: '远程协作需要可追溯的决策背景。',
  sourceQuote: '信息如果只存在于即时消息中，后来加入的人很难还原决策依据。',
  sourceLocator: '第二段',
  claimType: 'fact',
};
const common = (id, title, narration) => ({
  id,
  title,
  narration,
  subtitleSegments: [{text: narration, startSeconds: 0, endSeconds: 1.5}],
  plannedDurationSeconds: 2,
  sourceClaimIds: ['C01'],
});
const scenes = [
  {...common('S01', '远程协作真正缺什么', '真正稀缺的是共享背景。'), kind: 'hook', data: {eyebrow: '冒烟测试', keyMessage: '共享背景决定协作质量'}},
  {...common('S02', '即时消息的局限', '只有结论，无法还原理由。'), kind: 'statement', data: {body: '即时消息很难保存完整决策背景。', emphasis: '决策背景'}},
  {...common('S03', '记录什么', '不仅记录做了什么，也记录为什么。'), kind: 'comparison', data: {left: {label: '只记结果', items: ['动作', '状态']}, right: {label: '保留理由', items: ['背景', '取舍']}}},
  {...common('S04', '三个协作动作', '复盘、决策日志和响应预期。'), kind: 'cards', data: {cards: [{title: '复盘', body: '解释变化'}, {title: '日志', body: '保留理由'}, {title: '预期', body: '约定响应'}]}},
  {...common('S05', '信任积累过程', '让背景、理由和修正形成循环。'), kind: 'process', data: {steps: [{title: '背景', description: '说明问题'}, {title: '理由', description: '公开取舍'}, {title: '修正', description: '复盘更新'}]}},
  {...common('S06', '从留下理由开始', '信任来自可理解、可追溯、可修正。'), kind: 'conclusion', data: {summary: '让每次决定都可理解、可追溯、可修正。'}},
];
const timeline = {fps: 30, width: 1920, height: 1080, entries: scenes.map((scene, index) => ({sceneId: scene.id, startFrame: index * 60, endFrame: (index + 1) * 60}))};

const run = async () => {
  const created = await createResearchVideoProject({root, inputPath, projectId});
  const directory = created.directory;
  const publicDirectory = path.join(directory, 'public');
  await Promise.all([
    mkdir(path.join(publicDirectory, 'audio/narration/final'), {recursive: true}),
    mkdir(path.join(publicDirectory, 'audio/music'), {recursive: true}),
  ]);
  const assets = [];
  for (const [index, scene] of scenes.entries()) {
    const file = `audio/narration/final/s${String(index + 1).padStart(2, '0')}.mp3`;
    const filePath = path.join(publicDirectory, file);
    await execFileAsync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', `sine=frequency=${440 + index * 30}:duration=1.5:sample_rate=48000`, '-af', 'volume=0.12', '-c:a', 'libmp3lame', '-b:a', '96k', filePath]);
    scene.narrationAsset = file;
    const buffer = await readFile(filePath);
    assets.push({kind: 'audio', role: 'narration-final', sceneId: scene.id, file, bytes: (await stat(filePath)).size, sha256: sha256Buffer(buffer), durationSeconds: 1.5});
  }
  const musicFile = 'audio/music/ambient-bed.mp3';
  const musicPath = path.join(publicDirectory, musicFile);
  await execFileAsync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'sine=frequency=90:duration=14:sample_rate=48000', '-af', 'volume=0.015', '-c:a', 'libmp3lame', '-b:a', '96k', musicPath]);
  const musicBuffer = await readFile(musicPath);
  assets.push({kind: 'audio', role: 'music', file: musicFile, bytes: (await stat(musicPath)).size, sha256: sha256Buffer(musicBuffer), durationSeconds: 14});
  for (const file of ['fonts/NotoSansSC-VariableFont_wght.ttf', 'fonts/OFL.txt']) {
    const buffer = await readFile(path.join(publicDirectory, file));
    assets.push({kind: 'font', role: 'bundled-font', file, bytes: buffer.length, sha256: sha256Buffer(buffer)});
  }
  const renderProps = {
    metadata: {title: 'Research Pipeline Smoke', language: 'zh-CN', author: 'MotionKit Test'},
    claims: [claim],
    scenes,
    timeline,
    musicAsset: musicFile,
    narrationVolume: 0.9,
    musicVolume: 0.08,
  };
  const brief = {schemaVersion: 1, status: 'complete', projectId, title: 'Research Pipeline Smoke', audience: ['开发者'], questions: ['流水线是否可渲染'], coreMessage: '验证完整链路', terminology: [], cta: null};
  const storyboard = {schemaVersion: 1, projectId, scenes: scenes.map(({id, kind, title, narration, plannedDurationSeconds, sourceClaimIds}) => ({id, kind, title, narration, plannedDurationSeconds, sourceClaimIds}))};
  const ledger = buildResearchAssetLedger({projectId, model: 'local-smoke-fixture', voice: 'synthetic-tone', assets});
  let state = await readJson(path.join(directory, 'state.json'));
  state = advanceProjectState(state, 'planned', {outputHash: sha256Json(renderProps)});
  state = advanceProjectState(state, 'awaiting_approval', {inputHash: sha256Json(renderProps)});
  state = advanceProjectState(state, 'approved', {approvedBy: 'automated-smoke-test'});
  state = advanceProjectState(state, 'assets_ready', {inputHash: sha256Json(renderProps), outputHash: sha256Json(ledger), model: 'local-smoke-fixture'});
  await Promise.all([
    writeJsonAtomic(path.join(directory, 'brief.json'), brief),
    writeJsonAtomic(path.join(directory, 'claims.json'), [claim]),
    writeJsonAtomic(path.join(directory, 'storyboard.json'), storyboard),
    writeJsonAtomic(path.join(directory, 'render-props.json'), renderProps),
    writeJsonAtomic(path.join(directory, 'timeline.json'), {schemaVersion: 1, ...timeline}),
    writeJsonAtomic(path.join(directory, 'subtitles.json'), {schemaVersion: 1, projectId, scenes: scenes.map(({id, subtitleSegments}) => ({sceneId: id, subtitleSegments}))}),
    writeJsonAtomic(path.join(directory, 'assets.json'), ledger),
    writeJsonAtomic(path.join(directory, 'state.json'), state),
    writeFile(path.join(directory, 'narration.txt'), scenes.map((scene) => `## ${scene.id} ${scene.title}\n${scene.narration}`).join('\n\n')),
  ]);
  process.stdout.write(`${directory}\n`);
};

run().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
