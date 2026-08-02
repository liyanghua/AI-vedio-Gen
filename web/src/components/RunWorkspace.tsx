import {Check, CircleAlert, Clock3, LoaderCircle, Play, RotateCcw} from "lucide-react";
import type {RunRecord, WorkbenchAction} from "../../../shared";
import {api} from "../api";

const kindLabels: Record<RunRecord["kind"], string> = {
  "agent-planning": "策划生成", "agent-design-tuning": "设计调优", "image-generation": "图片候选生成", "plan-ready": "提交策划", approve: "批准策划", "approve-preview": "批准预览",
  "regenerate-images": "图片专项重生", assets: "素材生成", preview: "预览生成", final: "正式成片渲染",
};
const stageLabels: Record<string, string> = {
  preflight: "正式预检", bundling: "项目打包", rendering: "帧渲染", encoding: "编码/拼接",
  "media-probe": "媒体探测", "black-frames": "黑帧检查", "blank-frames": "空白帧检查",
  loudness: "响度检查", "contact-sheet": "联系表", ledger: "台账与 Hash", commit: "原子提交",
  inspect_source: "读取原文", validate_plan: "校验策划", save_planning_bundle: "保存策划",
};
const seconds = (milliseconds: number) => `${Math.max(0, Math.round(milliseconds / 1000))} 秒`;

export const RunWorkspace = ({projectId, runs, selectedRunId, onSelect, onRetry}: {
  projectId: string;
  runs: RunRecord[];
  selectedRunId: string | null;
  onSelect: (runId: string) => void;
  onRetry: (action: WorkbenchAction) => void;
}) => {
  const current = runs.find((run) => ["running", "stopping", "pending"].includes(run.status));
  const selected = runs.find((run) => run.runId === selectedRunId) ?? current ?? runs[0];
  if (!selected) return <div className="planning-empty"><Clock3 size={22}/><p>尚无运行记录。开始策划、生成素材或渲染后，过程会保存在这里。</p></div>;
  const active = ["running", "stopping", "pending"].includes(selected.status);
  return <div className="run-workspace">
    <section className={`run-current status-${selected.status}`}>
      <div className="run-current-head">
        <div>{active ? <LoaderCircle className="spin" size={18}/> : selected.status === "completed" ? <Check size={18}/> : <CircleAlert size={18}/>}<div><strong>{kindLabels[selected.kind]}{active ? "中" : selected.status === "completed" ? "完成" : selected.status === "failed" ? "失败" : "已中断"}</strong><span>{stageLabels[selected.currentStage ?? ""] ?? selected.currentStage ?? "准备中"}</span></div></div>
        <code>{selected.runId}</code>
      </div>
      {selected.progress && <><div className="run-progress-meta"><strong>{selected.progress.percent.toFixed(0)}%</strong><span>已用 {seconds(selected.progress.elapsedMs)}{selected.progress.estimatedRemainingMs === undefined ? " · ETA 计算中" : ` · 预计剩余 ${seconds(selected.progress.estimatedRemainingMs)}`}</span></div><progress max={100} value={selected.progress.percent}/></>}
      {selected.error && <div className="run-error"><CircleAlert size={15}/><span>{selected.error.message}</span></div>}
      {selected.recoveryAction && !active && selected.status !== "completed" && <button className="secondary-button" onClick={() => onRetry(selected.recoveryAction!)}><RotateCcw size={15}/>重试当前阶段</button>}
    </section>
    <section className="run-stage-list" aria-label="运行阶段">
      {selected.stages.map((stage) => <div key={stage.id} className={`stage-${stage.status}`}><span>{stage.status === "completed" ? <Check size={14}/> : stage.status === "running" ? <LoaderCircle className="spin" size={14}/> : <Clock3 size={14}/>}</span><strong>{stageLabels[stage.id] ?? stage.label}</strong><small>{stage.durationMs === undefined ? stage.message ?? "" : seconds(stage.durationMs)}</small></div>)}
    </section>
    {selected.artifacts.length > 0 && <section className="run-artifacts"><h3>本次产物</h3>{selected.artifacts.map((artifact) => artifact.available ? <a key={artifact.artifactId} href={api.runArtifactUrl(projectId, selected.runId, artifact.artifactId)} target="_blank" rel="noreferrer"><Play size={14}/>{artifact.label}</a> : <span key={artifact.artifactId}>{artifact.label} · 历史文件未保留</span>)}</section>}
    <section className="run-history"><h3>历史运行</h3>{runs.map((run) => <button className={run.runId === selected.runId ? "selected" : ""} key={run.runId} onClick={() => onSelect(run.runId)}><span><strong>{kindLabels[run.kind]}</strong><code>{run.runId}</code></span><em>{run.status}</em></button>)}</section>
  </div>;
};
