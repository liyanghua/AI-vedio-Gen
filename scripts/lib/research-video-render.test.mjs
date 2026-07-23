import {describe, expect, it} from 'vitest';
import {mkdtemp, readFile, rm, writeFile} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createCanvas} from '@napi-rs/canvas';
import {
  buildResearchStudioArgs,
  buildResearchRenderArgs,
  determineRenderTransitions,
  parseBlankFrameReport,
  parseBlackFrameReport,
  validateResearchRenderProbe,
  createRenderProgressTracker,
  buildBeatReviewSamples,
  buildBeatContactSheetLayout,
  mapRenderStageProgress,
  renderBeatContactSheet,
  renderMediaStage,
  buildStepProgress,
  classifyFramePixelChange,
  measureFramePixelChange,
} from './research-video-render.mjs';

describe('research video rendering', () => {
  it('produces monotonic render progress with a bounded ETA', () => {
    let now = 0;
    const tracker = createRenderProgressTracker({clock: () => now, minimumIntervalMs: 500, minimumPercentDelta: 1});
    expect(tracker.update({stage: 'rendering', completed: 10, total: 100, unit: 'frames'})).toMatchObject({percent: 10, elapsedMs: 0});
    now = 250;
    expect(tracker.update({stage: 'rendering', completed: 10.5, total: 100, unit: 'frames'})).toBeNull();
    now = 1_000;
    expect(tracker.update({stage: 'rendering', completed: 50, total: 100, unit: 'frames'})).toMatchObject({percent: 50, elapsedMs: 1_000, estimatedRemainingMs: 1_250});
    now = 1_500;
    expect(tracker.update({stage: 'encoding', completed: 40, total: 100, unit: 'frames'})).toMatchObject({percent: 50});
  });

  it('maps local renderer callbacks into bounded global progress stages', () => {
    expect(mapRenderStageProgress({stage: 'bundling', completed: 6, total: 100})).toBe(2.48);
    expect(mapRenderStageProgress({stage: 'bundling', completed: 95, total: 100})).toBe(9.6);
    expect(mapRenderStageProgress({stage: 'rendering', completed: 1320, total: 2640})).toBe(37.5);
    expect(mapRenderStageProgress({stage: 'encoding', completed: 2640, total: 2640})).toBe(70);
    expect(mapRenderStageProgress({stage: 'encoding', completed: 9999, total: 2640})).toBe(70);
  });

  it('keeps muxing in the encoding phase', () => {
    expect(renderMediaStage({stitchStage: 'encoding'})).toBe('encoding');
    expect(renderMediaStage({stitchStage: 'muxing'})).toBe('encoding');
    expect(renderMediaStage({stitchStage: null})).toBe('rendering');
  });

  it('reports elapsed time from one render start across postflight steps', () => {
    expect(buildStepProgress({stage: 'preflight', percent: 2, startedAt: 1_000, now: 3_000})).toMatchObject({elapsedMs: 2_000});
    expect(buildStepProgress({stage: 'media-probe', percent: 72, startedAt: 1_000, now: 19_000})).toMatchObject({elapsedMs: 18_000});
    expect(buildStepProgress({stage: 'commit', percent: 100, startedAt: 1_000, now: 26_000})).toMatchObject({elapsedMs: 25_000});
  });

  it('passes project props/public directory and mode settings', () => {
    const args = buildResearchRenderArgs({
      mode: 'preview',
      outputPath: '/project/outputs/preview.mp4',
      propsPath: '/project/render-props.json',
      publicDir: '/project/public',
      browserExecutable: '/browser',
    });
    expect(args).toEqual(expect.arrayContaining([
      'ResearchVideo',
      '--props=/project/render-props.json',
      '--public-dir=/project/public',
      '--scale=0.5',
      '--browser-executable=/browser',
    ]));
  });

  it('requires final H264/AAC 1080p 30fps media', () => {
    const issues = validateResearchRenderProbe({
      mode: 'final',
      expectedDurationSeconds: 180,
      probe: {streams: [{codec_type: 'video', codec_name: 'h264', width: 1920, height: 1080, avg_frame_rate: '30/1'}, {codec_type: 'audio', codec_name: 'aac'}], format: {duration: '180.1', size: '100000'}},
    });
    expect(issues).toEqual([]);
  });

  it('detects persistent black frames while allowing brief transitions', () => {
    expect(parseBlackFrameReport('[blackdetect] black_start:1 black_end:1.2 black_duration:0.2')).toEqual({
      intervals: [{start: 1, end: 1.2, duration: 0.2}],
      blocking: [],
    });
    expect(parseBlackFrameReport('[blackdetect] black_start:3 black_end:4.4 black_duration:1.4').blocking).toHaveLength(1);
  });

  it('detects sampled frames with no meaningful luminance range', () => {
    const report = parseBlankFrameReport([
      'frame:0 pts:0',
      'lavfi.signalstats.YMIN=235',
      'lavfi.signalstats.YMAX=235',
      'frame:1 pts:30',
      'lavfi.signalstats.YMIN=16',
      'lavfi.signalstats.YMAX=220',
    ].join('\n'));
    expect(report.samples).toHaveLength(2);
    expect(report.blocking).toEqual([{frame: 0, ymin: 235, ymax: 235, range: 0}]);
  });

  it('builds Studio args and enforces render state transitions', () => {
    expect(buildResearchStudioArgs({propsPath: '/p/render-props.json', publicDir: '/p/public'})).toEqual([
      'studio', 'src/index.ts', '--props=/p/render-props.json', '--public-dir=/p/public', '--webpack-poll=500',
    ]);
    expect(determineRenderTransitions({mode: 'preview', status: 'assets_ready'})).toEqual(['preview_ready', 'technical_qc_passed', 'awaiting_preview_approval']);
    expect(determineRenderTransitions({mode: 'final', status: 'qc_passed'})).toEqual(['final_ready']);
    expect(() => determineRenderTransitions({mode: 'final', status: 'assets_ready'})).toThrow(/qc_passed/i);
  });

  it('samples a stable and concluding frame for every visual beat', () => {
    const samples = buildBeatReviewSamples({
      fps: 30,
      scenes: [
        {id: 'beat-1', sourceClaimIds: ['claim-1'], visualBeat: {visualStrategy: 'infographic'}},
        {id: 'beat-2', sourceClaimIds: ['claim-2'], visualBeat: {visualStrategy: 'generated-image'}},
      ],
      entries: [
        {sceneId: 'beat-1', startFrame: 0, endFrame: 180},
        {sceneId: 'beat-2', startFrame: 180, endFrame: 360},
      ],
    });
    expect(samples).toHaveLength(4);
    expect(samples.map((sample) => sample.phase)).toEqual(['stable', 'emphasis', 'stable', 'emphasis']);
    expect(samples[0]).toMatchObject({beatId: 'beat-1', frame: 81, claimIds: ['claim-1'], visualStrategy: 'infographic'});
    expect(samples[3]).toMatchObject({beatId: 'beat-2', frame: 333, visualStrategy: 'generated-image'});
  });

  it('uses MotionProgram QA frames when a V2 program is available', () => {
    const samples = buildBeatReviewSamples({
      fps: 30,
      scenes: [{id: 'beat-1', sourceClaimIds: ['claim-1'], visualBeat: {visualStrategy: 'infographic'}}],
      entries: [{sceneId: 'beat-1', startFrame: 0, endFrame: 180}],
      motionProgram: {beats: [{beatId: 'beat-1', recipeId: 'compile-pipeline', qaFrames: [96, 165]}]},
    });
    expect(samples.map((sample) => sample.frame)).toEqual([96, 165]);
    expect(samples.every((sample) => sample.recipeId === 'compile-pipeline')).toBe(true);
  });

  it('measures meaningful QA-frame ROI change while excluding the subtitle band', async () => {
    const directory = await mkdtemp(path.join(os.tmpdir(), 'research-video-pixel-change-'));
    try {
      const frame = async (name, paint) => {
        const canvas = createCanvas(100, 100);
        const context = canvas.getContext('2d');
        context.fillStyle = '#ffffff';
        context.fillRect(0, 0, 100, 100);
        paint(context);
        const file = path.join(directory, name);
        await writeFile(file, await canvas.encode('png'));
        return file;
      };
      const first = await frame('first.png', () => undefined);
      const subtitleOnly = await frame('subtitle.png', (context) => {context.fillStyle = '#000000'; context.fillRect(0, 82, 100, 18);});
      const meaningful = await frame('meaningful.png', (context) => {context.fillStyle = '#000000'; context.fillRect(30, 30, 24, 24);});
      const excluded = await measureFramePixelChange({firstPath: first, secondPath: subtitleOnly});
      const changed = await measureFramePixelChange({firstPath: first, secondPath: meaningful});
      expect(excluded.changedPixels).toBe(0);
      expect(classifyFramePixelChange(excluded)).toMatchObject({severity: 'blocker', code: 'INSUFFICIENT_VISUAL_CHANGE'});
      expect(changed.ratio).toBeGreaterThan(0.01);
      expect(classifyFramePixelChange(changed)).toBeNull();
    } finally {
      await rm(directory, {recursive: true, force: true});
    }
  });

  it('lays out 28 labeled beat samples in a 4-column contact sheet', () => {
    const samples = Array.from({length: 28}, (_, index) => ({
      beatId: `beat-${index + 1}`,
      phase: index % 2 === 0 ? 'stable' : 'emphasis',
      frame: index * 90,
      startSeconds: index * 3,
      endSeconds: index * 3 + 6,
      claimIds: [`claim-${index + 1}`],
      visualStrategy: index % 3 === 0 ? 'generated-image' : 'infographic',
    }));
    const value = buildBeatContactSheetLayout({samples, columns: 4});
    expect(value).toMatchObject({columns: 4, rows: 7, width: 1920, height: 2310});
    expect(value.tiles[0].labelLines.join(' ')).toContain('beat-1');
    expect(value.tiles[0].labelLines.join(' ')).toContain('claim-1');
    expect(value.tiles[0].labelLines.join(' ')).toContain('generated-image');
    expect(value.tiles[0].labelLines.join(' ')).toContain('0.00-6.00s');
  });

  it('preserves long beat, claim, strategy, and time labels without truncation', () => {
    const longBeat = `beat-${'x'.repeat(59)}`;
    const longClaims = [`claim-${'a'.repeat(58)}`, `claim-${'b'.repeat(58)}`];
    const layout = buildBeatContactSheetLayout({samples:[{beatId:longBeat,phase:'stable',frame:1,startSeconds:1.23,endSeconds:7.89,claimIds:longClaims,visualStrategy:'generated-image'}]});
    const label = layout.tiles[0].labelLines.join(' ');
    expect(label).toContain(longBeat);
    expect(label).toContain(longClaims[0]);
    expect(label).toContain(longClaims[1]);
    expect(label).toContain('generated-image');
    expect(label).toContain('1.23-7.89s');
    expect(label).not.toContain('...');
  });

  it('renders beat frames and metadata into a valid JPEG contact sheet', async () => {
    const directory = await mkdtemp(path.join(os.tmpdir(), 'research-video-contact-sheet-'));
    try {
      const framePath = path.join(directory, 'frame.png');
      const outputPath = path.join(directory, 'contact-sheet.jpg');
      const frame = createCanvas(480, 270);
      const context = frame.getContext('2d');
      context.fillStyle = '#2f6f62';
      context.fillRect(0, 0, 480, 270);
      await frame.encode('png').then((buffer) => import('node:fs/promises').then(({writeFile}) => writeFile(framePath, buffer)));
      const samples = [{beatId: 'beat-1', phase: 'stable', frame: 81, startSeconds: 0, endSeconds: 6, claimIds: ['claim-1'], visualStrategy: 'infographic'}];
      const result = await renderBeatContactSheet({samples, framePaths: [framePath], outputPath, columns: 4});
      const jpeg = await readFile(outputPath);
      expect(result).toMatchObject({width: 1920, height: 330, rows: 1});
      expect(jpeg.subarray(0, 2)).toEqual(Buffer.from([0xff, 0xd8]));
      expect(jpeg.subarray(-2)).toEqual(Buffer.from([0xff, 0xd9]));
    } finally {
      await rm(directory, {recursive: true, force: true});
    }
  });
});
