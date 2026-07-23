import {Check, CircleAlert, Clock3, Headphones, LoaderCircle, Music2} from "lucide-react";
import type {AssetBuild} from "../../../shared";

const stages = [["preflight", "预检"], ["narration", "配音"], ["normalization", "标准化"], ["timeline", "时间线"], ["images", "图片"], ["music", "音乐"], ["ledger", "台账"], ["commit", "提交"]] as const;
const stageIndex = (stage: AssetBuild["stage"]) => stages.findIndex(([id]) => id === stage);

export const AssetProgress = ({build, projectId, counts}: {
  build: AssetBuild | null;
  projectId: string;
  counts: {questions: number; claims: number; scenes: number; narration: number; subtitles: number};
}) => {
  const current = build ? stageIndex(build.stage) : -1;
  return <div className="asset-workspace">
    <section className="asset-inputs">
      {[["Brief", `${counts.questions} 个问题`], ["Claims", `${counts.claims} 条证据`], ["分镜", `${counts.scenes} 个场景`], ["旁白", `${counts.narration} 段`], ["字幕", `${counts.subtitles} 组`]].map(([label, value]) =>
        <div key={label}><span>{label}</span><strong>{value}</strong></div>)}
    </section>
    <ol className="asset-stage-track" aria-label="素材生成阶段">
      {stages.map(([id, label], index) => {
        const complete = build?.status === "completed" || index < current;
        const active = index === current && build?.status !== "completed";
        return <li className={complete ? "complete" : active ? "active" : "pending"} key={id}>
          {complete ? <Check size={15}/> : active ? <LoaderCircle className="spin" size={15}/> : <Clock3 size={15}/>}<span>{label}</span>
        </li>;
      })}
    </ol>
    {!build ? <div className="planning-empty"><Headphones size={22}/><p>批准策划并开始生成素材后，这里会显示逐场景过程。</p></div> : <>
      <div className={`asset-summary status-${build.status}`}>
        <div><strong>{build.status === "completed" ? "素材生成完成" : build.status === "failed" ? "素材生成失败" : "素材生成中"}</strong><span>{build.model} · {build.voice}</span></div>
        <span>{build.scenes.filter((scene) => scene.status === "completed").length} / {build.scenes.length}</span>
      </div>
      {build.error && <div className="asset-error"><CircleAlert size={16}/>{build.error}</div>}
      <div className="asset-scenes">
        {build.scenes.map((scene) => <article key={scene.sceneId}>
          <div className="asset-scene-head"><div><span>{scene.sceneId} · {scene.index + 1}/{scene.total}</span><strong>{scene.title}</strong></div><span className={`asset-state state-${scene.status}`}>{scene.status === "completed" ? "完成" : scene.status === "running" ? "处理中" : scene.status === "failed" ? "失败" : "等待"}</span></div>
          <dl>
            <div><dt>证据</dt><dd>{scene.sourceClaimIds.join(", ") || "观点场景"}</dd></div>
            <div><dt>旁白</dt><dd>{scene.narrationChars} 字</dd></div>
            <div><dt>字幕</dt><dd>{scene.subtitleCount} 段</dd></div>
            <div><dt>时长</dt><dd>{scene.finalDurationSeconds ? `${scene.finalDurationSeconds.toFixed(2)} 秒` : "—"}</dd></div>
            <div><dt>速度</dt><dd>{scene.tempo ? `${scene.tempo}x` : "—"}</dd></div>
            <div><dt>时间线</dt><dd>{scene.timelineFrames ? `${scene.timelineFrames} 帧` : "—"}</dd></div>
          </dl>
          {scene.finalFile && scene.status === "completed" && <audio aria-label={`${scene.title} 最终配音`} controls preload="none" src={`/api/projects/${encodeURIComponent(projectId)}/media/${encodeURIComponent(`public/${scene.finalFile}`)}`}/>} 
        </article>)}
      </div>
      <section className="asset-ledger">
        <div><Music2 size={16}/><span>背景音乐</span><strong>{build.music ? `${build.music.durationSeconds.toFixed(1)} 秒` : "等待生成"}</strong></div>
        <div><CircleAlert size={16}/><span>图片回退</span><strong>{build.imageFallbacks.length}</strong></div>
      </section>
    </>}
  </div>;
};
