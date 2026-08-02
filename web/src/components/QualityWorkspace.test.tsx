// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import {cleanup, fireEvent, render, screen, waitFor} from '@testing-library/react';
import {afterEach, describe, expect, it, vi} from 'vitest';
import type {PlanningBundleV2, ReviewDraft} from '../../../shared';
import {createDirectorSpecV2} from '../../../src/ResearchVideo/director-v2';
import {createSequenceContinuityPlan} from '../../../src/ResearchVideo/continuity';
import {compileMotionProgramV2} from '../../../src/ResearchVideo/recipes/compiler';
import {getRecipeParameterControls, listRecipes} from '../../../src/ResearchVideo/recipes/registry';
import {recommendRecipes} from '../../../src/ResearchVideo/recipes/selection';
import {api} from '../api';
import {QualityWorkspace} from './QualityWorkspace';
import {hashPlanningBundle} from '../../../server/core';

describe('QualityWorkspace', () => {
  afterEach(cleanup);
  it('shows beat evidence, cue timing, image candidates and preview approval', () => {
    const onSelectCandidate = vi.fn();
    const onApprovePreview = vi.fn();
    render(<QualityWorkspace projectId="demo" status="awaiting_preview_approval" review={{"beat-1":"pending"}} source={{
      schemaVersion: 2,
      chapters: [{id: 'ch-1', title: '问题', purpose: '解释问题'}],
      beats: [{id: 'beat-1', chapterId: 'ch-1', purpose: '解释割裂', message: '生产链路需要连接', narrationCues: [{id: 'c1', spokenText: '业务规则和质量控制需要连接。', captionText: '连接业务规则与质量控制'}], sourceClaimIds: ['claim-1'], plannedDurationSeconds: 6, visualStrategy: 'generated-image', visualData: {kind: 'statement', body: '连接生产链路'}, assetRequest: {prompt: 'enterprise team', required: true, candidates: 2}}],
    }} quality={{status: 'warning', issues: [{severity: 'warning', code: 'CAPTION_TOO_LONG', beatId: 'beat-1', message: '字幕偏长'}], beats: [{id: 'beat-1', plannedSeconds: 6, finalSeconds: 6.5, captionSegments: []}]}} assets={{imageGeneration: {candidates: [
      {candidateId: 'beat-1-c1', beatId: 'beat-1', file: 'images/candidates/beat-1-c1.png', selected: true},
      {candidateId: 'beat-1-c2', beatId: 'beat-1', file: 'images/candidates/beat-1-c2.png', selected: false},
    ]}}} onSelectCandidate={onSelectCandidate} onReviewBeat={vi.fn()} onApprovePreview={onApprovePreview}/>);
    expect(screen.getByText('生产链路需要连接')).toBeInTheDocument();
    expect(screen.getByText('claim-1')).toBeInTheDocument();
    expect(screen.getByText(/6.50 秒/)).toBeInTheDocument();
    expect(screen.getAllByRole('img')).toHaveLength(2);
    fireEvent.click(screen.getByRole('button', {name: '选择候选 beat-1-c2'}));
    expect(onSelectCandidate).toHaveBeenCalledWith('beat-1-c2');
    expect(screen.getByRole('button', {name: '批准预览'})).toBeDisabled();
  });

  it('enables approval only after every beat is explicitly passed', () => {
    const onApprovePreview = vi.fn();
    const onReviewBeat = vi.fn();
    render(<QualityWorkspace projectId="demo" status="awaiting_preview_approval" source={{
      schemaVersion: 2,
      chapters: [{id:'ch-1',title:'章节',purpose:'审核'}],
      beats: [{id:'beat-1',chapterId:'ch-1',purpose:'目的',message:'结论',narrationCues:[{id:'cue-1',spokenText:'旁白',captionText:'字幕'}],sourceClaimIds:['claim-1'],plannedDurationSeconds:6,visualStrategy:'infographic'}],
    }} quality={{status:'passed',issues:[],beats:[]}} assets={null} review={{'beat-1':'passed'}} onSelectCandidate={vi.fn()} onReviewBeat={onReviewBeat} onApprovePreview={onApprovePreview}/>);
    expect(screen.getByText((_content, element) => element?.tagName === 'SPAN' && element.textContent?.includes('1 / 1 已通过') === true)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', {name: '标记 beat-1 待审核'}));
    expect(onReviewBeat).toHaveBeenCalledWith('beat-1', 'pending');
    fireEvent.click(screen.getByRole('button', {name: '批准预览'}));
    expect(onApprovePreview).toHaveBeenCalled();
  });

  it('disables image regeneration when the Workbench contract is incompatible', () => {
    render(<QualityWorkspace projectId="demo" status="awaiting_preview_approval" source={{
      schemaVersion: 2,
      chapters: [{id: 'ch-1', title: '章节', purpose: '审核'}],
      beats: [{id: 'beat-1', chapterId: 'ch-1', purpose: '目的', message: '结论', narrationCues: [{id: 'cue-1', spokenText: '旁白', captionText: '字幕'}], sourceClaimIds: ['claim-1'], plannedDurationSeconds: 6, visualStrategy: 'generated-image', assetRequest: {prompt: 'enterprise team', required: false, candidates: 2}}],
    }} quality={null} assets={null} review={{'beat-1': 'pending'}} onSelectCandidate={vi.fn()} onReviewBeat={vi.fn()} onApprovePreview={vi.fn()} onRegenerateImages={vi.fn()} imageRegenerationDisabledReason="前后端版本不一致，需要重启 Workbench 服务后重试。"/>);

    const button = screen.getByRole('button', {name: '重新生成本段图片'});
    expect(button).toBeDisabled();
    expect(screen.getByText(/需要重启 Workbench 服务/)).toBeInTheDocument();
  });

  it('derives a blocking warning when a stale report leaves a long silent tail', () => {
    render(<QualityWorkspace projectId="demo" status="awaiting_preview_approval" source={{
      schemaVersion: 2,
      chapters: [{id:'ch-1',title:'章节',purpose:'审核'}],
      beats: [{id:'beat-1',chapterId:'ch-1',purpose:'目的',message:'结论',narrationCues:[{id:'cue-1',spokenText:'旁白',captionText:'字幕'}],sourceClaimIds:['claim-1'],plannedDurationSeconds:6,visualStrategy:'infographic'}],
    }} quality={{status:'warning',issues:[],beats:[{id:'beat-1',plannedSeconds:6,finalSeconds:4,captionSegments:[]}]}} assets={null} review={{'beat-1':'passed'}} onSelectCandidate={vi.fn()} onReviewBeat={vi.fn()} onApprovePreview={vi.fn()}/>);
    expect(screen.getByText(/无声画面/)).toBeInTheDocument();
    expect(screen.getByRole('button', {name:'批准预览'})).toBeDisabled();
  });

  it('opens the unified review desk with adjacent context, four tracks, and draft controls', () => {
    const onSaveDraft = vi.fn();
    const onApplyDraft = vi.fn();
    const onSelectedBeatChange = vi.fn();
    const planning = {
      schemaVersion: 2 as const,
      brief: {schemaVersion: 1 as const, status: 'complete' as const, projectId: 'demo', title: 'Demo', audience: ['团队'], questions: ['问题'], coreMessage: '结论', terminology: [], cta: null},
      claims: [{id: 'claim-1', statement: '事实', sourceQuote: '引文', sourceLocator: 'page:1', claimType: 'fact' as const}],
      chapters: [{id: 'ch-1', title: '章节', purpose: '审核'}],
      beats: [
        {id:'beat-1',chapterId:'ch-1',purpose:'目的一',message:'结论一',narrationCues:[{id:'cue-1',spokenText:'第一段旁白',captionText:'第一段字幕'}],sourceClaimIds:['claim-1'],plannedDurationSeconds:6,visualStrategy:'infographic' as const,visualData:{kind:'statement' as const,body:'结论一'},assetRequest:null},
        {id:'beat-2',chapterId:'ch-1',purpose:'目的二',message:'结论二',narrationCues:[{id:'cue-2',spokenText:'第二段旁白',captionText:'第二段字幕'}],sourceClaimIds:['claim-1'],plannedDurationSeconds:6,visualStrategy:'infographic' as const,visualData:{kind:'statement' as const,body:'结论二'},assetRequest:null},
      ],
      imagePrompts: {schemaVersion: 1 as const, projectId: 'demo', prompts: []},
    };
    const transition = {fromBeatId:null,toBeatId:'beat-1',type:'cut' as const,durationSeconds:0};
    const motion = (beatId: string, index: number) => ({id:`${beatId}-m${index}`,atSeconds:index,durationSeconds:0.4,action:'reveal' as const,targetAnchor:'title',intensity:0.7});
    const director = {
      schemaVersion: 1 as const, projectId:'demo', planningHash:'a'.repeat(64),
      styleProfile:{name:'Editorial Systems' as const,density:'balanced' as const,motionCharacter:'precise' as const,defaultTransition:'match' as const},
      chapters:[{chapterId:'ch-1',intent:'审核',pacing:'progressive' as const}],
      beats:[
        {beatId:'beat-1',visualMetaphor:'editorial-system',motionCues:[motion('beat-1',0),motion('beat-1',1),motion('beat-1',2)],continuityIn:transition,continuityOut:{fromBeatId:'beat-1',toBeatId:'beat-2',type:'match' as const,durationSeconds:0.3},soundCues:[{id:'s1',atSeconds:1,kind:'tick' as const,gainDb:-20}],intentionalHolds:[]},
        {beatId:'beat-2',visualMetaphor:'editorial-system',motionCues:[motion('beat-2',0),motion('beat-2',1),motion('beat-2',2)],continuityIn:{fromBeatId:'beat-1',toBeatId:'beat-2',type:'match' as const,durationSeconds:0.3},continuityOut:{fromBeatId:'beat-2',toBeatId:null,type:'cut' as const,durationSeconds:0},soundCues:[{id:'s2',atSeconds:1,kind:'tick' as const,gainDb:-20}],intentionalHolds:[]},
      ],
    };
    render(<QualityWorkspace projectId="demo" status="awaiting_preview_approval" source={planning} quality={null} assets={null} review={{'beat-1':'pending','beat-2':'pending'}} onSelectCandidate={vi.fn()} onReviewBeat={vi.fn()} onApprovePreview={vi.fn()} onSelectedBeatChange={onSelectedBeatChange} workspace={{schemaVersion:1,projectId:'demo',planningHash:'a'.repeat(64),directorHash:'b'.repeat(64),planningBundle:planning,directorSpec:director,reviewDraft:null,qualityReport:{status:'warning',issues:[{severity:'warning',code:'OPTIONAL_IMAGE_FALLBACK',beatId:'beat-1',message:'可选图片未生成，已回退为信息图。'}],beats:[]},previewReview:null,compiledTimeline:{schemaVersion:1,fps:30,durationInFrames:360,entries:[{beatId:'beat-1',startFrame:0,endFrame:180,narration:[{id:'cue-1',startFrame:0,endFrame:180,text:'第一段旁白'}],subtitles:[{id:'cue-1',startFrame:0,endFrame:180,text:'第一段字幕'}],motion:[{id:'beat-1-m1',startFrame:0,endFrame:12,targetAnchor:'title',action:'reveal'}],sound:[{id:'s1',startFrame:30,endFrame:36,kind:'tick',gainDb:-20}],transitionIn:{startFrame:0,endFrame:0,type:'cut'},transitionOut:{startFrame:171,endFrame:180,type:'push'}},{beatId:'beat-2',startFrame:180,endFrame:360,narration:[],subtitles:[],motion:[],sound:[],transitionIn:{startFrame:180,endFrame:189,type:'push'},transitionOut:{startFrame:360,endFrame:360,type:'cut'}}]}}} onSaveDraft={onSaveDraft} onValidateDraft={vi.fn()} onApplyDraft={onApplyDraft}/>);
    expect(onSelectedBeatChange).toHaveBeenCalledWith('beat-1');
    expect(screen.getByRole('tab', {name:'审片台'})).toHaveAttribute('aria-selected','true');
    expect(screen.getByText('上一片段')).toBeInTheDocument();
    expect(screen.getByText('当前片段')).toBeInTheDocument();
    expect(screen.getByText('下一片段')).toBeInTheDocument();
    for (const lane of ['旁白 Cue','字幕 Cue','视觉 / Motion Cue','音乐 / 音效 Cue']) expect(screen.getByText(lane)).toBeInTheDocument();
    expect(screen.getAllByText('第一段旁白')).toHaveLength(2);
    expect(screen.getByText('可选图片未生成，已回退为信息图。')).toBeInTheDocument();
    expect(screen.queryByRole('heading', {name: '连续性地图'})).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('beat-1 第 1 个动作强度'), {target:{value:'0.9'}});
    fireEvent.click(screen.getByRole('button',{name:'保存审片草稿'}));
    expect(onSaveDraft).toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button',{name:'应用到新修订'}));
    expect(onApplyDraft).toHaveBeenCalled();
  });

  it('replaces a V2 recipe, edits bounded parameters and phases, and saves the complete draft', async () => {
    const planning: PlanningBundleV2 = {
      schemaVersion: 2,
      brief: {schemaVersion: 1, status: 'complete', projectId: 'agent-report-01-r9', title: 'Demo', audience: ['团队'], questions: ['问题'], coreMessage: '结论', terminology: [], cta: null},
      claims: [{id: 'claim-1', statement: '事实', sourceQuote: '引文', sourceLocator: 'page:1', claimType: 'fact'}],
      chapters: Array.from({length: 6}, (_, index) => ({id: `ch-${index + 1}`, title: `章节 ${index + 1}`, purpose: '解释机制'})),
      beats: Array.from({length: 12}, (_, index) => ({
        id: `beat-${index + 1}`,
        chapterId: `ch-${Math.floor(index / 2) + 1}`,
        purpose: '解释流程',
        message: `结论 ${index + 1}`,
        narrationCues: [{id: `cue-${index + 1}`, spokenText: '解释一个机制。', captionText: '解释机制'}],
        sourceClaimIds: ['claim-1'],
        plannedDurationSeconds: 6,
        visualStrategy: 'infographic',
        visualData: {kind: 'process', steps: [{title: '读取', description: '读取事实'}, {title: '生成', description: '生成结果'}]},
        assetRequest: null,
      })),
      imagePrompts: {schemaVersion: 1, projectId: 'agent-report-01-r9', prompts: []},
    };
    const planningHash = 'a'.repeat(64);
    const director = createDirectorSpecV2(planning, planningHash);
    const candidates = recommendRecipes({planning, beatIndex: 0, previousFamily: null, usage: {}, modelAvailable: false});
    vi.spyOn(api, 'shotRecipes').mockResolvedValue({
      schemaVersion: 1,
      projectId: 'agent-report-01-r9',
      beatId: 'beat-1',
      registryVersion: director.registryVersion,
      currentRecipeId: director.beats[0]!.recipe.recipeId,
      candidates,
      recipes: listRecipes().filter((recipe) => recipe.kind === 'beat').map((recipe) => ({
        id: recipe.id,
        displayName: recipe.displayName,
        version: recipe.version,
        family: recipe.family,
        purpose: recipe.purpose,
        compatibleSceneKinds: recipe.compatibleSceneKinds,
        durationRangeSeconds: recipe.durationRangeSeconds,
        energyRange: recipe.energyRange,
        anchorSlots: recipe.anchorSlots,
        defaultParameters: recipe.defaultParameters,
        fixtureId: recipe.fixtureId,
        qaFrameRatios: recipe.qaFrameRatios,
        phases: recipe.phases,
        parameterControls: getRecipeParameterControls(recipe.id),
      })),
    });
    vi.spyOn(api, 'previewBeat').mockResolvedValue({schemaVersion: 1, projectId: 'agent-report-01-r9', beatId: 'beat-1', status: 'ready', mediaPath: 'outputs/preview.mp4', fixtureId: 'fragmented-grid-build-v1', frameRange: {startFrame: 0, endFrame: 180, fps: 30}, cacheKey: 'c'.repeat(64)});
    const onSaveDraft = vi.fn<(draft: ReviewDraft) => void>();
    render(<QualityWorkspace projectId="agent-report-01-r9" status="awaiting_preview_approval" source={planning} quality={null} assets={null} review={Object.fromEntries(planning.beats.map((beat) => [beat.id, 'pending']))} onSelectCandidate={vi.fn()} onReviewBeat={vi.fn()} onApprovePreview={vi.fn()} workspace={{schemaVersion: 1, projectId: 'agent-report-01-r9', planningHash, directorHash: 'b'.repeat(64), planningBundle: planning, directorSpec: director, reviewDraft: null, qualityReport: null, previewReview: null, compiledTimeline: null, motionProgram: null, recipeRecommendations: null}} onSaveDraft={onSaveDraft} onValidateDraft={vi.fn()} onApplyDraft={vi.fn()}/>);

    await waitFor(() => expect(screen.getByText('3 个合法候选')).toBeInTheDocument());
    const reviewCenter = screen.getByTestId('review-center');
    const timeline = screen.getByLabelText('四轨时间线');
    const recipeWorkspace = screen.getByTestId('recipe-workspace');
    expect(reviewCenter).toContainElement(timeline);
    expect(reviewCenter).toContainElement(recipeWorkspace);
    expect(timeline.compareDocumentPosition(recipeWorkspace) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByRole('tab', {name: /编译管线/})).toBeInTheDocument();
    expect(screen.getAllByLabelText(/本地循环预览/)).toHaveLength(1);
    expect(screen.queryByRole('heading', {name: '连续性地图'})).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', {name: /编译管线/}));
    fireEvent.click(screen.getByRole('button', {name: '使用配方 compile-pipeline'}));
    fireEvent.change(await screen.findByLabelText('flowDirection'), {target: {value: 'top-to-bottom'}});
    fireEvent.change(screen.getByLabelText('动作阶段结束比例'), {target: {value: '0.62'}});
    fireEvent.change(screen.getByLabelText('片段显示标题'), {target: {value: '生产链路为何失效'}});
    fireEvent.click(screen.getByRole('button', {name: '保存审片草稿'}));

    const saved = onSaveDraft.mock.calls.at(-1)?.[0];
    expect(saved?.directorSpec.schemaVersion).toBe(2);
    if (saved?.directorSpec.schemaVersion !== 2) throw new Error('Expected V2 draft.');
    expect(saved.directorSpec.beats[0]?.recipe).toMatchObject({recipeId: 'compile-pipeline', parameters: {flowDirection: 'top-to-bottom'}, phaseOverrides: {action: {endRatio: 0.62}}});
    expect(saved.planningBundle.beats[0]?.displayTitle).toBe('生产链路为何失效');
    fireEvent.click(screen.getByRole('button', {name: 'A/B 对比'}));
    expect(screen.getByLabelText('r8 基线预览')).toHaveAttribute('src', '/api/projects/agent-report-01-r8/media/outputs%2Fpreview.mp4');
  });

  it('renders every continuity boundary and loops the selected overlap in r12 and r11 previews', async () => {
    const projectId = 'agent-report-01-r12';
    const planning: PlanningBundleV2 = {
      schemaVersion: 2,
      brief: {schemaVersion: 1, status: 'complete', projectId, title: 'Demo', audience: ['团队'], questions: ['问题'], coreMessage: '结论', terminology: [], cta: null},
      claims: [{id: 'claim-1', statement: '事实', sourceQuote: '引文', sourceLocator: 'page:1', claimType: 'fact'}],
      chapters: Array.from({length: 6}, (_, index) => ({id: `ch-${index + 1}`, title: `章节 ${index + 1}`, purpose: '解释机制'})),
      beats: Array.from({length: 14}, (_, index) => ({
        id: `beat-${index + 1}`,
        displayTitle: `业务标题 ${index + 1}`,
        chapterId: `ch-${index < 3 ? 1 : index < 6 ? 2 : index < 8 ? 3 : index < 10 ? 4 : index < 12 ? 5 : 6}`,
        purpose: '解释连续机制',
        message: `业务结论 ${index + 1}`,
        narrationCues: [{id: `cue-${index + 1}`, spokenText: '解释连续机制。', captionText: `连续字幕 ${index + 1}`}],
        sourceClaimIds: ['claim-1'],
        plannedDurationSeconds: 6,
        visualStrategy: 'infographic',
        visualData: index % 2 === 0
          ? {kind: 'cards' as const, cards: [{title: '输入', body: '事实'}, {title: '输出', body: '结论'}, {title: '复核', body: '质量'}]}
          : {kind: 'process' as const, steps: [{title: '输入', description: '读取'}, {title: '输出', description: '生成'}]},
        assetRequest: null,
      })),
      imagePrompts: {schemaVersion: 1, projectId, prompts: []},
    };
    const planningHash = 'a'.repeat(64);
    const directorHash = 'b'.repeat(64);
    const assetsHash = 'c'.repeat(64);
    const director = createDirectorSpecV2(planning, planningHash);
    const plan = createSequenceContinuityPlan(planning, director, {planningHash, directorHash, assetsHash});
    const continuityHash = hashPlanningBundle(plan);
    const motionProgram = compileMotionProgramV2({planning, director, planningHash, directorHash, assetsHash, measuredTimelineHash: 'e'.repeat(64), fps: 30, continuityPlan: plan, continuityHash});
    const selectedBoundary = plan.boundaries[2]!;
    const transitionTrack = motionProgram.beats[2]!.tracks.transition.find((track) => track.boundaryId === selectedBoundary.id)!;
    const onSelectedBeatChange = vi.fn();
    vi.spyOn(api, 'shotRecipes').mockRejectedValue(new Error('not needed'));
    vi.spyOn(api, 'previewBeat').mockRejectedValue(new Error('not needed'));

    render(<QualityWorkspace projectId={projectId} status="awaiting_preview_approval" source={planning} quality={null} assets={null} review={Object.fromEntries(planning.beats.map((beat) => [beat.id, 'pending']))} onSelectCandidate={vi.fn()} onReviewBeat={vi.fn()} onApprovePreview={vi.fn()} onSelectedBeatChange={onSelectedBeatChange} workspace={{schemaVersion: 1, projectId, planningHash, directorHash, planningBundle: planning, directorSpec: director, reviewDraft: null, qualityReport: null, previewReview: null, compiledTimeline: null, motionProgram, continuityPlan: plan, continuityHash, recipeRecommendations: null}}/>);

    const map = screen.getByRole('region', {name: '连续性地图'});
    expect(map).toBeInTheDocument();
    expect(screen.getAllByTestId('continuity-boundary')).toHaveLength(13);
    expect(screen.getByRole('button', {name: /业务标题 1 到 业务标题 2/})).toHaveTextContent('beat-1 → beat-2');
    expect(map).toHaveTextContent('语义 elaboration');
    expect(map).toHaveTextContent('锚点 title');
    expect(map).toHaveTextContent('镜头 left-to-right');
    expect(map).toHaveTextContent('颜色 signal');
    expect(map).toHaveTextContent('形状 frame');
    expect(map).toHaveTextContent('通道 color');
    expect(map).toHaveTextContent('声音 impact');
    expect(map).toHaveTextContent('跨幕边界');

    fireEvent.click(screen.getByRole('button', {name: 'A/B 对比'}));
    const baseline = screen.getByLabelText('r11 基线预览') as HTMLVideoElement;
    expect(baseline).toHaveAttribute('src', '/api/projects/agent-report-01-r11/media/outputs%2Fpreview.mp4');
    fireEvent.click(screen.getByRole('button', {name: /业务标题 3 到 业务标题 4/}));
    const main = screen.getByLabelText('当前修订预览') as HTMLVideoElement;
    await waitFor(() => {
      expect(onSelectedBeatChange).toHaveBeenLastCalledWith('beat-4');
      expect(main.currentTime).toBeCloseTo(transitionTrack.startFrame / 30);
      expect(baseline.currentTime).toBeCloseTo(transitionTrack.startFrame / 30);
    });
    expect(screen.getByRole('button', {name: '返回片段循环'})).toBeInTheDocument();
    main.currentTime = transitionTrack.endFrame / 30 + 0.2;
    fireEvent.timeUpdate(main);
    expect(main.currentTime).toBeCloseTo(transitionTrack.endFrame / 30 + 0.2);
    main.currentTime = transitionTrack.endFrame / 30 + 0.4;
    fireEvent.timeUpdate(main);
    expect(main.currentTime).toBeCloseTo(transitionTrack.startFrame / 30);
    baseline.currentTime = transitionTrack.endFrame / 30 + 0.4;
    fireEvent.timeUpdate(baseline);
    expect(baseline.currentTime).toBeCloseTo(transitionTrack.startFrame / 30);
    fireEvent.click(screen.getByRole('button', {name: '返回片段循环'}));
    expect(screen.queryByRole('button', {name: '返回片段循环'})).not.toBeInTheDocument();

    const hardCut = plan.boundaries[0]!;
    const cutFrame = motionProgram.beats[1]!.startFrame;
    fireEvent.click(screen.getByRole('button', {name: /业务标题 1 到 业务标题 2/}));
    await waitFor(() => expect(main.currentTime).toBeCloseTo(cutFrame / 30 - 0.4));
    main.currentTime = cutFrame / 30 + 0.2;
    fireEvent.timeUpdate(main);
    expect(main.currentTime).toBeCloseTo(cutFrame / 30 + 0.2);
    main.currentTime = cutFrame / 30 + 0.4;
    fireEvent.timeUpdate(main);
    expect(main.currentTime).toBeCloseTo(cutFrame / 30 - 0.4);
    expect(hardCut.transition.type).toBe('cut');
  });
});
