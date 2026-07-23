const round = (value) => Number(value.toFixed(3));

const engineeringLabel = /^(?:[a-z]+\d*[_-])+[a-z0-9_-]+$/iu;

export const estimateNarrationSeconds = (text) => round([...text.replace(/\s/gu, '')].length / 4 + 0.5);

export const assessNarrationTiming = ({plannedSeconds, sourceSeconds}) => {
  const tempo = sourceSeconds > plannedSeconds * 1.05 ? 1.05 : 1;
  const finalSeconds = round(sourceSeconds / tempo);
  const overflowRatio = round((finalSeconds - plannedSeconds) / plannedSeconds);
  const code = overflowRatio > 0.15
    ? 'NARRATION_OVERFLOW'
    : overflowRatio < -0.15
      ? 'NARRATION_UNDERFLOW'
      : null;
  const blocked = code !== null;
  return {
    tempo,
    finalSeconds,
    overflowRatio,
    blocked,
    ...(code ? {
      code,
      suggestedMaximumCharacters: Math.max(1, Math.floor((plannedSeconds - 0.5) * 4)),
    } : {}),
  };
};

export const alignNarrationCues = ({cues, durations}) => {
  if (cues.length !== durations.length) throw new Error('Cue duration count must match narration cues.');
  let cursor = 0;
  return cues.map((cue, index) => {
    const startSeconds = cursor;
    cursor = round(cursor + durations[index]);
    return {cueId: cue.id, text: cue.captionText, startSeconds, endSeconds: cursor};
  });
};

export const buildQualityReport = ({projectId, inputHash, beats}) => {
  const issues = [];
  for (const [index, beat] of beats.entries()) {
    const timing = assessNarrationTiming({plannedSeconds: beat.plannedSeconds, sourceSeconds: beat.finalSeconds});
    if (timing.code === 'NARRATION_OVERFLOW') issues.push({severity: 'blocker', code: timing.code, beatId: beat.id, message: `旁白超过计划时长 ${Math.round(timing.overflowRatio * 100)}%。`});
    if (timing.code === 'NARRATION_UNDERFLOW') issues.push({severity: 'blocker', code: timing.code, beatId: beat.id, message: `旁白比计划时长短 ${Math.round(Math.abs(timing.overflowRatio) * 100)}%，会留下过长的无声画面。`});
    if (!beat.claimIds?.length) issues.push({severity: 'blocker', code: 'CLAIM_MISSING', beatId: beat.id, message: '视觉节拍缺少 Claim 引用。'});
    if (beat.displayTitle === undefined || !String(beat.displayTitle).trim()) issues.push({severity: 'blocker', code: 'DISPLAY_TITLE_MISSING', beatId: beat.id, message: '片段缺少面向观众的业务标题。'});
    else if (engineeringLabel.test(String(beat.displayTitle).trim())) issues.push({severity: 'blocker', code: 'ENGINEERING_LABEL_VISIBLE', beatId: beat.id, message: '片段标题仍是内部工程标识。'});
    if (beat.requiredImage && !beat.imageAvailable) issues.push({severity: 'blocker', code: 'REQUIRED_IMAGE_MISSING', beatId: beat.id, message: '必需图片未生成或不可用。'});
    else if (beat.requestedImage && !beat.imageAvailable) issues.push({severity: 'warning', code: 'OPTIONAL_IMAGE_FALLBACK', beatId: beat.id, message: '可选图片未生成，已回退为信息图。'});
    for (const caption of beat.captionSegments ?? []) {
      if (caption.endSeconds - caption.startSeconds >= 8) issues.push({severity: 'warning', code: 'CAPTION_TOO_LONG', beatId: beat.id, message: '字幕片段持续达到或超过 8 秒。'});
    }
    const previous = beats[index - 1];
    if (previous?.message && beat.message && previous.message.trim() === beat.message.trim()) {
      issues.push({severity: 'warning', code: 'ADJACENT_MESSAGE_REPEAT', beatId: beat.id, message: '相邻视觉节拍重复同一主信息。'});
    }
  }
  return {
    schemaVersion: 1,
    projectId,
    inputHash,
    generatedAt: new Date().toISOString(),
    status: issues.some((issue) => issue.severity === 'blocker') ? 'blocked' : issues.length ? 'warning' : 'passed',
    dimensions: {
      content: {status: beats.every((beat) => beat.claimIds?.length) ? 'passed' : 'blocked'},
      evidence: {status: beats.every((beat) => beat.claimIds?.length) ? 'passed' : 'blocked'},
      narration: {status: issues.some((issue) => issue.code === 'NARRATION_OVERFLOW' || issue.code === 'NARRATION_UNDERFLOW') ? 'blocked' : 'passed'},
      subtitles: {status: issues.some((issue) => issue.code === 'CAPTION_TOO_LONG') ? 'warning' : 'passed'},
      images: {status: issues.some((issue) => issue.code === 'REQUIRED_IMAGE_MISSING') ? 'blocked' : issues.some((issue) => issue.code === 'OPTIONAL_IMAGE_FALLBACK') ? 'warning' : 'passed'},
      visualRhythm: {status: issues.some((issue) => issue.code === 'ADJACENT_MESSAGE_REPEAT') ? 'warning' : 'passed'},
      technicalMedia: {status: 'pending'},
    },
    beats,
    issues,
  };
};

export const applyTechnicalMediaQuality = ({report, probe, blackFrames, blankFrames, loudness, mode, visualMotion = []}) => {
  const motionIssues = visualMotion
    .filter((measurement) => measurement.code)
    .map(({beatId, severity, code, message}) => ({beatId, severity, code, message}));
  const replacedCodes = new Set(['INSUFFICIENT_VISUAL_CHANGE', 'EXCESSIVE_GLOBAL_MOTION']);
  const issues = [
    ...(report.issues ?? []).filter((issue) => !replacedCodes.has(issue.code)),
    ...motionIssues,
  ];
  const motionBlocked = motionIssues.some((issue) => issue.severity === 'blocker');
  const motionWarning = motionIssues.some((issue) => issue.severity === 'warning');
  const narrativeVisualWarning = issues.some((issue) => issue.code === 'ADJACENT_MESSAGE_REPEAT');
  const visualStatus = motionBlocked
    ? 'blocked'
    : motionWarning || narrativeVisualWarning
      ? 'warning'
      : 'passed';
  return {
    ...report,
    status: issues.some((issue) => issue.severity === 'blocker') ? 'blocked' : issues.length ? 'warning' : 'passed',
    issues,
    dimensions: {
      ...report.dimensions,
      visualRhythm: {...(report.dimensions?.visualRhythm ?? {}), status: visualStatus, qaFrameMeasurements: visualMotion},
      technicalMedia: {
        status: motionBlocked ? 'blocked' : 'passed',
        mode,
        codec: probe.streams?.find((stream) => stream.codec_type === 'video')?.codec_name ?? null,
        audioCodec: probe.streams?.find((stream) => stream.codec_type === 'audio')?.codec_name ?? null,
        blackFrameBlockers: blackFrames.blocking.length,
        blankFrameBlockers: blankFrames.blocking.length,
        integratedLufs: loudness.integratedLufs,
        visualMotionBlockers: motionIssues.filter((issue) => issue.severity === 'blocker').length,
        visualMotionWarnings: motionIssues.filter((issue) => issue.severity === 'warning').length,
      },
    },
  };
};

const semanticAnchors = (beat) => {
  const anchors = ['title', 'primary-value'];
  const data = beat.visualData ?? {};
  if (data.kind === 'cards') anchors.push(...(data.cards ?? []).map((_, index) => `card-${index + 1}`));
  if (data.kind === 'process') anchors.push(...(data.steps ?? []).map((_, index) => `step-${index + 1}`));
  if (data.kind === 'comparison') anchors.push('left', 'right');
  if (data.kind === 'network') anchors.push(...(data.nodes ?? []).map((node) => node.id));
  if (data.kind === 'chart') anchors.push(...(data.series ?? []).map((_, index) => `series-${index + 1}`));
  if (data.kind === 'layers') anchors.push(...(data.layers ?? []).map((_, index) => `layer-${index + 1}`));
  if (data.kind === 'calculation') anchors.push('inputs', 'result');
  if (data.kind === 'roadmap') anchors.push(...(data.milestones ?? []).map((_, index) => `milestone-${index + 1}`));
  if (['hook', 'statement', 'conclusion'].includes(data.kind)) anchors.push('message');
  return new Set(anchors.filter(Boolean));
};

const longestStaticGap = ({durationSeconds, motionCues, intentionalHolds}) => {
  const intervals = [
    ...(motionCues ?? []).map((cue) => [cue.atSeconds, cue.atSeconds + cue.durationSeconds]),
    ...(intentionalHolds ?? []).map((hold) => [hold.atSeconds, hold.atSeconds + hold.durationSeconds]),
  ]
    .filter(([start, end]) => Number.isFinite(start) && Number.isFinite(end))
    .map(([start, end]) => [Math.max(0, start), Math.min(durationSeconds, end)])
    .filter(([start, end]) => end >= start)
    .sort((left, right) => left[0] - right[0]);
  let cursor = 0;
  let longest = 0;
  for (const [start, end] of intervals) {
    longest = Math.max(longest, start - cursor);
    cursor = Math.max(cursor, end);
  }
  return Math.max(longest, durationSeconds - cursor);
};

const recipeFamilies = {
  'statement-spotlight': 'editorial', 'split-text-stagger': 'editorial',
  'fragmented-grid-build': 'modular', 'card-deal-accumulate': 'modular', 'list-stack-press': 'modular', 'row-embed': 'modular',
  'compile-pipeline': 'flow', 'diagram-cascade': 'flow', 'draw-path-trace': 'flow', 'integration-hub-map': 'flow',
  'axis-rescale': 'quantitative', 'dot-swarm-regroup': 'quantitative', 'comparison-scrub': 'quantitative', 'metric-roll-resolve': 'quantitative',
  'layered-runtime-dolly': 'spatial', 'timeline-travel': 'spatial',
};

const longestFrameGap = ({startFrame, endFrame, tracks}) => {
  const intervals = tracks
    .filter((track) => Number.isFinite(track.startFrame) && Number.isFinite(track.endFrame))
    .map((track) => [Math.max(startFrame, track.startFrame), Math.min(endFrame, track.endFrame)])
    .filter(([start, end]) => end > start)
    .sort((left, right) => left[0] - right[0]);
  let cursor = startFrame;
  let longest = 0;
  for (const [start, end] of intervals) { longest = Math.max(longest, start - cursor); cursor = Math.max(cursor, end); }
  return Math.max(longest, endFrame - cursor);
};

export const validateDirectorQuality = ({beats, director, planningHash, motionProgram}) => {
  const issues = [];
  if (!director) return ['DirectorSpec is missing for the V2 planning bundle.'];
  if (director.planningHash !== planningHash) issues.push('DirectorSpec planning hash is stale.');
  if (director.schemaVersion === 2) {
    if (!motionProgram?.beats) return [...issues, 'MotionProgram V2 is missing.'];
    const compiledById = new Map(motionProgram.beats.map((beat) => [beat.beatId, beat]));
    for (const [index, beat] of beats.entries()) {
      const direction = director.beats?.find((candidate) => candidate.beatId === beat.id);
      const compiled = compiledById.get(beat.id);
      if (!direction || !compiled) { issues.push(`Beat ${beat.id} is missing V2 director or MotionProgram coverage.`); continue; }
      if (new Set(compiled.stateFrames ?? []).size < 4) issues.push(`Beat ${beat.id} requires at least four visual states.`);
      if (!(compiled.tracks?.transition ?? []).length) issues.push(`Beat ${beat.id} is missing transition coverage.`);
      if (!(compiled.qaFrames ?? []).every((frame) => frame >= compiled.startFrame && frame < compiled.endFrame) || compiled.qaFrames?.[0] >= compiled.qaFrames?.[1]) issues.push(`Beat ${beat.id} has invalid QA frames.`);
      const visualTracks = ['anchor', 'camera', 'overlay', 'path'].flatMap((kind) => compiled.tracks?.[kind] ?? []);
      const gapSeconds = longestFrameGap({startFrame: compiled.startFrame, endFrame: compiled.endFrame, tracks: visualTracks}) / (motionProgram.fps ?? 30);
      if (gapSeconds > 1.5 && !(direction.intentionalHolds ?? []).length) issues.push(`Beat ${beat.id} has a static gap of ${round(gapSeconds)} seconds without an intentional hold.`);
      const previous = director.beats?.[index - 1];
      if (previous && recipeFamilies[previous.recipe?.recipeId] === recipeFamilies[direction.recipe?.recipeId]) issues.push(`Beat ${beat.id} repeats the adjacent recipe family ${recipeFamilies[direction.recipe?.recipeId]}.`);
      const previousId = beats[index - 1]?.id ?? null;
      const nextId = beats[index + 1]?.id ?? null;
      if (direction.continuityIn?.fromBeatId !== previousId || direction.continuityIn?.toBeatId !== beat.id || direction.continuityOut?.fromBeatId !== beat.id || direction.continuityOut?.toBeatId !== nextId) issues.push(`Beat ${beat.id} continuity must connect adjacent beats.`);
    }
    return issues;
  }
  const byId = new Map((director.beats ?? []).map((entry) => [entry.beatId, entry]));
  for (const [index, beat] of beats.entries()) {
    const direction = byId.get(beat.id);
    if (!direction) {
      issues.push(`Beat ${beat.id} is missing DirectorSpec coverage.`);
      continue;
    }
    if ((direction.motionCues ?? []).length < 3) issues.push(`Beat ${beat.id} requires at least three visual motion cues.`);
    const anchors = semanticAnchors(beat);
    for (const cue of direction.motionCues ?? []) {
      if (!anchors.has(cue.targetAnchor)) issues.push(`Beat ${beat.id} uses unknown anchor ${cue.targetAnchor}.`);
    }
    const gap = longestStaticGap({
      durationSeconds: beat.plannedDurationSeconds,
      motionCues: direction.motionCues,
      intentionalHolds: direction.intentionalHolds,
    });
    if (gap > 2.5) issues.push(`Beat ${beat.id} has a static gap of ${round(gap)} seconds without an intentional hold.`);
    if ((direction.soundCues ?? []).some((cue) => cue.gainDb > -6)) issues.push(`Beat ${beat.id} has a sound peak above the -6 dB safety limit.`);
    const previousId = beats[index - 1]?.id ?? null;
    const nextId = beats[index + 1]?.id ?? null;
    if (direction.continuityIn?.fromBeatId !== previousId || direction.continuityIn?.toBeatId !== beat.id || direction.continuityOut?.fromBeatId !== beat.id || direction.continuityOut?.toBeatId !== nextId) {
      issues.push(`Beat ${beat.id} continuity must connect adjacent beats.`);
    }
  }
  return issues;
};

const renderOnlyQualityCodes = new Set(['INSUFFICIENT_VISUAL_CHANGE', 'EXCESSIVE_GLOBAL_MOTION']);

export const validateQualityReport = ({report, beats, director, planningHash, motionProgram, ignoreTechnicalMedia = false}) => {
  const issues = [];
  if (!report || !Array.isArray(report.beats)) return ['V2 quality-report.json is missing or invalid.'];
  const measuredById = new Map(report.beats.map((beat) => [beat.id, beat]));
  for (const beat of beats) {
    const measured = measuredById.get(beat.id);
    if (!measured || !Number.isFinite(measured.finalSeconds)) {
      issues.push(`Beat ${beat.id} is missing measured narration quality data.`);
      continue;
    }
    const timing = assessNarrationTiming({
      plannedSeconds: beat.plannedDurationSeconds,
      sourceSeconds: measured.finalSeconds,
    });
    if (timing.code) issues.push(`Beat ${beat.id} failed ${timing.code}: measured ${measured.finalSeconds}s, planned ${beat.plannedDurationSeconds}s.`);
  }
  for (const issue of report.issues ?? []) {
    if (ignoreTechnicalMedia && renderOnlyQualityCodes.has(issue?.code)) continue;
    if (issue?.severity === 'blocker') issues.push(`Quality blocker ${issue.code ?? 'UNKNOWN'}${issue.beatId ? ` for ${issue.beatId}` : ''}: ${issue.message ?? 'No details.'}`);
  }
  if (director) issues.push(...validateDirectorQuality({beats, director, planningHash: planningHash ?? director.planningHash, motionProgram}));
  return issues;
};
