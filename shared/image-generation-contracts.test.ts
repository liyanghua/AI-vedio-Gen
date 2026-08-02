import {describe, expect, it} from "vitest";
import {
  imageGenerationStartRequestSchema,
  imageGenerationDraftSchema,
  imageModelCandidateSchema,
  imageGenerationResultSchema,
  referenceAssetSchema,
  resolvedImageRequestSchema,
} from "./image-generation-contracts";

const hash = "a".repeat(64);

describe("reference-driven image generation contracts", () => {
  it("describes catalog-checked image model capabilities", () => {
    const candidate = {
      modelId: "google/gemini-3.1-flash-lite-image",
      label: "Gemini 3.1 Flash Lite Image",
      availability: "available",
      supportsTextInput: true,
      supportsImageReferences: true,
      supportsImageOutput: true,
      catalogCheckedAt: "2026-07-24T00:00:00.000Z",
    } as const;

    expect(imageModelCandidateSchema.parse(candidate)).toEqual(candidate);
    expect(() => imageModelCandidateSchema.parse({...candidate, availability: "missing"})).toThrow();
  });

  it("keeps drafts model-neutral and requires a model for paid generation", () => {
    const start = {
      modelId: "google/gemini-3.1-flash-lite-image",
      beatId: "beat-1",
      planningHash: hash,
      draftHash: hash,
      referenceHashes: [],
      confirmationToken: "confirmed",
    };

    expect(imageGenerationStartRequestSchema.parse(start)).toEqual(start);
    expect(() => imageGenerationStartRequestSchema.parse({...start, modelId: undefined})).toThrow();
  });

  it("accepts audited local references and rejects URLs or traversal", () => {
    const reference = {
      assetId: "style-main",
      label: "企业纪实风格",
      kind: "style",
      file: "images/references/style-main.png",
      mediaType: "image/png",
      width: 1920,
      height: 1080,
      bytes: 1024,
      sha256: hash,
      provenance: "用户上传",
      createdAt: "2026-07-23T00:00:00.000Z",
    };
    expect(referenceAssetSchema.parse(reference)).toEqual(reference);
    expect(() => referenceAssetSchema.parse({...reference, file: "https://example.com/a.png"})).toThrow();
    expect(() => referenceAssetSchema.parse({...reference, file: "images/references/../../a.png"})).toThrow();
  });

  it("limits a generation draft to four stable reference IDs", () => {
    const draft = {
      schemaVersion: 1,
      projectId: "demo-project",
      planningHash: hash,
      beatId: "beat-1",
      mode: "continuity",
      promptSections: {
        subject: "企业视频团队",
        action: "分别操作不同工具",
        environment: "现代办公室",
        composition: "横向宽画幅，中央留白",
        camera: "中景平视",
        lighting: "自然明亮",
        style: "纪实摄影",
        textPolicy: "画面中不得出现可读文字",
      },
      negativePrompt: "水印，畸形手指",
      referenceAssetIds: ["style-main", "previous-beat"],
      neighborPolicy: "previous",
      candidates: 2,
      updatedAt: "2026-07-23T00:00:00.000Z",
    };
    expect(imageGenerationDraftSchema.parse(draft)).toEqual(draft);
    expect(() => imageGenerationDraftSchema.parse({...draft, modelId: "google/gemini-3.1-flash-lite-image"})).toThrow();
    expect(() => imageGenerationDraftSchema.parse({...draft, referenceAssetIds: ["a", "b", "c", "d", "e"]})).toThrow();
    expect(() => imageGenerationDraftSchema.parse({...draft, referenceAssetIds: ["style-main", "style-main"]})).toThrow();
  });

  it("binds resolved requests and review outcomes to immutable hashes", () => {
    expect(resolvedImageRequestSchema.parse({
      schemaVersion: 1,
      projectId: "demo-project",
      beatId: "beat-1",
      draftHash: hash,
      model: "google/gemini-3.1-flash-lite-image",
      resolvedPrompt: "主体：企业团队。禁止项：水印。候选变化：采用左侧主体构图。",
      referenceAssets: [{assetId: "style-main", sha256: hash, mediaType: "image/png"}],
      variationDirective: "采用左侧主体构图",
      requestHash: "b".repeat(64),
    })).toMatchObject({beatId: "beat-1", referenceAssets: [{assetId: "style-main"}]});

    expect(imageGenerationResultSchema.parse({
      schemaVersion: 1,
      projectId: "demo-project",
      runId: "run-1",
      beatId: "beat-1",
      draftHash: hash,
      status: "awaiting_review",
      candidates: [],
      warnings: [{code: "IMAGE_PROVIDER_UNAVAILABLE", message: "图片服务在当前区域不可用。"}],
      fallbackRequired: true,
      createdAt: "2026-07-23T00:00:00.000Z",
    })).toMatchObject({status: "awaiting_review", fallbackRequired: true});
  });
});
