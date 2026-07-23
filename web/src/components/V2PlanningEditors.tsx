import type {PlanningBundleV2} from '../../../shared';
import {StructuredDataEditor} from './PlanningEditors';

type V2EditorProps = {
  bundle: PlanningBundleV2;
  disabled: boolean;
  onChange: (bundle: PlanningBundleV2) => void;
};

const lines = (value: string) => value.split(/\r?\n/u).map((item) => item.trim()).filter(Boolean);
const patchBundle = (bundle: PlanningBundleV2, change: (next: PlanningBundleV2) => void) => {
  const next = structuredClone(bundle);
  change(next);
  return next;
};

export const V2BriefEditor = ({bundle, disabled, onChange}: V2EditorProps) => {
  const update = <K extends keyof PlanningBundleV2['brief']>(key: K, value: PlanningBundleV2['brief'][K]) =>
    onChange(patchBundle(bundle, (next) => void (next.brief[key] = value)));
  return <div className="planning-form brief-editor">
    <label>标题<input disabled={disabled} value={bundle.brief.title} onChange={(event) => update('title', event.target.value)}/></label>
    <label>受众<textarea disabled={disabled} value={bundle.brief.audience.join('\n')} onChange={(event) => update('audience', lines(event.target.value))}/></label>
    <label>观众问题<textarea disabled={disabled} value={bundle.brief.questions.join('\n')} onChange={(event) => update('questions', lines(event.target.value))}/></label>
    <label>核心信息<textarea disabled={disabled} value={bundle.brief.coreMessage} onChange={(event) => update('coreMessage', event.target.value)}/></label>
    <label>术语<textarea disabled={disabled} value={bundle.brief.terminology.join('\n')} onChange={(event) => update('terminology', lines(event.target.value))}/></label>
    <label>行动指引<input disabled={disabled} value={bundle.brief.cta ?? ''} onChange={(event) => update('cta', event.target.value || null)}/></label>
  </div>;
};

export const V2ClaimsEditor = ({bundle, disabled, onChange}: V2EditorProps) => (
  <div className="planning-form collection-editor">
    {bundle.claims.map((claim, index) => <fieldset key={claim.id}>
      <legend>{claim.id}</legend>
      <div className="field-grid">
        <label>陈述<input disabled={disabled} value={claim.statement} onChange={(event) => onChange(patchBundle(bundle, (next) => {next.claims[index]!.statement = event.target.value;}))}/></label>
        <label>来源定位<input disabled={disabled} value={claim.sourceLocator} onChange={(event) => onChange(patchBundle(bundle, (next) => {next.claims[index]!.sourceLocator = event.target.value;}))}/></label>
        <label className="wide-field">来源原文<textarea disabled={disabled} value={claim.sourceQuote} onChange={(event) => onChange(patchBundle(bundle, (next) => {next.claims[index]!.sourceQuote = event.target.value;}))}/></label>
        {claim.claimType === 'number' ? <>
          <label>数值<input type="number" disabled={disabled} value={claim.normalizedValue} onChange={(event) => onChange(patchBundle(bundle, (next) => {const item = next.claims[index]; if (item?.claimType === 'number') item.normalizedValue = Number(event.target.value);}))}/></label>
          <label>单位<input disabled={disabled} value={claim.unit} onChange={(event) => onChange(patchBundle(bundle, (next) => {const item = next.claims[index]; if (item?.claimType === 'number') item.unit = event.target.value;}))}/></label>
        </> : null}
      </div>
    </fieldset>)}
  </div>
);

export const V2StoryboardEditor = ({bundle, disabled, onChange}: V2EditorProps) => (
  <div className="planning-form collection-editor storyboard-editor">
    {bundle.chapters.map((chapter, index) => <fieldset key={chapter.id}>
      <legend>{index + 1}. {chapter.id}</legend>
      <div className="field-grid">
        <label>章节标题<input disabled={disabled} value={chapter.title} onChange={(event) => onChange(patchBundle(bundle, (next) => {next.chapters[index]!.title = event.target.value;}))}/></label>
        <label className="wide-field">本章问题<textarea disabled={disabled} value={chapter.purpose} onChange={(event) => onChange(patchBundle(bundle, (next) => {next.chapters[index]!.purpose = event.target.value;}))}/></label>
      </div>
      {bundle.beats.map((beat, beatIndex) => beat.chapterId === chapter.id ? <fieldset className="structured-group" key={beat.id}>
        <legend>{beat.id}</legend>
        <div className="field-grid">
          <label>本段目的<input disabled={disabled} value={beat.purpose} onChange={(event) => onChange(patchBundle(bundle, (next) => {next.beats[beatIndex]!.purpose = event.target.value;}))}/></label>
          <label>主结论<input disabled={disabled} value={beat.message} onChange={(event) => onChange(patchBundle(bundle, (next) => {next.beats[beatIndex]!.message = event.target.value;}))}/></label>
          <label>时长（秒）<input type="number" min="4" max="8" step="0.1" disabled={disabled} value={beat.plannedDurationSeconds} onChange={(event) => onChange(patchBundle(bundle, (next) => {next.beats[beatIndex]!.plannedDurationSeconds = Number(event.target.value);}))}/></label>
          <label>Claim IDs<input disabled={disabled} value={beat.sourceClaimIds.join(', ')} onChange={(event) => onChange(patchBundle(bundle, (next) => {next.beats[beatIndex]!.sourceClaimIds = event.target.value.split(',').map((item) => item.trim()).filter(Boolean);}))}/></label>
          <label>视觉策略<select disabled={disabled} value={beat.visualStrategy} onChange={(event) => onChange(patchBundle(bundle, (next) => {
            const item = next.beats[beatIndex]!;
            item.visualStrategy = event.target.value as typeof item.visualStrategy;
            item.assetRequest = item.visualStrategy === 'infographic' ? null : item.assetRequest ?? {prompt: item.message, required: false, candidates: 2};
          }))}><option value="infographic">信息图</option><option value="generated-image">生成图片</option><option value="source-image">原文图片</option></select></label>
        </div>
        <StructuredDataEditor disabled={disabled} label="视觉数据" value={beat.visualData} onChange={(value) => onChange(patchBundle(bundle, (next) => {next.beats[beatIndex]!.visualData = value as typeof beat.visualData;}))}/>
        {beat.assetRequest ? <div className="field-grid">
          <label className="wide-field">图片提示词<textarea disabled={disabled} value={beat.assetRequest.prompt} onChange={(event) => onChange(patchBundle(bundle, (next) => {next.beats[beatIndex]!.assetRequest!.prompt = event.target.value;}))}/></label>
          <label>候选数量<input type="number" min="1" max="3" disabled={disabled} value={beat.assetRequest.candidates} onChange={(event) => onChange(patchBundle(bundle, (next) => {next.beats[beatIndex]!.assetRequest!.candidates = Number(event.target.value);}))}/></label>
          <label><span>关键图片</span><input type="checkbox" disabled={disabled} checked={beat.assetRequest.required} onChange={(event) => onChange(patchBundle(bundle, (next) => {next.beats[beatIndex]!.assetRequest!.required = event.target.checked;}))}/></label>
        </div> : null}
      </fieldset> : null)}
    </fieldset>)}
  </div>
);

export const V2NarrationEditor = ({bundle, disabled, onChange}: V2EditorProps) => (
  <div className="planning-form collection-editor narration-editor">
    {bundle.beats.map((beat, beatIndex) => <fieldset key={beat.id}><legend>{beat.id} · {beat.message}</legend>
      {beat.narrationCues.map((cue, cueIndex) => <div className="field-grid" key={cue.id}>
        <label className="wide-field">旁白<textarea disabled={disabled} value={cue.spokenText} onChange={(event) => onChange(patchBundle(bundle, (next) => {next.beats[beatIndex]!.narrationCues[cueIndex]!.spokenText = event.target.value;}))}/></label>
        <label className="wide-field">字幕<textarea disabled={disabled} value={cue.captionText} onChange={(event) => onChange(patchBundle(bundle, (next) => {next.beats[beatIndex]!.narrationCues[cueIndex]!.captionText = event.target.value;}))}/></label>
      </div>)}
    </fieldset>)}
  </div>
);

export const V2SubtitlesEditor = V2NarrationEditor;
