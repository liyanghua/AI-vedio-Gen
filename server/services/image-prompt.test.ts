import {describe, expect, it} from "vitest";
import {compileImageRequests, createLegacyImageDraft} from "./image-prompt";

const planningHash = "a".repeat(64);

describe("image prompt compilation", () => {
  it("maps a legacy Beat image request into an editable structured draft", () => {
    const draft = createLegacyImageDraft({
      projectId: "demo-project",
      planningHash,
      beat: {
        id: "beat-1",
        purpose: "解释生产割裂",
        message: "工具、规则和流程没有连成系统",
        narrationCues: [{spokenText: "企业视频并不缺工具。", captionText: "不缺工具"}],
        assetRequest: {
          prompt: "真实企业视频制作现场，中央留白",
          negativePrompt: "水印，文字",
          candidates: 2,
        },
      },
      now: "2026-07-23T00:00:00.000Z",
    });

    expect(draft).toMatchObject({
      mode: "generate",
      beatId: "beat-1",
      promptSections: {subject: "真实企业视频制作现场，中央留白"},
      negativePrompt: "水印，文字",
      candidates: 2,
      referenceAssetIds: [],
    });
  });

  it("includes references and negative instructions while varying every candidate request", () => {
    const draft = createLegacyImageDraft({
      projectId: "demo-project",
      planningHash,
      beat: {
        id: "beat-1",
        purpose: "解释生产割裂",
        message: "工具、规则和流程没有连成系统",
        narrationCues: [{spokenText: "企业视频并不缺工具。", captionText: "不缺工具"}],
        assetRequest: {prompt: "企业团队协作", negativePrompt: "水印", candidates: 2},
      },
      now: "2026-07-23T00:00:00.000Z",
    });
    draft.referenceAssetIds = ["style-main"];
    const references = [{
      assetId: "style-main",
      label: "风格",
      kind: "style" as const,
      file: "images/references/style-main.png",
      mediaType: "image/png" as const,
      width: 1920,
      height: 1080,
      bytes: 10,
      sha256: "b".repeat(64),
      provenance: "用户上传",
      createdAt: "2026-07-23T00:00:00.000Z",
    }];

    const requests = compileImageRequests({draft, references, model: "image-model"});

    expect(requests).toHaveLength(2);
    expect(requests[0]!.resolvedPrompt).toContain("禁止项：水印");
    expect(requests[0]!.referenceAssets).toEqual([{assetId: "style-main", sha256: "b".repeat(64), mediaType: "image/png"}]);
    expect(requests[0]!.variationDirective).not.toBe(requests[1]!.variationDirective);
    expect(requests[0]!.requestHash).not.toBe(requests[1]!.requestHash);
  });

  it("adds audited neighboring images to continuity requests without changing the saved draft", () => {
    const draft = createLegacyImageDraft({
      projectId: "demo-project",
      planningHash,
      beat: {
        id: "beat-2",
        purpose: "承接上一镜头",
        message: "团队开始协作",
        narrationCues: [{spokenText: "流程开始连接。", captionText: "连接流程"}],
        assetRequest: {prompt: "企业团队协作", candidates: 1},
      },
      now: "2026-07-23T00:00:00.000Z",
    });
    draft.mode = "continuity";
    draft.neighborPolicy = "previous";
    const neighbor = {
      assetId: "neighbor-beat-1",
      label: "上一镜头",
      kind: "candidate" as const,
      file: "images/references/neighbor-beat-1.png",
      mediaType: "image/png" as const,
      width: 1920,
      height: 1080,
      bytes: 10,
      sha256: "c".repeat(64),
      provenance: "相邻 Beat 已选图片",
      createdAt: "2026-07-23T00:00:00.000Z",
    };

    const [request] = compileImageRequests({draft, references: [], implicitReferences: [neighbor], model: "image-model"});

    expect(request!.referenceAssets).toEqual([{assetId: "neighbor-beat-1", sha256: "c".repeat(64), mediaType: "image/png"}]);
    expect(draft.referenceAssetIds).toEqual([]);
  });

  it("binds the Beat purpose, message, and narration to the resolved prompt", () => {
    const draft = createLegacyImageDraft({
      projectId: "demo-project",
      planningHash,
      beat: {
        id: "beat-1",
        purpose: "解释企业生产链为何割裂",
        message: "工具存在但经验无法复用",
        narrationCues: [{spokenText: "问题不是工具不足，而是生产经验没有沉淀。", captionText: "经验没有沉淀"}],
        assetRequest: {prompt: "企业团队", candidates: 1},
      },
      now: "2026-07-23T00:00:00.000Z",
    });

    const [request] = compileImageRequests({
      draft,
      references: [],
      model: "image-model",
      beatContext: {
        purpose: "解释企业生产链为何割裂",
        message: "工具存在但经验无法复用",
        narration: "问题不是工具不足，而是生产经验没有沉淀。",
        visualStrategy: "generated-image",
      },
    });

    expect(request!.resolvedPrompt).toContain("叙事目的：解释企业生产链为何割裂");
    expect(request!.resolvedPrompt).toContain("画面主结论：工具存在但经验无法复用");
    expect(request!.resolvedPrompt).toContain("旁白语义：问题不是工具不足，而是生产经验没有沉淀。");
  });
});
