import {createHash} from "node:crypto";
import {
  imageGenerationDraftSchema,
  resolvedImageRequestSchema,
  type ImageGenerationDraft,
  type ReferenceAsset,
  type ResolvedImageRequest,
} from "../../shared";

type LegacyImageBeat = {
  id: string;
  purpose: string;
  message: string;
  narrationCues: Array<{spokenText: string; captionText: string}>;
  assetRequest: {prompt: string; negativePrompt?: string; candidates?: number};
};

const digest = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");

const candidateDirectives = {
  generate: ["主体位于画面左侧并保留右侧信息区", "主体位于画面右侧并保留左侧信息区", "使用对角线层次组织主体与环境"],
  variant: ["改变主体分布并保持叙事语义不变", "改变机位高度并保持人物与环境一致", "改变前中后景关系并保持整体风格一致"],
  refine: ["保持参考图主体身份与风格，改善构图和可读空间", "保持参考图主体身份，改善光线和空间层次", "保持参考图叙事内容，修复细节并提高真实感"],
  continuity: ["继承相邻镜头的主体、色调和空间方向", "继承相邻镜头的视觉风格并改变镜头景别", "保持连续性，同时为下一镜头预留视觉接力方向"],
} as const;

export const createLegacyImageDraft = ({
  projectId,
  planningHash,
  beat,
  now,
}: {
  projectId: string;
  planningHash: string;
  beat: LegacyImageBeat;
  now: string;
}): ImageGenerationDraft => imageGenerationDraftSchema.parse({
  schemaVersion: 1,
  projectId,
  planningHash,
  beatId: beat.id,
  mode: "generate",
  promptSections: {
    subject: beat.assetRequest.prompt,
    action: beat.purpose,
    environment: `围绕“${beat.message}”建立真实、可理解的业务环境`,
    composition: "16:9 横向构图，主要信息区保留足够留白",
    camera: "稳定的中景平视镜头",
    lighting: "清晰明亮，主体与背景层次分明",
    style: "可信的企业纪实视觉，不使用夸张科幻表现",
    textPolicy: "图片不得承载事实文字，不得出现可读文字、字幕、品牌标志或水印",
  },
  ...(beat.assetRequest.negativePrompt ? {negativePrompt: beat.assetRequest.negativePrompt} : {}),
  referenceAssetIds: [],
  neighborPolicy: "none",
  candidates: beat.assetRequest.candidates ?? 2,
  updatedAt: now,
});

export const hashImageGenerationDraft = (draft: ImageGenerationDraft): string =>
  digest(imageGenerationDraftSchema.parse(draft));

export const compileImageRequests = ({
  draft,
  references,
  implicitReferences = [],
  referencesArePreselected = false,
  beatContext,
  model,
}: {
  draft: ImageGenerationDraft;
  references: ReferenceAsset[];
  implicitReferences?: ReferenceAsset[];
  referencesArePreselected?: boolean;
  beatContext?: {purpose: string; message: string; narration: string; visualStrategy: string};
  model: string;
}): ResolvedImageRequest[] => {
  const parsed = imageGenerationDraftSchema.parse(draft);
  const byId = new Map(references.map((reference) => [reference.assetId, reference]));
  const explicit = parsed.referenceAssetIds.flatMap((assetId) => {
    const reference = byId.get(assetId);
    if (!reference) {
      if (referencesArePreselected) return [];
      throw Object.assign(new Error(`Unknown reference asset: ${assetId}.`), {code: "REFERENCE_ASSET_NOT_FOUND"});
    }
    return [reference];
  });
  const selected = referencesArePreselected
    ? [...implicitReferences, ...explicit]
    : [...explicit, ...implicitReferences];
  const deduplicated = selected
    .filter((reference, index, all) => all.findIndex((candidate) => candidate.assetId === reference.assetId) === index)
    .slice(0, 4);
  const draftHash = hashImageGenerationDraft(parsed);
  const sections = [
    ...(beatContext ? [
      `叙事目的：${beatContext.purpose}`,
      `画面主结论：${beatContext.message}`,
      `旁白语义：${beatContext.narration}`,
      `视觉策略：${beatContext.visualStrategy}`,
    ] : []),
    `主体：${parsed.promptSections.subject}`,
    `动作：${parsed.promptSections.action}`,
    `环境：${parsed.promptSections.environment}`,
    `构图：${parsed.promptSections.composition}`,
    `镜头：${parsed.promptSections.camera}`,
    `光线：${parsed.promptSections.lighting}`,
    `风格：${parsed.promptSections.style}`,
    `文字规则：${parsed.promptSections.textPolicy}`,
    ...(parsed.negativePrompt ? [`禁止项：${parsed.negativePrompt}`] : []),
    ...(deduplicated.length ? ["参考图片用于保持主体、风格或镜头连续性，不得复制其中的文字。"] : []),
  ];
  return Array.from({length: parsed.candidates}, (_, index) => {
    const variationDirective = candidateDirectives[parsed.mode][index]!;
    const resolvedPrompt = [...sections, `候选变化：${variationDirective}`].join("\n");
    const referenceAssets = deduplicated.map(({assetId, sha256, mediaType}) => ({assetId, sha256, mediaType}));
    return resolvedImageRequestSchema.parse({
      schemaVersion: 1,
      projectId: parsed.projectId,
      beatId: parsed.beatId,
      draftHash,
      model,
      resolvedPrompt,
      referenceAssets,
      variationDirective,
      requestHash: digest({model, resolvedPrompt, referenceAssets}),
    });
  });
};
