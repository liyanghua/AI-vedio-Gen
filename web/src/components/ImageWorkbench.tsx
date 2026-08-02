import {CircleAlert, Image as ImageIcon, RefreshCw, Upload} from "lucide-react";
import {useCallback, useEffect, useMemo, useRef, useState} from "react";
import type {ImageGenerationDraft, ImageGenerationResult, ImageModelCandidate, ReferenceAsset, RunRecord} from "../../../shared";
import {api, apiErrorText, type ImageGenerationInspection} from "../api";
import {imageModelDisplayName} from "../continuity-presentation";

const tabs = ["生成输入", "参考素材", "最终 Prompt", "候选对比", "历史运行"] as const;
type Tab = typeof tabs[number];

const fieldLabels: Array<[keyof ImageGenerationDraft["promptSections"], string]> = [
  ["subject", "主体"],
  ["action", "动作"],
  ["environment", "环境"],
  ["composition", "构图"],
  ["camera", "镜头"],
  ["lighting", "光线"],
  ["style", "风格"],
  ["textPolicy", "文字规则"],
];

const terminal = new Set(["completed", "failed", "aborted", "interrupted"]);

export const ImageWorkbench = ({
  projectId,
  beatId,
  planningHash,
  currentImageUrl,
  pollIntervalMs = 2_000,
  onApplied,
}: {
  projectId: string;
  beatId: string;
  planningHash: string;
  currentImageUrl?: string;
  pollIntervalMs?: number;
  onApplied?: (projectId: string) => void;
}) => {
  const [tab, setTab] = useState<Tab>("生成输入");
  const [inspection, setInspection] = useState<ImageGenerationInspection | null>(null);
  const [draft, setDraft] = useState<ImageGenerationDraft | null>(null);
  const [assets, setAssets] = useState<ReferenceAsset[]>([]);
  const [models, setModels] = useState<ImageModelCandidate[]>([]);
  const [selectedModelId, setSelectedModelId] = useState("");
  const [runs, setRuns] = useState<RunRecord[]>([]);
  const [result, setResult] = useState<ImageGenerationResult | null>(null);
  const [activeRunId, setActiveRunId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fallbackReason, setFallbackReason] = useState("");
  const refreshSequence = useRef(0);

  const refresh = useCallback(async () => {
    const sequence = ++refreshSequence.current;
    const [nextInspection, referenceLedger, runList, modelCatalog] = await Promise.all([
      api.imageGenerationDraft(projectId, beatId),
      api.referenceAssets(projectId),
      api.runs(projectId),
      api.imageModels(),
    ]);
    if (sequence !== refreshSequence.current) return;
    setInspection(nextInspection);
    setDraft(nextInspection.draft);
    setAssets(referenceLedger.assets);
    setModels(modelCatalog.models);
    setSelectedModelId((current) => {
      if (modelCatalog.models.some((model) => model.modelId === current)) return current;
      return modelCatalog.models.find((model) => model.availability === "available" && model.supportsTextInput && model.supportsImageOutput)?.modelId ?? modelCatalog.models[0]?.modelId ?? "";
    });
    const imageRuns = runList.runs.filter((run) => run.kind === "image-generation");
    setRuns(imageRuns);
    for (const run of imageRuns.filter((candidate) => terminal.has(candidate.status))) {
      const latestResult = await api.imageGenerationResult(projectId, run.runId).catch(() => null);
      if (sequence !== refreshSequence.current) return;
      if (latestResult?.beatId === beatId) {
        setResult(latestResult);
        break;
      }
    }
  }, [beatId, projectId]);

  useEffect(() => {
    let cancelled = false;
    setInspection(null);
    setDraft(null);
    setResult(null);
    setError(null);
    void refresh().catch((caught) => { if (!cancelled) setError(apiErrorText(caught)); });
    return () => { cancelled = true; };
  }, [refresh]);

  useEffect(() => {
    if (!activeRunId) return;
    let cancelled = false;
    const check = async () => {
      const run = await api.run(projectId, activeRunId);
      if (cancelled) return;
      setRuns((current) => [run, ...current.filter((item) => item.runId !== run.runId)]);
      if (!terminal.has(run.status)) return;
      const generated = await api.imageGenerationResult(projectId, activeRunId);
      if (cancelled) return;
      setResult(generated);
      setActiveRunId(null);
      setBusy(false);
      setTab("候选对比");
    };
    void check().catch((caught) => { if (!cancelled) { setError(apiErrorText(caught)); setBusy(false); setActiveRunId(null); } });
    const timer = setInterval(() => void check().catch(() => undefined), pollIntervalMs);
    return () => { cancelled = true; clearInterval(timer); };
  }, [activeRunId, pollIntervalMs, projectId]);

  useEffect(() => {
    if (!selectedModelId) return;
    let cancelled = false;
    void api.imageGenerationDraft(projectId, beatId, selectedModelId).then((nextInspection) => {
      if (!cancelled) setInspection(nextInspection);
    }).catch((caught) => {
      if (!cancelled) setError(apiErrorText(caught));
    });
    return () => { cancelled = true; };
  }, [beatId, projectId, selectedModelId]);

  const referenceHashes = useMemo(() => (inspection?.references ?? []).map((reference) => ({assetId: reference.assetId, sha256: reference.sha256})), [inspection]);
  const selectedModel = useMemo(() => models.find((model) => model.modelId === selectedModelId) ?? null, [models, selectedModelId]);
  const modelCanGenerate = Boolean(selectedModel?.availability === "available"
    && selectedModel.supportsTextInput
    && selectedModel.supportsImageOutput
    && (referenceHashes.length === 0 || selectedModel.supportsImageReferences));

  const save = async (nextDraft = draft) => {
    if (!nextDraft) throw new Error("图片生成草稿尚未加载。");
    const saved = await api.saveImageGenerationDraft(projectId, beatId, {...nextDraft, planningHash}, selectedModelId || undefined);
    setInspection(saved);
    setDraft(saved.draft);
    return saved;
  };

  const generate = async (mode: ImageGenerationDraft["mode"]) => {
    if (!draft || !selectedModel || !modelCanGenerate || busy) return;
    setBusy(true);
    setError(null);
    try {
      const saved = await save({
        ...draft,
        mode,
        ...(mode === "continuity" ? {neighborPolicy: "both" as const} : {}),
      });
      const hashes = saved.references.map((reference) => ({assetId: reference.assetId, sha256: reference.sha256}));
      const confirmation = await api.imageGenerationConfirmation(projectId, {
        action: "generate-image-candidates",
        modelId: selectedModel.modelId,
        beatId,
        planningHash,
        draftHash: saved.draftHash,
        referenceHashes: hashes,
      });
      const started = await api.startImageGeneration(projectId, {modelId: selectedModel.modelId, beatId, planningHash, draftHash: saved.draftHash, referenceHashes: hashes, confirmationToken: confirmation.token});
      setActiveRunId(started.runId);
    } catch (caught) {
      setBusy(false);
      setError(apiErrorText(caught));
    }
  };

  const apply = async (candidateId?: string) => {
    if (!result || !inspection || busy) return;
    setBusy(true);
    setError(null);
    try {
      const common = {runId: result.runId, planningHash, draftHash: result.draftHash};
      const choice = candidateId ? {candidateId} : {acceptFallback: true as const, fallbackReason};
      const confirmation = await api.imageGenerationConfirmation(projectId, {action: "apply-image-candidate", ...common, ...choice});
      const applied = await api.applyImageGeneration(projectId, result.runId, {...choice, planningHash, draftHash: result.draftHash, confirmationToken: confirmation.token});
      onApplied?.(applied.projectId);
    } catch (caught) {
      setError(apiErrorText(caught));
    } finally {
      setBusy(false);
    }
  };

  const updatePrompt = (field: keyof ImageGenerationDraft["promptSections"], value: string) => {
    if (!draft) return;
    setDraft({...draft, promptSections: {...draft.promptSections, [field]: value}});
  };

  if (!draft || !inspection) return <section className="image-workbench"><h2>图片工作台</h2><p>{error ?? "正在加载生成输入…"}</p></section>;

  return <section className="image-workbench" aria-label="图片工作台">
    <header className="image-workbench-head"><div><h2>图片工作台</h2><p>Beat <code>{beatId}</code> · 先生成候选，选择后才创建新修订。</p></div><div className="image-workbench-actions">
      <button className="secondary-button" disabled={busy || !modelCanGenerate} onClick={() => void generate("generate")}><ImageIcon size={14}/>生成新图</button>
      <button className="secondary-button" disabled={busy || !modelCanGenerate} onClick={() => void generate("variant")}><RefreshCw size={14}/>同提示词变体</button>
      <button className="secondary-button" disabled={busy || !modelCanGenerate || !currentImageUrl} onClick={() => void generate("refine")}>基于当前图精修</button>
      <button className="secondary-button" disabled={busy || !modelCanGenerate} onClick={() => void generate("continuity")}>保持相邻镜头连续性</button>
    </div></header>
    <div className="image-workbench-tabs" role="tablist" aria-label="图片工作台视角">{tabs.map((item) => <button key={item} role="tab" aria-selected={tab === item} onClick={() => setTab(item)}>{item}</button>)}</div>
    {error && <p className="inline-error"><CircleAlert size={14}/>{error}</p>}
    {busy && <p className="image-run-status">图片生成运行中：{activeRunId ?? "正在确认请求"}</p>}
    {tab === "生成输入" && <div className="image-prompt-grid"><div className="image-model-selection image-prompt-wide"><label>图片模型<select aria-label="图片模型" value={selectedModelId} onChange={(event) => setSelectedModelId(event.target.value)}>{models.map((model) => <option key={model.modelId} value={model.modelId} title={model.modelId} disabled={model.availability !== "available" || !model.supportsTextInput || !model.supportsImageOutput}>{imageModelDisplayName(model.modelId)}</option>)}</select></label>{selectedModel && <div className="image-model-details"><code>{selectedModel.modelId}</code><p>能力：文字输入 {selectedModel.supportsTextInput ? "支持" : "不支持"} · 参考图输入 {selectedModel.supportsImageReferences ? "支持" : "不支持"} · 图片输出 {selectedModel.supportsImageOutput ? "支持" : "不支持"}</p><small>目录检查：{new Date(selectedModel.catalogCheckedAt).toLocaleString("zh-CN")}</small>{selectedModel.unavailableReason && <p>{selectedModel.unavailableReason}</p>}{referenceHashes.length > 0 && !selectedModel.supportsImageReferences && <p>当前选择不支持参考图片输入。</p>}</div>}{models.filter((model) => model.modelId !== selectedModelId && model.unavailableReason).map((model) => <p key={model.modelId}>{imageModelDisplayName(model.modelId)}：<span>{model.unavailableReason}</span></p>)}</div>{fieldLabels.map(([field, label]) => <label key={field}>{label}<textarea aria-label={label} value={draft.promptSections[field]} onChange={(event) => updatePrompt(field, event.target.value)}/></label>)}<label className="image-prompt-wide">禁止项<textarea aria-label="禁止项" value={draft.negativePrompt ?? ""} onChange={(event) => setDraft({...draft, negativePrompt: event.target.value})}/></label><label>候选数<select value={draft.candidates} onChange={(event) => setDraft({...draft, candidates: Number(event.target.value) as 1 | 2 | 3})}><option value={1}>1</option><option value={2}>2</option><option value={3}>3</option></select></label><button className="secondary-button" onClick={() => void save().catch((caught) => setError(apiErrorText(caught)))}>保存生成草稿</button></div>}
    {tab === "参考素材" && <div className="reference-assets"><div className="reference-upload"><Upload size={18}/><p>每张最多 10MB，仅支持 PNG、JPEG、WebP。最多选择 4 张。</p><input aria-label="上传参考图片" type="file" accept="image/png,image/jpeg,image/webp" onChange={(event) => {const file = event.target.files?.[0]; if (!file) return; void api.uploadReferenceAsset(projectId, {label: file.name, kind: "style", provenance: "用户上传", file}).then(refresh).catch((caught) => setError(apiErrorText(caught)));}}/></div><div className="reference-grid">{assets.map((asset) => {const selected = draft.referenceAssetIds.includes(asset.assetId); return <label key={asset.assetId} className={selected ? "selected" : ""}><img src={api.mediaUrl(projectId, `public/${asset.file}`)} alt={asset.label}/><span><input type="checkbox" checked={selected} onChange={() => {const next = selected ? draft.referenceAssetIds.filter((id) => id !== asset.assetId) : [...draft.referenceAssetIds, asset.assetId].slice(0, 4); setDraft({...draft, referenceAssetIds: next});}}/>{asset.label}</span><small>{asset.kind} · {asset.sha256.slice(0, 12)}</small></label>;})}</div><p>本次确认绑定 {referenceHashes.length} 个参考素材 Hash。</p></div>}
    {tab === "最终 Prompt" && <div className="resolved-prompts">{inspection.model === selectedModelId ? <><p><strong>模型：</strong>{inspection.model}</p><p><strong>Draft Hash：</strong><code>{inspection.draftHash}</code></p>{inspection.resolvedRequests.map((request, index) => <article key={request.requestHash}><h3>候选请求 {index + 1}</h3><pre>{request.resolvedPrompt}</pre><small>Request Hash：{request.requestHash} · 参考图 {request.referenceAssets.length} 张</small></article>)}</> : <p>正在按所选模型编译请求…</p>}</div>}
    {tab === "候选对比" && <div className="candidate-review">{result?.fallbackRequired && <><div className="material-review-warning"><CircleAlert size={18}/><div><strong>需要素材审核</strong><p>{result.warnings.map((warning) => warning.message).join("；") || "没有生成可用图片候选。"}</p><p>可选择其他模型后重试；系统不会自动切换模型。</p></div></div><label>重试模型<select aria-label="图片模型" value={selectedModelId} onChange={(event) => setSelectedModelId(event.target.value)}>{models.map((model) => <option key={model.modelId} value={model.modelId} title={model.modelId} disabled={model.availability !== "available" || !model.supportsTextInput || !model.supportsImageOutput}>{imageModelDisplayName(model.modelId)}</option>)}</select></label></>}<div className="candidate-grid">{currentImageUrl && <figure><img src={currentImageUrl} alt="当前画面"/><figcaption>当前画面</figcaption></figure>}{result?.candidates.map((candidate, index) => <figure key={candidate.candidateId}><img src={api.runArtifactUrl(projectId, result.runId, `candidate-${index + 1}`)} alt={`图片候选 ${candidate.candidateId}`}/><figcaption><span>{candidate.candidateId}</span><button className="primary-button" disabled={busy} onClick={() => void apply(candidate.candidateId)}>应用候选</button></figcaption></figure>)}</div>{result?.fallbackRequired && <div className="fallback-accept"><label>回退原因<textarea value={fallbackReason} onChange={(event) => setFallbackReason(event.target.value)}/></label><button className="secondary-button" disabled={busy || fallbackReason.trim().length === 0} onClick={() => void apply()}>接受信息图回退</button></div>}{!result && <p>尚未生成候选。项目和预览在应用前保持不变。</p>}</div>}
    {tab === "历史运行" && <div className="image-run-history">{runs.length ? runs.map((run) => <article key={run.runId}><code>{run.runId}</code><strong>{run.status}</strong><span>{run.model ?? "未记录模型"}</span><small>{new Date(run.startedAt).toLocaleString()}</small></article>) : <p>暂无图片生成运行。</p>}</div>}
  </section>;
};
