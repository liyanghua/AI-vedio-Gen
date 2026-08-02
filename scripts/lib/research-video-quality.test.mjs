import {describe, expect, it} from 'vitest';
import {
  alignNarrationCues,
  applyTechnicalMediaQuality,
  assessNarrationTiming,
  buildQualityReport,
  estimateNarrationSeconds,
  validateQualityReport,
  validateDirectorQuality,
} from './research-video-quality.mjs';

describe('research video quality gates', () => {
  it('estimates Chinese narration at four characters per second plus tail space', () => {
    expect(estimateNarrationSeconds('一二三四五六七八')).toBe(2.5);
  });

  it('uses at most 1.05x and blocks final narration more than 15 percent over plan', () => {
    expect(assessNarrationTiming({plannedSeconds: 6, sourceSeconds: 6.2})).toMatchObject({tempo: 1, blocked: false});
    expect(assessNarrationTiming({plannedSeconds: 6, sourceSeconds: 6.8})).toMatchObject({tempo: 1.05, blocked: false});
    expect(assessNarrationTiming({plannedSeconds: 6, sourceSeconds: 8})).toMatchObject({tempo: 1.05, blocked: true, code: 'NARRATION_OVERFLOW'});
  });

  it('blocks narration that leaves more than fifteen percent of the beat without speech', () => {
    expect(assessNarrationTiming({plannedSeconds: 6, sourceSeconds: 5.2})).toMatchObject({
      blocked: false,
      finalSeconds: 5.2,
    });
    expect(assessNarrationTiming({plannedSeconds: 6, sourceSeconds: 4.5})).toMatchObject({
      blocked: true,
      code: 'NARRATION_UNDERFLOW',
    });
  });

  it('aligns every caption cue to measured cue durations without stretching the last caption', () => {
    expect(alignNarrationCues({
      cues: [
        {id: 'c1', spokenText: '第一句', captionText: '第一句'},
        {id: 'c2', spokenText: '第二句', captionText: '第二句'},
      ],
      durations: [1.25, 2.5],
    })).toEqual([
      {cueId: 'c1', text: '第一句', startSeconds: 0, endSeconds: 1.25},
      {cueId: 'c2', text: '第二句', startSeconds: 1.25, endSeconds: 3.75},
    ]);
  });

  it('produces hard-gate failures instead of hiding them behind a score', () => {
    const report = buildQualityReport({
      projectId: 'demo-project',
      inputHash: 'a'.repeat(64),
      beats: [{id: 'beat-1', plannedSeconds: 6, finalSeconds: 8, claimIds: ['claim-1'], requiredImage: true, imageAvailable: false, captionSegments: [{startSeconds: 0, endSeconds: 8, text: '过长字幕'}]}],
    });
    expect(report.status).toBe('blocked');
    expect(report.issues.map((issue) => issue.code)).toEqual(expect.arrayContaining(['NARRATION_OVERFLOW', 'REQUIRED_IMAGE_MISSING', 'CAPTION_TOO_LONG']));
    expect(Object.keys(report.dimensions)).toEqual([
      'content', 'evidence', 'narration', 'subtitles', 'images', 'visualRhythm', 'technicalMedia',
    ]);
    expect(report.dimensions.technicalMedia.status).toBe('pending');
  });

  it('blocks missing or engineering-facing beat titles before preview', () => {
    const report = buildQualityReport({
      projectId: 'demo-project',
      inputHash: 'a'.repeat(64),
      beats: [
        {id: 'b01_gap', displayTitle: 'b01_gap', plannedSeconds: 6, finalSeconds: 6, claimIds: ['claim-1'], captionSegments: []},
        {id: 'b02_product', plannedSeconds: 6, finalSeconds: 6, claimIds: ['claim-2'], captionSegments: []},
      ],
    });
    expect(report.status).toBe('blocked');
    expect(report.issues).toEqual(expect.arrayContaining([
      expect.objectContaining({code: 'ENGINEERING_LABEL_VISIBLE', beatId: 'b01_gap'}),
      expect.objectContaining({code: 'DISPLAY_TITLE_MISSING', beatId: 'b02_product'}),
    ]));
  });

  it('warns when adjacent beats repeat the same primary message', () => {
    const report = buildQualityReport({
      projectId: 'demo-project',
      inputHash: 'a'.repeat(64),
      beats: [
        {id: 'beat-1', message: '同一个结论', plannedSeconds: 6, finalSeconds: 6, claimIds: ['claim-1'], captionSegments: []},
        {id: 'beat-2', message: '同一个结论', plannedSeconds: 6, finalSeconds: 6, claimIds: ['claim-2'], captionSegments: []},
      ],
    });
    expect(report.issues).toContainEqual(expect.objectContaining({code: 'ADJACENT_MESSAGE_REPEAT', beatId: 'beat-2'}));
    expect(report.dimensions.visualRhythm.status).toBe('warning');
  });

  it('records QA-frame pixel blockers in the technical and visual quality dimensions', () => {
    const report = buildQualityReport({
      projectId: 'demo-project',
      inputHash: 'a'.repeat(64),
      beats: [{id: 'beat-1', displayTitle: '关键结论', message: '结论', plannedSeconds: 6, finalSeconds: 6, claimIds: ['claim-1'], captionSegments: []}],
    });
    const updated = applyTechnicalMediaQuality({
      report,
      probe: {streams: [{codec_type: 'video', codec_name: 'h264'}, {codec_type: 'audio', codec_name: 'aac'}]},
      blackFrames: {blocking: []},
      blankFrames: {blocking: []},
      loudness: {integratedLufs: -16},
      mode: 'preview',
      visualMotion: [{beatId: 'beat-1', changedPixels: 50, totalPixels: 10_000, ratio: 0.005, severity: 'blocker', code: 'INSUFFICIENT_VISUAL_CHANGE', message: 'Motion ROI changed 0.50%.'}],
    });
    expect(updated.status).toBe('blocked');
    expect(updated.dimensions.technicalMedia.status).toBe('blocked');
    expect(updated.dimensions.visualRhythm.status).toBe('blocked');
    expect(updated.issues).toContainEqual(expect.objectContaining({beatId: 'beat-1', code: 'INSUFFICIENT_VISUAL_CHANGE'}));
  });

  it('clears a stale visual motion blocker after a successful preview retry', () => {
    const report = buildQualityReport({
      projectId: 'demo-project',
      inputHash: 'a'.repeat(64),
      beats: [{id: 'beat-1', displayTitle: '关键结论', message: '结论', plannedSeconds: 6, finalSeconds: 6, claimIds: ['claim-1'], captionSegments: []}],
    });
    const technical = {
      probe: {streams: [{codec_type: 'video', codec_name: 'h264'}, {codec_type: 'audio', codec_name: 'aac'}]},
      blackFrames: {blocking: []},
      blankFrames: {blocking: []},
      loudness: {integratedLufs: -16},
      mode: 'preview',
    };
    const blocked = applyTechnicalMediaQuality({
      ...technical,
      report,
      visualMotion: [{beatId: 'beat-1', changedPixels: 50, totalPixels: 10_000, ratio: 0.005, severity: 'blocker', code: 'INSUFFICIENT_VISUAL_CHANGE', message: 'Motion ROI changed 0.50%.'}],
    });
    const recovered = applyTechnicalMediaQuality({
      ...technical,
      report: blocked,
      visualMotion: [{beatId: 'beat-1', changedPixels: 150, totalPixels: 10_000, ratio: 0.015}],
    });

    expect(recovered.status).toBe('passed');
    expect(recovered.dimensions.visualRhythm.status).toBe('passed');
    expect(recovered.dimensions.technicalMedia.visualMotionBlockers).toBe(0);
    expect(recovered.issues).not.toContainEqual(expect.objectContaining({code: 'INSUFFICIENT_VISUAL_CHANGE'}));
  });

  it('reports an optional requested image fallback as a visible warning', () => {
    const report = buildQualityReport({
      projectId: 'demo-project', inputHash: 'a'.repeat(64),
      beats: [{id: 'beat-1', displayTitle: '真实业务现场', message: '现场', plannedSeconds: 6, finalSeconds: 5.2, claimIds: ['claim-1'], requestedImage: true, requiredImage: false, imageAvailable: false, captionSegments: []}],
    });
    expect(report.status).toBe('warning');
    expect(report.issues).toContainEqual(expect.objectContaining({code: 'OPTIONAL_IMAGE_FALLBACK', beatId: 'beat-1'}));
    expect(report.dimensions.images.status).toBe('warning');
  });

  it('reports narration underflow as a hard quality gate', () => {
    const report = buildQualityReport({
      projectId: 'demo-project', inputHash: 'a'.repeat(64),
      beats: [{id: 'beat-1', message: '结论', plannedSeconds: 6, finalSeconds: 4, claimIds: ['claim-1'], captionSegments: []}],
    });
    expect(report.status).toBe('blocked');
    expect(report.issues).toContainEqual(expect.objectContaining({code: 'NARRATION_UNDERFLOW', beatId: 'beat-1'}));
    expect(report.dimensions.narration.status).toBe('blocked');
  });

  it('revalidates stale quality reports against the current V2 beats', () => {
    const issues = validateQualityReport({
      report: {status: 'warning', issues: [], beats: [{id: 'beat-1', plannedSeconds: 6, finalSeconds: 4}]},
      beats: [{id: 'beat-1', plannedDurationSeconds: 6}, {id: 'beat-2', plannedDurationSeconds: 5}],
    });
    expect(issues).toEqual(expect.arrayContaining([
      expect.stringMatching(/beat-1.*NARRATION_UNDERFLOW/),
      expect.stringMatching(/beat-2.*missing/i),
    ]));
  });

  it('ignores stale render-only blockers while assets are waiting for a new preview', () => {
    const issues = validateQualityReport({
      report: {
        status: 'blocked',
        beats: [{id: 'beat-1', plannedSeconds: 6, finalSeconds: 6}],
        issues: [
          {severity: 'blocker', code: 'INSUFFICIENT_VISUAL_CHANGE', beatId: 'beat-1', message: 'Old preview measurement.'},
          {severity: 'warning', code: 'OPTIONAL_IMAGE_FALLBACK', beatId: 'beat-1', message: 'Expected fallback.'},
        ],
      },
      beats: [{id: 'beat-1', plannedDurationSeconds: 6}],
      ignoreTechnicalMedia: true,
    });

    expect(issues).toEqual([]);
  });

  it('blocks incomplete director coverage, unknown anchors, long static gaps, and loud sound cues', () => {
    const beats = [
      {id:'beat-1',plannedDurationSeconds:6,narrationCues:[{id:'cue-1'}],visualData:{kind:'cards',cards:[{},{}]}},
      {id:'beat-2',plannedDurationSeconds:6,narrationCues:[{id:'cue-2'}],visualData:{kind:'statement'}},
    ];
    const director = {planningHash:'a'.repeat(64),beats:[
      {beatId:'beat-1',motionCues:[{id:'m1',targetAnchor:'card-9',atSeconds:0,durationSeconds:.3},{id:'m2',targetAnchor:'title',atSeconds:3,durationSeconds:.3}],soundCues:[{id:'s1',atSeconds:1,gainDb:-4}],intentionalHolds:[],continuityIn:{fromBeatId:null,toBeatId:'beat-1'},continuityOut:{fromBeatId:'beat-1',toBeatId:'beat-9'}},
    ]};
    const issues = validateDirectorQuality({beats,director,planningHash:'a'.repeat(64)});
    expect(issues).toEqual(expect.arrayContaining([
      expect.stringMatching(/beat-1.*three visual/i),
      expect.stringMatching(/beat-1.*unknown anchor/i),
      expect.stringMatching(/beat-1.*static gap/i),
      expect.stringMatching(/beat-1.*sound peak/i),
      expect.stringMatching(/beat-2.*missing/i),
      expect.stringMatching(/beat-1.*adjacent/i),
    ]));
  });

  it('validates V2 recipe states, transitions, and QA frames while allowing one adjacent family pair', () => {
    const beats = [
      {id:'beat-1',plannedDurationSeconds:6,visualData:{kind:'cards',cards:[{},{},{}]}},
      {id:'beat-2',plannedDurationSeconds:6,visualData:{kind:'process',steps:[{},{}]}},
    ];
    const director = {schemaVersion:2,planningHash:'a'.repeat(64),beats:[
      {beatId:'beat-1',recipe:{recipeId:'fragmented-grid-build'},continuityIn:{fromBeatId:null,toBeatId:'beat-1'},continuityOut:{fromBeatId:'beat-1',toBeatId:'beat-2'},soundPattern:{events:[]},intentionalHolds:[]},
      {beatId:'beat-2',recipe:{recipeId:'compile-pipeline'},continuityIn:{fromBeatId:'beat-1',toBeatId:'beat-2'},continuityOut:{fromBeatId:'beat-2',toBeatId:null},soundPattern:{events:[]},intentionalHolds:[]},
    ]};
    const motionProgram = {fps:30,beats:[
      {beatId:'beat-1',recipeId:'fragmented-grid-build',startFrame:0,endFrame:180,stateFrames:[0,30,90,140],qaFrames:[90,160],tracks:{anchor:[{startFrame:0,endFrame:180}],camera:[],overlay:[],path:[],sound:[],transition:[{}]}},
      {beatId:'beat-2',recipeId:'compile-pipeline',startFrame:180,endFrame:360,stateFrames:[180,210,270,320],qaFrames:[270,340],tracks:{anchor:[{startFrame:180,endFrame:360}],camera:[],overlay:[],path:[],sound:[],transition:[{}]}},
    ]};
    expect(validateDirectorQuality({beats,director,planningHash:'a'.repeat(64),motionProgram})).toEqual([]);
    director.beats[1].recipe.recipeId = 'fragmented-grid-build';
    motionProgram.beats[0].stateFrames = [0, 90, 140];
    motionProgram.beats[0].tracks.transition = [];
    const issues = validateDirectorQuality({beats,director,planningHash:'a'.repeat(64),motionProgram});
    expect(issues).toEqual(expect.arrayContaining([
      expect.stringMatching(/four visual states/i),
      expect.stringMatching(/transition coverage/i),
    ]));
    expect(issues).not.toEqual(expect.arrayContaining([expect.stringMatching(/adjacent recipe family/i)]));
  });
});
