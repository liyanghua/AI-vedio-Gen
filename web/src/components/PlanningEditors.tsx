import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import type { PlanningBundle } from "../../../shared";

type Scene = PlanningBundle["storyboard"]["scenes"][number];
type Claim = PlanningBundle["claims"][number];
type SubtitleSegment = Scene["subtitleSegments"][number];

const lines = (value: string) =>
  value
    .split(/\r?\n/u)
    .map((item) => item.trim())
    .filter(Boolean);

const sceneKinds = [
  "hook",
  "statement",
  "comparison",
  "cards",
  "network",
  "chart",
  "process",
  "layers",
  "calculation",
  "roadmap",
  "conclusion",
] as const;

const defaultData: Record<
  (typeof sceneKinds)[number],
  Record<string, unknown>
> = {
  hook: { eyebrow: "核心问题", keyMessage: "待填写的核心问题" },
  statement: { body: "待填写的事实判断" },
  comparison: {
    left: { label: "之前", items: ["待填写"] },
    right: { label: "之后", items: ["待填写"] },
  },
  cards: { cards: [{ title: "卡片", body: "待填写" }] },
  network: {
    nodes: [
      { id: "node-a", label: "输入" },
      { id: "node-b", label: "输出" },
    ],
    edges: [{ from: "node-a", to: "node-b" }],
  },
  chart: {
    series: [
      {
        name: "指标",
        points: [
          { label: "起点", value: 0 },
          { label: "终点", value: 1 },
        ],
      },
    ],
  },
  process: { steps: [{ title: "步骤", description: "待填写" }] },
  layers: { layers: [{ label: "层级", detail: "待填写" }] },
  calculation: {
    inputs: [{ label: "输入", value: 0 }],
    formulaLabel: "待填写公式",
    result: { label: "结果", value: 0 },
  },
  roadmap: { milestones: [{ label: "阶段", description: "待填写" }] },
  conclusion: { summary: "待填写结论" },
};

interface EditorProps {
  bundle: PlanningBundle;
  disabled: boolean;
  onChange: (bundle: PlanningBundle) => void;
}

const patchBundle = (
  bundle: PlanningBundle,
  change: (next: PlanningBundle) => void,
): PlanningBundle => {
  const next = structuredClone(bundle);
  change(next);
  return next;
};

export const BriefEditor = ({ bundle, disabled, onChange }: EditorProps) => {
  const update = <K extends keyof PlanningBundle["brief"]>(
    key: K,
    value: PlanningBundle["brief"][K],
  ) => onChange(patchBundle(bundle, (next) => void (next.brief[key] = value)));
  return (
    <div className="planning-form brief-editor">
      <label>
        标题
        <input
          disabled={disabled}
          value={bundle.brief.title}
          onChange={(event) => update("title", event.target.value)}
        />
      </label>
      <label>
        受众
        <textarea
          disabled={disabled}
          value={bundle.brief.audience.join("\n")}
          onChange={(event) => update("audience", lines(event.target.value))}
        />
      </label>
      <label>
        观众问题
        <textarea
          disabled={disabled}
          value={bundle.brief.questions.join("\n")}
          onChange={(event) => update("questions", lines(event.target.value))}
        />
      </label>
      <label>
        核心信息
        <textarea
          disabled={disabled}
          value={bundle.brief.coreMessage}
          onChange={(event) => update("coreMessage", event.target.value)}
        />
      </label>
      <label>
        术语
        <textarea
          disabled={disabled}
          value={bundle.brief.terminology.join("\n")}
          onChange={(event) => update("terminology", lines(event.target.value))}
        />
      </label>
      <label>
        行动指引
        <input
          disabled={disabled}
          value={bundle.brief.cta ?? ""}
          onChange={(event) => update("cta", event.target.value || null)}
        />
      </label>
    </div>
  );
};

const claimForType = (claim: Claim, claimType: Claim["claimType"]): Claim => {
  const common = {
    id: claim.id,
    statement: claim.statement,
    sourceQuote: claim.sourceQuote,
    sourceLocator: claim.sourceLocator,
  };
  return claimType === "number"
    ? { ...common, claimType, normalizedValue: 0, unit: "单位" }
    : { ...common, claimType };
};

export const ClaimsEditor = ({ bundle, disabled, onChange }: EditorProps) => {
  const update = (index: number, claim: Claim) =>
    onChange(patchBundle(bundle, (next) => void (next.claims[index] = claim)));
  return (
    <div className="planning-form collection-editor">
      {bundle.claims.map((claim, index) => (
        <fieldset key={claim.id}>
          <legend>{claim.id}</legend>
          <div className="field-grid">
            <label>
              类型
              <select
                disabled={disabled}
                value={claim.claimType}
                onChange={(event) =>
                  update(
                    index,
                    claimForType(
                      claim,
                      event.target.value as Claim["claimType"],
                    ),
                  )
                }
              >
                <option value="fact">事实</option>
                <option value="opinion">观点</option>
                <option value="number">数字</option>
              </select>
            </label>
            <label>
              陈述
              <input
                disabled={disabled}
                value={claim.statement}
                onChange={(event) =>
                  update(index, { ...claim, statement: event.target.value })
                }
              />
            </label>
            <label>
              来源原文
              <textarea
                disabled={disabled}
                value={claim.sourceQuote}
                onChange={(event) =>
                  update(index, { ...claim, sourceQuote: event.target.value })
                }
              />
            </label>
            <label>
              来源定位
              <input
                disabled={disabled}
                value={claim.sourceLocator}
                onChange={(event) =>
                  update(index, { ...claim, sourceLocator: event.target.value })
                }
              />
            </label>
            {claim.claimType === "number" && (
              <>
                <label>
                  数值
                  <input
                    type="number"
                    disabled={disabled}
                    value={claim.normalizedValue}
                    onChange={(event) =>
                      update(index, {
                        ...claim,
                        normalizedValue: Number(event.target.value),
                      })
                    }
                  />
                </label>
                <label>
                  单位
                  <input
                    disabled={disabled}
                    value={claim.unit}
                    onChange={(event) =>
                      update(index, { ...claim, unit: event.target.value })
                    }
                  />
                </label>
              </>
            )}
          </div>
          <button
            type="button"
            className="icon-button danger-button"
            title="删除 claim"
            disabled={disabled || bundle.claims.length <= 1}
            onClick={() =>
              onChange(
                patchBundle(
                  bundle,
                  (next) => void next.claims.splice(index, 1),
                ),
              )
            }
          >
            <Trash2 size={15} />
          </button>
        </fieldset>
      ))}
      <button
        type="button"
        className="secondary-button"
        disabled={disabled}
        onClick={() =>
          onChange(
            patchBundle(
              bundle,
              (next) =>
                void next.claims.push({
                  id: `claim-${Date.now()}`,
                  claimType: "fact",
                  statement: "待填写",
                  sourceQuote: "待填写",
                  sourceLocator: "待填写",
                }),
            ),
          )
        }
      >
        <Plus size={15} />
        添加 Claim
      </button>
    </div>
  );
};

interface StructuredDataEditorProps {
  value: unknown;
  disabled: boolean;
  label?: string;
  onChange: (value: unknown) => void;
}

export const StructuredDataEditor = ({
  value,
  disabled,
  label = "场景数据",
  onChange,
}: StructuredDataEditorProps) => {
  if (typeof value === "string" || typeof value === "number") {
    return (
      <label>
        {label}
        <input
          disabled={disabled}
          type={typeof value === "number" ? "number" : "text"}
          value={value}
          onChange={(event) =>
            onChange(
              typeof value === "number"
                ? Number(event.target.value)
                : event.target.value,
            )
          }
        />
      </label>
    );
  }
  if (Array.isArray(value)) {
    return (
      <fieldset className="structured-group">
        <legend>{label}</legend>
        {value.map((item, index) => (
          <div className="array-row" key={index}>
            <StructuredDataEditor
              value={item}
              disabled={disabled}
              label={`${label} ${index + 1}`}
              onChange={(nextItem) =>
                onChange(
                  value.map((current, currentIndex) =>
                    currentIndex === index ? nextItem : current,
                  ),
                )
              }
            />
            <button
              type="button"
              title={`删除 ${label} ${index + 1}`}
              className="icon-button"
              disabled={disabled || value.length <= 1}
              onClick={() =>
                onChange(
                  value.filter((_, currentIndex) => currentIndex !== index),
                )
              }
            >
              <Trash2 size={14} />
            </button>
          </div>
        ))}
        <button
          type="button"
          className="secondary-button"
          disabled={disabled || value.length === 0}
          onClick={() => onChange([...value, structuredClone(value.at(-1))])}
        >
          <Plus size={14} />
          添加
        </button>
      </fieldset>
    );
  }
  if (value && typeof value === "object") {
    const entries = Object.entries(value);
    return (
      <fieldset className="structured-group">
        <legend>{label}</legend>
        {entries.map(([key, item]) => (
          <StructuredDataEditor
            key={key}
            value={item}
            disabled={disabled}
            label={key}
            onChange={(nextItem) => onChange({ ...value, [key]: nextItem })}
          />
        ))}
      </fieldset>
    );
  }
  return <p className="muted">{label} 暂无可编辑字段</p>;
};

export const StoryboardEditor = ({
  bundle,
  disabled,
  onChange,
}: EditorProps) => {
  const updateScene = (index: number, scene: Scene) =>
    onChange(
      patchBundle(
        bundle,
        (next) => void (next.storyboard.scenes[index] = scene),
      ),
    );
  const move = (index: number, target: number) => {
    if (!bundle.storyboard.scenes[target]) return;
    onChange(
      patchBundle(bundle, (next) => {
        const [scene] = next.storyboard.scenes.splice(index, 1);
        if (scene) next.storyboard.scenes.splice(target, 0, scene);
      }),
    );
  };
  return (
    <div className="planning-form collection-editor storyboard-editor">
      {bundle.storyboard.scenes.map((scene, index) => (
        <fieldset key={scene.id}>
          <legend>
            {index + 1}. {scene.id}
          </legend>
          <div className="scene-toolbar">
            <button
              type="button"
              className="icon-button"
              title="上移"
              disabled={disabled || index === 0}
              onClick={() => move(index, index - 1)}
            >
              <ArrowUp size={15} />
            </button>
            <button
              type="button"
              className="icon-button"
              title="下移"
              disabled={
                disabled || index === bundle.storyboard.scenes.length - 1
              }
              onClick={() => move(index, index + 1)}
            >
              <ArrowDown size={15} />
            </button>
            <button
              type="button"
              className="icon-button danger-button"
              title="删除场景"
              disabled={disabled || bundle.storyboard.scenes.length <= 6}
              onClick={() =>
                onChange(
                  patchBundle(
                    bundle,
                    (next) => void next.storyboard.scenes.splice(index, 1),
                  ),
                )
              }
            >
              <Trash2 size={15} />
            </button>
          </div>
          <div className="field-grid">
            <label>
              场景类型
              <select
                aria-label="场景类型"
                disabled={disabled}
                value={scene.kind}
                onChange={(event) =>
                  updateScene(index, {
                    ...scene,
                    kind: event.target.value,
                    data: structuredClone(
                      defaultData[
                        event.target.value as keyof typeof defaultData
                      ],
                    ),
                  } as unknown as Scene)
                }
              >
                {sceneKinds.map((kind) => (
                  <option value={kind} key={kind}>
                    {kind}
                  </option>
                ))}
              </select>
            </label>
            <label>
              标题
              <input
                disabled={disabled}
                value={scene.title}
                onChange={(event) =>
                  updateScene(index, { ...scene, title: event.target.value })
                }
              />
            </label>
            <label>
              时长（秒）
              <input
                type="number"
                min="0.1"
                step="0.1"
                disabled={disabled}
                value={scene.plannedDurationSeconds}
                onChange={(event) =>
                  updateScene(index, {
                    ...scene,
                    plannedDurationSeconds: Number(event.target.value),
                  })
                }
              />
            </label>
            <label>
              Claim IDs
              <input
                disabled={disabled}
                value={scene.sourceClaimIds.join(", ")}
                onChange={(event) =>
                  updateScene(index, {
                    ...scene,
                    sourceClaimIds: event.target.value
                      .split(",")
                      .map((item) => item.trim())
                      .filter(Boolean),
                  })
                }
              />
            </label>
            <label className="wide-field">
              旁白
              <textarea
                disabled={disabled}
                value={scene.narration}
                onChange={(event) =>
                  updateScene(index, {
                    ...scene,
                    narration: event.target.value,
                  })
                }
              />
            </label>
          </div>
          <StructuredDataEditor
            disabled={disabled}
            value={scene.data}
            onChange={(data) => updateScene(index, { ...scene, data } as Scene)}
          />
        </fieldset>
      ))}
      <button
        type="button"
        className="secondary-button"
        disabled={disabled || bundle.storyboard.scenes.length >= 14}
        onClick={() => {
          const index = bundle.storyboard.scenes.length + 1;
          const sourceClaimIds = bundle.claims[0] ? [bundle.claims[0].id] : [];
          const scene = {
            id: `scene-${Date.now()}`,
            kind: "statement",
            title: `Scene ${index}`,
            narration: "待填写旁白",
            subtitleSegments: [
              { text: "待填写字幕", startSeconds: 0, endSeconds: 1 },
            ],
            plannedDurationSeconds: 2,
            sourceClaimIds,
            data: structuredClone(defaultData.statement),
          } as Scene;
          onChange(
            patchBundle(
              bundle,
              (next) => void next.storyboard.scenes.push(scene),
            ),
          );
        }}
      >
        <Plus size={15} />
        添加场景
      </button>
    </div>
  );
};

export const NarrationEditor = ({
  bundle,
  disabled,
  onChange,
}: EditorProps) => (
  <div className="planning-form narration-editor">
    {bundle.storyboard.scenes.map((scene, index) => (
      <label key={scene.id}>
        {scene.id} · {scene.title}
        <textarea
          disabled={disabled}
          value={scene.narration}
          onChange={(event) =>
            onChange(
              patchBundle(bundle, (next) => {
                next.storyboard.scenes[index]!.narration = event.target.value;
                const narration = next.narration.scenes.find(
                  (item) => item.sceneId === scene.id,
                );
                if (narration) narration.text = event.target.value;
              }),
            )
          }
        />
      </label>
    ))}
  </div>
);

export const SubtitlesEditor = ({
  bundle,
  disabled,
  onChange,
}: EditorProps) => {
  const update = (sceneIndex: number, segments: SubtitleSegment[]) =>
    onChange(
      patchBundle(bundle, (next) => {
        const scene = next.storyboard.scenes[sceneIndex];
        if (!scene) return;
        scene.subtitleSegments = segments;
        const artifact = next.subtitles.scenes.find(
          (item) => item.sceneId === scene.id,
        );
        if (artifact) artifact.segments = structuredClone(segments);
      }),
    );
  return (
    <div className="planning-form collection-editor subtitles-editor">
      {bundle.storyboard.scenes.map((scene, sceneIndex) => (
        <fieldset key={scene.id}>
          <legend>
            {scene.id} · {scene.title}
          </legend>
          {scene.subtitleSegments.map((segment, segmentIndex) => (
            <div className="subtitle-row" key={segmentIndex}>
              <label>
                开始
                <input
                  type="number"
                  min="0"
                  step="0.1"
                  disabled={disabled}
                  value={segment.startSeconds}
                  onChange={(event) =>
                    update(
                      sceneIndex,
                      scene.subtitleSegments.map((item, index) =>
                        index === segmentIndex
                          ? {
                              ...item,
                              startSeconds: Number(event.target.value),
                            }
                          : item,
                      ),
                    )
                  }
                />
              </label>
              <label>
                结束
                <input
                  type="number"
                  min="0.1"
                  step="0.1"
                  disabled={disabled}
                  value={segment.endSeconds}
                  onChange={(event) =>
                    update(
                      sceneIndex,
                      scene.subtitleSegments.map((item, index) =>
                        index === segmentIndex
                          ? { ...item, endSeconds: Number(event.target.value) }
                          : item,
                      ),
                    )
                  }
                />
              </label>
              <label>
                字幕
                <input
                  disabled={disabled}
                  value={segment.text}
                  onChange={(event) =>
                    update(
                      sceneIndex,
                      scene.subtitleSegments.map((item, index) =>
                        index === segmentIndex
                          ? { ...item, text: event.target.value }
                          : item,
                      ),
                    )
                  }
                />
              </label>
              <button
                type="button"
                className="icon-button"
                title="删除字幕"
                disabled={disabled || scene.subtitleSegments.length <= 1}
                onClick={() =>
                  update(
                    sceneIndex,
                    scene.subtitleSegments.filter(
                      (_, index) => index !== segmentIndex,
                    ),
                  )
                }
              >
                <Trash2 size={14} />
              </button>
            </div>
          ))}
          <button
            type="button"
            className="secondary-button"
            disabled={disabled || scene.subtitleSegments.length >= 16}
            onClick={() => {
              const end = scene.subtitleSegments.at(-1)?.endSeconds ?? 0;
              update(sceneIndex, [
                ...scene.subtitleSegments,
                {
                  text: "新字幕",
                  startSeconds: end,
                  endSeconds: Math.min(scene.plannedDurationSeconds, end + 1),
                },
              ]);
            }}
          >
            <Plus size={14} />
            添加字幕
          </button>
        </fieldset>
      ))}
    </div>
  );
};
