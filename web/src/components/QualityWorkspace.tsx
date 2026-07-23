import {useEffect, useMemo, useRef, useState} from 'react';
import {Check, CircleAlert, Columns2, Image as ImageIcon, Play, Save, ShieldCheck, SlidersHorizontal} from 'lucide-react';
import type {HumanReviewScores, PlanningBundle, ReviewDraft, ReviewDraftDiff, ReviewWorkspace} from '../../../shared';
import {api, apiErrorText, type BeatPreviewDescriptor, type ShotRecipeResponse} from '../api';
import {RecipeCandidateGallery} from './RecipeCandidateGallery';
import {RecipeParameterInspector} from './RecipeParameterInspector';
import {RecipePhaseTimeline} from './RecipePhaseTimeline';

type BeatSource = {
  schemaVersion: 2;
  chapters?: Array<{id: string; title: string; purpose: string}>;
  beats?: Array<{id: string; displayTitle?: string; chapterId: string; purpose: string; message: string; narrationCues: Array<{id: string; spokenText: string; captionText: string}>; sourceClaimIds: string[]; plannedDurationSeconds: number; visualStrategy: string; visualData?: Record<string, unknown>; assetRequest?: {prompt?: string; required?: boolean; candidates?: number} | null}>;
};
type QualityReport = {status?: string; issues?: Array<{severity: string; code: string; beatId?: string; message: string}>; beats?: Array<{id: string; plannedSeconds: number; finalSeconds: number; captionSegments?: unknown[]}>};
type AssetLedger = {imageGeneration?: {candidates?: Array<{candidateId: string; beatId: string; file: string; selected: boolean}>}};
type ReviewStatus = 'pending' | 'passed' | 'warning';

interface QualityWorkspaceProps {
  projectId: string;
  status: string;
  source: PlanningBundle | BeatSource | null;
  quality: QualityReport | null;
  assets: AssetLedger | null;
  review: Record<string, ReviewStatus>;
  onSelectCandidate: (candidateId: string) => void;
  onReviewBeat: (beatId: string, status: ReviewStatus, scores?: HumanReviewScores, note?: string) => void;
  onApprovePreview: () => void;
  workspace?: ReviewWorkspace | null;
  draftDiff?: ReviewDraftDiff | null;
  onSaveDraft?: (draft: ReviewDraft) => void;
  onValidateDraft?: (draft: ReviewDraft) => void;
  onApplyDraft?: () => void;
  onRegenerateImages?: (beatIds: string[]) => void;
  imageRegenerationDisabledReason?: string | null;
  onSelectedBeatChange?: (beatId: string) => void;
}

const scoreLabels: Array<[keyof HumanReviewScores, string]> = [
  ['contentAccuracy', '内容准确'],
  ['visualComplementarity', '图文一致'],
  ['rhythm', '节奏'],
  ['pictureQuality', '画面'],
  ['subtitleQuality', '字幕'],
  ['soundQuality', '声音'],
  ['continuity', '承上启下'],
];

const defaultScores = (): HumanReviewScores => ({
  contentAccuracy: 3,
  visualComplementarity: 3,
  rhythm: 3,
  pictureQuality: 3,
  subtitleQuality: 3,
  soundQuality: 3,
  continuity: 3,
});

const seconds = (frames: number, fps: number) => frames / fps;
const formatTime = (value: number) => `${Math.floor(value / 60).toString().padStart(2, '0')}:${(value % 60).toFixed(1).padStart(4, '0')}`;
const isBeatSource = (source: QualityWorkspaceProps['source']): source is BeatSource => source?.schemaVersion === 2;
const asQualityReport = (value: ReviewWorkspace['qualityReport']): QualityReport | null => {
  if (!value || typeof value !== 'object') return null;
  const report = value as QualityReport;
  if (report.issues !== undefined && !Array.isArray(report.issues)) return null;
  if (report.beats !== undefined && !Array.isArray(report.beats)) return null;
  return report;
};

const buildDraft = (workspace: ReviewWorkspace): ReviewDraft => workspace.reviewDraft ?? {
  schemaVersion: 1,
  projectId: workspace.projectId,
  basePlanningHash: workspace.planningHash,
  baseDirectorHash: workspace.directorHash,
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
  planningBundle: structuredClone(workspace.planningBundle),
  directorSpec: structuredClone(workspace.directorSpec),
  ...(workspace.visualStyleOverrides ? {visualStyleOverrides: structuredClone(workspace.visualStyleOverrides)} : {}),
  ...(workspace.directorSpec.schemaVersion === 2 ? {registryVersion: workspace.directorSpec.registryVersion} : {}),
};

type DirectorBeat = ReviewWorkspace['directorSpec']['beats'][number];
const isV1Direction = (direction: DirectorBeat): direction is Extract<DirectorBeat, {motionCues: unknown}> => 'motionCues' in direction;

const Overview = ({projectId, status, source, quality, assets, review, onSelectCandidate, onReviewBeat, onApprovePreview, onRegenerateImages, imageRegenerationDisabledReason}: QualityWorkspaceProps) => {
  if (!isBeatSource(source) || !source.beats?.length) return <div className="planning-empty"><CircleAlert size={22}/><p>这是旧版策划包。可继续渲染，但字幕时间和图文一致性需要人工逐场景复核；创建新修订可升级为视觉节拍。</p></div>;
  const sourceBeats = source.beats;
  const reportedIssues = quality?.issues ?? [];
  const derivedTimingIssues = source.beats.flatMap((beat) => {
    const measured = quality?.beats?.find((item) => item.id === beat.id);
    if (!measured) return [];
    const ratio = (measured.finalSeconds - beat.plannedDurationSeconds) / beat.plannedDurationSeconds;
    if (Math.abs(ratio) <= 0.15) return [];
    const code = ratio > 0 ? 'NARRATION_OVERFLOW' : 'NARRATION_UNDERFLOW';
    if (reportedIssues.some((issue) => issue.beatId === beat.id && issue.code === code)) return [];
    return [{severity: 'blocker', code, beatId: beat.id, message: ratio > 0 ? `旁白超过计划时长 ${Math.round(ratio * 100)}%。` : `旁白比计划时长短 ${Math.round(Math.abs(ratio) * 100)}%，会留下过长的无声画面。`}];
  });
  const allIssues = [...reportedIssues, ...derivedTimingIssues];
  const blockers = allIssues.filter((issue) => issue.severity === 'blocker');
  const candidates = assets?.imageGeneration?.candidates ?? [];
  const passedCount = sourceBeats.filter((beat) => review[beat.id] === 'passed').length;
  const allPassed = passedCount === sourceBeats.length;
  return <div className="quality-overview">
    <section className={`quality-summary status-${quality?.status ?? 'pending'}`}><div><ShieldCheck size={18}/><div><strong>逐节拍质量审核</strong><span>{passedCount} / {sourceBeats.length} 已通过 · {blockers.length ? `${blockers.length} 个阻断项` : '无阻断项'}</span></div></div>{status === 'awaiting_preview_approval' && <button className="primary-button" disabled={blockers.length > 0 || !allPassed} onClick={onApprovePreview}><Check size={15}/>批准预览</button>}</section>
    {(source.chapters ?? []).map((chapter) => <section className="quality-chapter" key={chapter.id}><header><span>{chapter.id}</span><div><h3>{chapter.title}</h3><p>{chapter.purpose}</p></div></header><div className="quality-beats">
      {sourceBeats.filter((beat) => beat.chapterId === chapter.id).map((beat) => {
        const measured = quality?.beats?.find((item) => item.id === beat.id);
        const issues = allIssues.filter((issue) => issue.beatId === beat.id);
        const images = candidates.filter((candidate) => candidate.beatId === beat.id);
        return <article key={beat.id} className={issues.some((issue) => issue.severity === 'blocker') ? 'blocked' : ''}>
          <div className="quality-beat-head"><div><span>{beat.id} · {beat.visualStrategy}</span><strong>{beat.message}</strong></div><span>{measured ? `${measured.finalSeconds.toFixed(2)} 秒 / 计划 ${beat.plannedDurationSeconds} 秒` : `${beat.plannedDurationSeconds} 秒`}</span></div>
          <p>{beat.purpose}</p><div className="quality-claims">{beat.sourceClaimIds.map((claim) => <code key={claim}>{claim}</code>)}</div>
          <ol>{beat.narrationCues.map((cue) => <li key={cue.id}><span>{cue.spokenText}</span><small>{cue.captionText}</small></li>)}</ol>
          {issues.map((issue) => <div key={`${issue.code}-${issue.message}`} className={`quality-issue ${issue.severity}`}><CircleAlert size={14}/>{issue.message}</div>)}
          <button className={review[beat.id] === 'passed' ? 'secondary-button review-passed' : 'secondary-button'} aria-label={review[beat.id] === 'passed' ? `标记 ${beat.id} 待审核` : `标记 ${beat.id} 已通过`} onClick={() => onReviewBeat(beat.id, review[beat.id] === 'passed' ? 'pending' : 'passed')}><Check size={14}/>{review[beat.id] === 'passed' ? '已通过' : '标记通过'}</button>
          {beat.assetRequest && onRegenerateImages && <><button className="secondary-button" disabled={Boolean(imageRegenerationDisabledReason)} onClick={() => onRegenerateImages([beat.id])}><ImageIcon size={14}/>重新生成本段图片</button>{imageRegenerationDisabledReason && <p className="inline-error">{imageRegenerationDisabledReason}</p>}</>}
          {images.length > 0 && <div className="image-candidates">{images.map((candidate) => <figure key={candidate.candidateId} className={candidate.selected ? 'selected' : ''}><img src={api.mediaUrl(projectId, `public/${candidate.file}`)} alt={`${beat.id} 图片候选 ${candidate.candidateId}`}/><figcaption><span>{candidate.candidateId}</span><button className="secondary-button" disabled={candidate.selected} aria-label={`选择候选 ${candidate.candidateId}`} onClick={() => onSelectCandidate(candidate.candidateId)}>{candidate.selected ? <Check size={14}/> : <ImageIcon size={14}/>} {candidate.selected ? '已选择' : '选择'}</button></figcaption></figure>)}</div>}
        </article>;
      })}
    </div></section>)}
  </div>;
};

const TimelineLane = ({label, cues, startFrame, endFrame}: {label: string; cues: Array<{id: string; startFrame: number; endFrame: number; text?: string; targetAnchor?: string; action?: string; kind?: string}>; startFrame: number; endFrame: number}) => {
  const length = Math.max(1, endFrame - startFrame);
  return <div className="review-timeline-lane"><strong>{label}</strong><div className="review-timeline-rail">{cues.map((cue) => <span key={cue.id} style={{left: `${Math.max(0, (cue.startFrame - startFrame) / length * 100)}%`, width: `${Math.max(3, (cue.endFrame - cue.startFrame) / length * 100)}%`}} title={`${cue.id} ${cue.text ?? cue.targetAnchor ?? cue.kind ?? ''}`}>{cue.text ?? cue.action ?? cue.kind ?? cue.id}</span>)}</div></div>;
};

const ReviewDesk = ({projectId, quality, review, onReviewBeat, workspace, draftDiff, onSaveDraft, onValidateDraft, onApplyDraft, onRegenerateImages, imageRegenerationDisabledReason, onSelectedBeatChange}: QualityWorkspaceProps & {workspace: ReviewWorkspace}) => {
  const [selectedBeatId, setSelectedBeatId] = useState(workspace.planningBundle.beats[0]?.id ?? '');
  const [wholeVideo, setWholeVideo] = useState(false);
  const [abMode, setAbMode] = useState(false);
  const [draft, setDraft] = useState<ReviewDraft>(() => buildDraft(workspace));
  const [recipeData, setRecipeData] = useState<ShotRecipeResponse | null>(null);
  const [beatPreview, setBeatPreview] = useState<BeatPreviewDescriptor | null>(null);
  const [recipeError, setRecipeError] = useState<{beatId: string; message: string} | null>(null);
  const [scores, setScores] = useState<Record<string, HumanReviewScores>>(() => Object.fromEntries((workspace.previewReview?.beats ?? []).map((beat) => [beat.beatId, beat.scores ?? defaultScores()])));
  const videoRef = useRef<HTMLVideoElement>(null);
  const effectiveQuality = quality ?? asQualityReport(workspace.qualityReport);
  const beats = draft.planningBundle.beats;
  const index = Math.max(0, beats.findIndex((beat) => beat.id === selectedBeatId));
  const beat = beats[index];
  const previous = beats[index - 1];
  const next = beats[index + 1];
  const entry = workspace.compiledTimeline?.entries.find((item) => item.beatId === beat?.id) ?? null;
  const direction = draft.directorSpec.beats.find((item) => item.beatId === beat?.id);
  const claimById = useMemo(() => new Map(workspace.planningBundle.claims.map((claim) => [claim.id, claim])), [workspace.planningBundle.claims]);
  const activeRecipeData = recipeData?.beatId === selectedBeatId ? recipeData : null;
  const activeBeatPreview = beatPreview?.beatId === selectedBeatId ? beatPreview : null;
  const activeRecipeError = recipeError?.beatId === selectedBeatId ? recipeError.message : null;
  const startSeconds = activeBeatPreview?.status === 'ready'
    ? seconds(activeBeatPreview.frameRange.startFrame, activeBeatPreview.frameRange.fps)
    : entry ? seconds(entry.startFrame, workspace.compiledTimeline!.fps) : beats.slice(0, index).reduce((sum, item) => sum + item.plannedDurationSeconds, 0);
  const endSeconds = activeBeatPreview?.status === 'ready'
    ? seconds(activeBeatPreview.frameRange.endFrame, activeBeatPreview.frameRange.fps)
    : entry ? seconds(entry.endFrame, workspace.compiledTimeline!.fps) : startSeconds + (beat?.plannedDurationSeconds ?? 0);
  const baselineProjectId = /-r9$/u.test(projectId) ? projectId.replace(/-r9$/u, '-r8') : null;
  useEffect(() => {
    if (selectedBeatId) onSelectedBeatChange?.(selectedBeatId);
  }, [onSelectedBeatChange, selectedBeatId]);
  useEffect(() => {
    if (!wholeVideo && videoRef.current) videoRef.current.currentTime = startSeconds;
  }, [selectedBeatId, startSeconds, wholeVideo]);
  useEffect(() => {
    if (draft.directorSpec.schemaVersion !== 2 || !selectedBeatId) return;
    let cancelled = false;
    void Promise.all([
      api.shotRecipes(projectId, selectedBeatId),
      api.previewBeat(projectId, {beatId: selectedBeatId, basePlanningHash: workspace.planningHash, baseDirectorHash: workspace.directorHash}),
    ]).then(([recipes, preview]) => {
      if (!cancelled) { setRecipeData(recipes); setBeatPreview(preview); setRecipeError(null); }
    }).catch((error) => {
      if (!cancelled) setRecipeError({beatId: selectedBeatId, message: apiErrorText(error)});
    });
    return () => { cancelled = true; };
  }, [draft.directorSpec.schemaVersion, projectId, selectedBeatId, workspace.directorHash, workspace.planningHash]);
  if (!beat || !direction) return <div className="planning-empty"><CircleAlert size={22}/><p>导演方案与当前分镜不一致，请重新生成 DirectorSpec。</p></div>;

  const updateIntensity = (cueId: string, value: number) => {
    const nextDraft = structuredClone(draft);
    if (nextDraft.directorSpec.schemaVersion !== 1) return;
    const target = nextDraft.directorSpec.beats.find((item) => item.beatId === beat.id)?.motionCues.find((cue) => cue.id === cueId);
    if (target) target.intensity = value;
    nextDraft.updatedAt = new Date().toISOString();
    setDraft(nextDraft);
  };
  const updateV2Direction = (update: (target: Extract<DirectorBeat, {recipe: unknown}>) => void) => {
    const nextDraft = structuredClone(draft);
    if (nextDraft.directorSpec.schemaVersion !== 2) return;
    const target = nextDraft.directorSpec.beats.find((item) => item.beatId === beat.id);
    if (!target) return;
    update(target);
    nextDraft.updatedAt = new Date().toISOString();
    setDraft(nextDraft);
  };
  const updateDisplayTitle = (value: string) => {
    const nextDraft = structuredClone(draft);
    const target = nextDraft.planningBundle.beats.find((item) => item.id === beat.id);
    if (!target) return;
    target.displayTitle = value;
    nextDraft.updatedAt = new Date().toISOString();
    setDraft(nextDraft);
  };
  const recipeMetadata = !isV1Direction(direction)
    ? activeRecipeData?.recipes.find((recipe) => recipe.id === direction.recipe.recipeId)
    : null;
  const beatScores = scores[beat.id] ?? defaultScores();
  const issues = effectiveQuality?.issues?.filter((issue) => issue.beatId === beat.id) ?? [];
  const fps = workspace.compiledTimeline?.fps ?? 30;
  return <div className="review-desk" tabIndex={0} onKeyDown={(event) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowRight') setSelectedBeatId(beats[Math.min(beats.length - 1, index + 1)]!.id);
    if (event.key === 'ArrowUp' || event.key === 'ArrowLeft') setSelectedBeatId(beats[Math.max(0, index - 1)]!.id);
    if (event.key === ' ' && videoRef.current) { event.preventDefault(); if (videoRef.current.paused) void videoRef.current.play(); else videoRef.current.pause(); }
  }}>
    <aside className="review-beat-nav" aria-label="片段导航">{workspace.planningBundle.chapters.map((chapter) => <section key={chapter.id}><h3>{chapter.title}</h3>{beats.filter((item) => item.chapterId === chapter.id).map((item) => {
      const timeline = workspace.compiledTimeline?.entries.find((candidate) => candidate.beatId === item.id);
      const hasWarning = effectiveQuality?.issues?.some((issue) => issue.beatId === item.id);
      return <button key={item.id} className={item.id === beat.id ? 'selected' : ''} onClick={() => setSelectedBeatId(item.id)}><span><strong>{item.displayTitle ?? item.message}</strong><code>{item.id}</code><small>{timeline ? `${formatTime(seconds(timeline.startFrame, fps))} - ${formatTime(seconds(timeline.endFrame, fps))}` : `${item.plannedDurationSeconds} 秒`}</small></span><i className={`${review[item.id] ?? 'pending'} ${hasWarning ? 'warning' : ''}`}/></button>;
    })}</section>)}</aside>
    <div className="review-center" data-testid="review-center">
    <main className="review-stage">
      <div className="review-player-head"><div><label className="beat-display-title">片段标题<input aria-label="片段显示标题" minLength={4} maxLength={32} value={beat.displayTitle ?? beat.message} onChange={(event) => updateDisplayTitle(event.target.value)}/></label><span><code>{beat.id}</code> · {formatTime(startSeconds)} - {formatTime(endSeconds)} · 全片第 {index + 1}/{beats.length} 段</span></div><div>{baselineProjectId && <button className="secondary-button" aria-pressed={abMode} onClick={() => setAbMode((value) => !value)}><Columns2 size={14}/>A/B 对比</button>}<button className="secondary-button" onClick={() => setWholeVideo((value) => !value)}><Play size={14}/>{wholeVideo ? '循环当前片段' : '播放整片'}</button></div></div>
      {activeBeatPreview?.status === 'render-required' ? <div className="planning-empty beat-preview-stale"><CircleAlert size={20}/><p>当前导演草稿尚无匹配预览，请应用修订后重新生成预览。</p></div> : <div className={`review-video-grid ${abMode ? 'ab' : ''}`}><video ref={videoRef} controls preload="metadata" src={api.mediaUrl(projectId, activeBeatPreview?.mediaPath ?? 'outputs/preview.mp4')} onTimeUpdate={(event) => {if (!wholeVideo && event.currentTarget.currentTime >= endSeconds) event.currentTarget.currentTime = startSeconds;}}/>{abMode && baselineProjectId && <video controls preload="metadata" aria-label="r8 基线预览" src={api.mediaUrl(baselineProjectId, 'outputs/preview.mp4')}/>}</div>}
      <div className="adjacent-frames">
        {[['上一片段', previous?.message ?? '片头'], ['当前片段', beat.message], ['下一片段', next?.message ?? '片尾']].map(([label, message], frameIndex) => <figure key={label} className={frameIndex === 1 ? 'current' : ''}><div><span>{message}</span></div><figcaption>{label}</figcaption></figure>)}
      </div>
      <section className="review-timeline" aria-label="四轨时间线">
        <TimelineLane label="旁白 Cue" cues={entry?.narration ?? []} startFrame={entry?.startFrame ?? 0} endFrame={entry?.endFrame ?? beat.plannedDurationSeconds * fps}/>
        <TimelineLane label="字幕 Cue" cues={entry?.subtitles ?? []} startFrame={entry?.startFrame ?? 0} endFrame={entry?.endFrame ?? beat.plannedDurationSeconds * fps}/>
        <TimelineLane label="视觉 / Motion Cue" cues={entry?.motion ?? []} startFrame={entry?.startFrame ?? 0} endFrame={entry?.endFrame ?? beat.plannedDurationSeconds * fps}/>
        <TimelineLane label="音乐 / 音效 Cue" cues={entry?.sound ?? []} startFrame={entry?.startFrame ?? 0} endFrame={entry?.endFrame ?? beat.plannedDurationSeconds * fps}/>
      </section>
    </main>
    {!isV1Direction(direction) && activeRecipeData && <section className="recipe-workspace" data-testid="recipe-workspace"><RecipeCandidateGallery currentRecipeId={direction.recipe.recipeId} candidates={activeRecipeData.candidates} recipes={activeRecipeData.recipes} onSelect={(candidate) => updateV2Direction((target) => {target.recipe = structuredClone(candidate.proposedBinding);})}>{recipeMetadata && <><RecipeParameterInspector recipeId={direction.recipe.recipeId} parameters={direction.recipe.parameters as Record<string, string | number | boolean>} controls={recipeMetadata.parameterControls} onChange={(name, value) => updateV2Direction((target) => {(target.recipe.parameters as Record<string, unknown>)[name] = value;})}/><RecipePhaseTimeline phases={recipeMetadata.phases} overrides={direction.recipe.phaseOverrides} onChange={(overrides) => updateV2Direction((target) => {target.recipe.phaseOverrides = overrides;})}/></>}</RecipeCandidateGallery></section>}
    </div>
    <aside className="review-inspector">
      <section><h3>内容与证据</h3><p>{beat.purpose}</p><strong>{beat.message}</strong>{beat.sourceClaimIds.map((claimId) => {const claim = claimById.get(claimId); return <details key={claimId}><summary>{claimId}</summary><p>{claim?.statement}</p><small>{claim?.sourceLocator}</small></details>;})}{beat.assetRequest && onRegenerateImages && <><button className="secondary-button" disabled={Boolean(imageRegenerationDisabledReason)} onClick={() => onRegenerateImages([beat.id])}><ImageIcon size={14}/>重新生成本段图片</button>{imageRegenerationDisabledReason && <p className="inline-error">{imageRegenerationDisabledReason}</p>}</>}</section>
      <section><h3>旁白与字幕</h3>{beat.narrationCues.map((cue) => <div className="inspector-cue" key={cue.id}><span>{cue.spokenText}</span><small>{cue.captionText}</small></div>)}</section>
      {activeRecipeError && <section><p className="inline-error">{activeRecipeError}</p></section>}
      <section><h3>导演与衔接</h3><p>{isV1Direction(direction) ? direction.visualMetaphor : direction.recipe.recipeId}</p><small>承接：{direction.continuityIn.fromBeatId ?? '片头'} → {beat.id} · {isV1Direction(direction) ? direction.continuityIn.type : direction.continuityIn.recipeId}</small><small>转出：{beat.id} → {direction.continuityOut.toBeatId ?? '片尾'} · {isV1Direction(direction) ? direction.continuityOut.type : direction.continuityOut.recipeId}</small>{isV1Direction(direction) ? direction.motionCues.map((cue, cueIndex) => <label className="motion-control" key={cue.id}>{cue.action} · {cue.targetAnchor}<input aria-label={`${beat.id} 第 ${cueIndex + 1} 个动作强度`} type="range" min="0" max="1" step="0.05" value={cue.intensity} onChange={(event) => updateIntensity(cue.id, Number(event.target.value))}/><output>{cue.intensity.toFixed(2)}</output></label>) : <small>配方参数将在候选检查器中调整。</small>}</section>
      {issues.length > 0 && <section><h3>质量警告</h3>{issues.map((issue) => <p className={`quality-issue ${issue.severity}`} key={`${issue.code}-${issue.message}`}>{issue.message}</p>)}</section>}
      <section><h3>人工评分</h3><div className="review-scores">{scoreLabels.map(([key, label]) => <label key={key}>{label}<select value={beatScores[key]} onChange={(event) => {const nextScores = {...beatScores, [key]: Number(event.target.value)}; setScores((current) => ({...current, [beat.id]: nextScores})); onReviewBeat(beat.id, review[beat.id] ?? 'pending', nextScores);}}>{[1,2,3,4,5].map((value) => <option key={value} value={value}>{value}</option>)}</select></label>)}</div><button className={review[beat.id] === 'passed' ? 'secondary-button review-passed' : 'secondary-button'} onClick={() => onReviewBeat(beat.id, review[beat.id] === 'passed' ? 'pending' : 'passed', beatScores)}><Check size={14}/>{review[beat.id] === 'passed' ? '撤销通过' : '本片段通过'}</button></section>
      {draftDiff && <section className="review-diff"><h3>应用预估</h3><strong>{draftDiff.changeKind === 'content' ? '内容变化，需要重新批准' : '纯导演变化，可复用素材'}</strong><span>TTS {draftDiff.ttsRegenerationCount} · 图片 {draftDiff.imageRegenerationCount}</span><small>{draftDiff.invalidatedStages.join(' / ')}</small></section>}
      <div className="review-actions"><button className="secondary-button" aria-label="保存审片草稿" onClick={() => onSaveDraft?.(draft)}><Save size={14}/>保存草稿</button><button className="secondary-button" onClick={() => onValidateDraft?.(draft)}><SlidersHorizontal size={14}/>校验与预估</button><button className="primary-button" aria-label="应用到新修订" onClick={() => onApplyDraft?.()} disabled={!onApplyDraft}>应用到新修订</button></div>
    </aside>
  </div>;
};

export const QualityWorkspace = (props: QualityWorkspaceProps) => {
  const [view, setView] = useState<'overview' | 'review'>(() => props.status === 'awaiting_preview_approval' && props.workspace ? 'review' : 'overview');
  if (!isBeatSource(props.source) || !props.source.beats?.length) return <Overview {...props}/>;
  return <div className="quality-workspace">
    <div className="quality-view-tabs" role="tablist" aria-label="质量视角"><button role="tab" aria-selected={view === 'overview'} onClick={() => setView('overview')}>总览</button><button role="tab" aria-selected={view === 'review'} disabled={!props.workspace} onClick={() => setView('review')}>审片台</button></div>
    {view === 'review' && props.workspace ? <ReviewDesk {...props} workspace={props.workspace}/> : <Overview {...props}/>} 
  </div>;
};
