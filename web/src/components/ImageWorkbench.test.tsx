// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import {act, cleanup, render, screen, waitFor} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {afterEach, describe, expect, it, vi} from "vitest";
import {api} from "../api";
import {ImageWorkbench} from "./ImageWorkbench";

const draft = {
  schemaVersion: 1 as const,
  projectId: "demo-project",
  planningHash: "a".repeat(64),
  beatId: "beat-1",
  mode: "generate" as const,
  promptSections: {
    subject: "企业团队",
    action: "共同梳理流程",
    environment: "明亮会议室",
    composition: "16:9，右侧留白",
    camera: "中景平视",
    lighting: "自然柔光",
    style: "企业纪实",
    textPolicy: "不得出现文字",
  },
  negativePrompt: "水印",
  referenceAssetIds: ["style-main"],
  neighborPolicy: "none" as const,
  candidates: 2 as const,
  updatedAt: "2026-07-23T00:00:00.000Z",
};

const inspection = {
  draft,
  draftHash: "b".repeat(64),
  saved: true,
  model: "google/gemini-3.1-flash-lite-image",
  references: [{assetId: "style-main", label: "企业风格", kind: "style" as const, file: "images/references/style-main.png", mediaType: "image/png" as const, width: 1280, height: 720, bytes: 100, sha256: "c".repeat(64), provenance: "用户上传", createdAt: "2026-07-23T00:00:00.000Z"}],
  resolvedRequests: [{schemaVersion: 1 as const, projectId: "demo-project", beatId: "beat-1", draftHash: "b".repeat(64), model: "google/gemini-3.1-flash-lite-image", resolvedPrompt: "主体：企业团队\n禁止项：水印\n候选变化：左侧构图", referenceAssets: [{assetId: "style-main", sha256: "c".repeat(64), mediaType: "image/png" as const}], variationDirective: "左侧构图", requestHash: "d".repeat(64)}],
};

const imageModels = {
  models: [
    {
      modelId: "google/gemini-3.1-flash-lite-image",
      label: "Gemini 3.1 Flash Lite Image",
      availability: "available" as const,
      supportsTextInput: true,
      supportsImageReferences: true,
      supportsImageOutput: true,
      catalogCheckedAt: "2026-07-24T00:00:00.000Z",
    },
    {
      modelId: "openai/gpt-image-2",
      label: "GPT Image 2",
      availability: "unavailable" as const,
      supportsTextInput: false,
      supportsImageReferences: false,
      supportsImageOutput: false,
      unavailableReason: "OpenRouter 当前未提供",
      catalogCheckedAt: "2026-07-24T00:00:00.000Z",
    },
    {
      modelId: "bytedance-seed/seedream-4.5",
      label: "Seedream 4.5",
      availability: "available" as const,
      supportsTextInput: true,
      supportsImageReferences: true,
      supportsImageOutput: true,
      catalogCheckedAt: "2026-07-24T00:00:00.000Z",
    },
  ],
};

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe("ImageWorkbench", () => {
  it("shows structured inputs, reference assets, resolved prompts, candidates, and history in full-width tabs", async () => {
    vi.spyOn(api, "imageModels").mockResolvedValue(imageModels);
    vi.spyOn(api, "imageGenerationDraft").mockResolvedValue(inspection);
    vi.spyOn(api, "referenceAssets").mockResolvedValue({schemaVersion: 1, projectId: "demo-project", assets: inspection.references, updatedAt: "2026-07-23T00:00:00.000Z"});
    vi.spyOn(api, "runs").mockResolvedValue({runs: [{schemaVersion: 1, runId: "image-run-1", projectId: "demo-project", kind: "image-generation", status: "completed", startedAt: "2026-07-23T00:00:00.000Z", updatedAt: "2026-07-23T00:00:01.000Z", completedAt: "2026-07-23T00:00:01.000Z", inputHash: "b".repeat(64), stages: [], artifacts: [], retries: 0}], nextCursor: null});
    vi.spyOn(api, "imageGenerationResult").mockResolvedValue({schemaVersion: 1, projectId: "demo-project", runId: "image-run-1", beatId: "beat-1", draftHash: "b".repeat(64), status: "awaiting_review", candidates: [{candidateId: "beat-1-c1", beatId: "beat-1", file: "candidates/beat-1-c1.png", mediaType: "image/png", width: 1920, height: 1080, bytes: 100, sha256: "e".repeat(64), requestHash: "d".repeat(64)}], warnings: [], fallbackRequired: false, createdAt: "2026-07-23T00:00:01.000Z"});

    render(<ImageWorkbench projectId="demo-project" beatId="beat-1" planningHash={"a".repeat(64)}/>);

    expect(await screen.findByLabelText("主体")).toHaveValue("企业团队");
    expect(screen.getByRole("combobox", {name: "图片模型"})).toHaveValue("google/gemini-3.1-flash-lite-image");
    expect(screen.getByRole("option", {name: /GPT Image 2/u})).toBeDisabled();
    expect(screen.getByRole("option", {name: "Seedream 4.5"})).toBeEnabled();
    expect(screen.queryByRole("option", {name: /bytedance-seed\//u})).not.toBeInTheDocument();
    expect(screen.getByText("OpenRouter 当前未提供")).toBeInTheDocument();
    expect(screen.getByText(/文字输入.*参考图输入.*图片输出/u)).toBeInTheDocument();
    expect(screen.getByText(/2026\/7\/24/u)).toBeInTheDocument();
    expect(screen.getByRole("heading", {name: "图片工作台"})).toBeInTheDocument();
    await userEvent.click(screen.getByRole("tab", {name: "参考素材"}));
    expect(screen.getByText("企业风格")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("tab", {name: "最终 Prompt"}));
    expect(screen.getByText(/禁止项：水印/u)).toBeInTheDocument();
    expect(screen.getByText(/google\/gemini-3.1-flash-lite-image/u)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("tab", {name: "候选对比"}));
    expect(await screen.findByAltText("图片候选 beat-1-c1")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("tab", {name: "历史运行"}));
    expect(screen.getByText("image-run-1")).toBeInTheDocument();
  });

  it("shows a material-review warning instead of success when a confirmed run returns zero candidates", async () => {
    vi.spyOn(api, "imageModels").mockResolvedValue({models: [
      imageModels.models[0]!,
      {...imageModels.models[0]!, modelId: "test/alternate-image", label: "Alternate Image"},
      imageModels.models[1]!,
    ]});
    vi.spyOn(api, "imageGenerationDraft").mockResolvedValue({...inspection, references: [], draft: {...draft, referenceAssetIds: []}});
    vi.spyOn(api, "referenceAssets").mockResolvedValue({schemaVersion: 1, projectId: "demo-project", assets: [], updatedAt: "2026-07-23T00:00:00.000Z"});
    vi.spyOn(api, "runs").mockResolvedValue({runs: [], nextCursor: null});
    vi.spyOn(api, "saveImageGenerationDraft").mockResolvedValue({...inspection, references: [], draft: {...draft, referenceAssetIds: []}});
    vi.spyOn(api, "imageGenerationConfirmation").mockResolvedValue({token: "confirmation-token"});
    vi.spyOn(api, "startImageGeneration").mockResolvedValue({accepted: true, runId: "image-run-403"});
    vi.spyOn(api, "run").mockResolvedValue({schemaVersion: 1, runId: "image-run-403", projectId: "demo-project", kind: "image-generation", status: "failed", startedAt: "2026-07-23T00:00:00.000Z", updatedAt: "2026-07-23T00:00:01.000Z", completedAt: "2026-07-23T00:00:01.000Z", inputHash: "b".repeat(64), stages: [], artifacts: [], retries: 0, error: {code: "IMAGE_PROVIDER_UNAVAILABLE", message: "区域不可用", at: "2026-07-23T00:00:01.000Z"}});
    vi.spyOn(api, "imageGenerationResult").mockResolvedValue({schemaVersion: 1, projectId: "demo-project", runId: "image-run-403", beatId: "beat-1", draftHash: "b".repeat(64), status: "awaiting_review", candidates: [], warnings: [{code: "IMAGE_PROVIDER_UNAVAILABLE", message: "图片服务当前不可用"}], fallbackRequired: true, createdAt: "2026-07-23T00:00:01.000Z"});

    render(<ImageWorkbench projectId="demo-project" beatId="beat-1" planningHash={"a".repeat(64)} pollIntervalMs={1}/>);
    await screen.findByRole("heading", {name: "图片工作台"});
    await userEvent.click(screen.getByRole("button", {name: "生成新图"}));

    await waitFor(() => expect(screen.getByText("需要素材审核")).toBeInTheDocument());
    expect(screen.queryByText("图片生成完成")).not.toBeInTheDocument();
    expect(screen.getByRole("button", {name: "接受信息图回退"})).toBeInTheDocument();
    expect(screen.getByText("可选择其他模型后重试；系统不会自动切换模型。")).toBeInTheDocument();
    expect(api.imageGenerationConfirmation).toHaveBeenCalledWith("demo-project", expect.objectContaining({modelId: "google/gemini-3.1-flash-lite-image"}));
    expect(api.startImageGeneration).toHaveBeenCalledWith("demo-project", expect.objectContaining({modelId: "google/gemini-3.1-flash-lite-image"}));
    await userEvent.selectOptions(screen.getByRole("combobox", {name: "图片模型"}), "test/alternate-image");
    expect(api.startImageGeneration).toHaveBeenCalledTimes(1);
  });

  it("restores the newest terminal image result for the active Beat", async () => {
    vi.spyOn(api, "imageModels").mockResolvedValue(imageModels);
    vi.spyOn(api, "imageGenerationDraft").mockResolvedValue(inspection);
    vi.spyOn(api, "referenceAssets").mockResolvedValue({schemaVersion: 1, projectId: "demo-project", assets: inspection.references, updatedAt: "2026-07-23T00:00:00.000Z"});
    vi.spyOn(api, "runs").mockResolvedValue({runs: [
      {schemaVersion: 1, runId: "image-run-beat-2", projectId: "demo-project", kind: "image-generation", status: "completed", startedAt: "2026-07-23T00:00:02.000Z", updatedAt: "2026-07-23T00:00:03.000Z", completedAt: "2026-07-23T00:00:03.000Z", inputHash: "b".repeat(64), stages: [], artifacts: [], retries: 0},
      {schemaVersion: 1, runId: "image-run-beat-1", projectId: "demo-project", kind: "image-generation", status: "completed", startedAt: "2026-07-23T00:00:00.000Z", updatedAt: "2026-07-23T00:00:01.000Z", completedAt: "2026-07-23T00:00:01.000Z", inputHash: "b".repeat(64), stages: [], artifacts: [], retries: 0},
    ], nextCursor: null});
    const imageGenerationResult = vi.spyOn(api, "imageGenerationResult").mockImplementation(async (_projectId, runId) => ({
      schemaVersion: 1,
      projectId: "demo-project",
      runId,
      beatId: runId === "image-run-beat-2" ? "beat-2" : "beat-1",
      draftHash: "b".repeat(64),
      status: "awaiting_review",
      candidates: runId === "image-run-beat-1" ? [{candidateId: "beat-1-restored-c1", beatId: "beat-1", file: "candidates/beat-1-restored-c1.png", mediaType: "image/png", width: 1920, height: 1080, bytes: 100, sha256: "e".repeat(64), requestHash: "d".repeat(64)}] : [],
      warnings: [],
      fallbackRequired: false,
      createdAt: "2026-07-23T00:00:01.000Z",
    }));

    render(<ImageWorkbench projectId="demo-project" beatId="beat-1" planningHash={"a".repeat(64)}/>);
    await screen.findByLabelText("主体");
    await userEvent.click(screen.getByRole("tab", {name: "候选对比"}));

    expect(await screen.findByAltText("图片候选 beat-1-restored-c1")).toBeInTheDocument();
    expect(imageGenerationResult.mock.calls.map(([, runId]) => runId)).toEqual(["image-run-beat-2", "image-run-beat-1"]);
  });

  it("does not commit a stale refresh after the active Beat changes", async () => {
    let resolveBeatOne!: (value: typeof inspection) => void;
    const beatOneInspection = new Promise<typeof inspection>((resolve) => { resolveBeatOne = resolve; });
    const beatTwoInspection = {
      ...inspection,
      draft: {
        ...draft,
        beatId: "beat-2",
        promptSections: {...draft.promptSections, subject: "Beat 2 主体"},
      },
    };
    vi.spyOn(api, "imageModels").mockResolvedValue(imageModels);
    vi.spyOn(api, "imageGenerationDraft").mockImplementation(async (_projectId, requestedBeatId) => requestedBeatId === "beat-1" ? beatOneInspection : beatTwoInspection);
    vi.spyOn(api, "referenceAssets").mockResolvedValue({schemaVersion: 1, projectId: "demo-project", assets: inspection.references, updatedAt: "2026-07-23T00:00:00.000Z"});
    vi.spyOn(api, "runs").mockResolvedValue({runs: [], nextCursor: null});

    const view = render(<ImageWorkbench projectId="demo-project" beatId="beat-1" planningHash={"a".repeat(64)}/>);
    view.rerender(<ImageWorkbench projectId="demo-project" beatId="beat-2" planningHash={"a".repeat(64)}/>);
    expect(await screen.findByLabelText("主体")).toHaveValue("Beat 2 主体");

    await act(async () => { resolveBeatOne(inspection); await beatOneInspection; });

    expect(screen.getByLabelText("主体")).toHaveValue("Beat 2 主体");
  });

  it("recompiles and displays the final prompt for the manually selected model", async () => {
    const alternateModelId = "test/alternate-image";
    const alternateInspection = {
      ...inspection,
      model: alternateModelId,
      resolvedRequests: inspection.resolvedRequests.map((request) => ({
        ...request,
        model: alternateModelId,
        resolvedPrompt: "主体：企业团队\n模型约束：Alternate Image",
        requestHash: "f".repeat(64),
      })),
    };
    const imageGenerationDraft = vi.spyOn(api, "imageGenerationDraft").mockImplementation(async (_projectId, _beatId, selectedModelId) => selectedModelId === alternateModelId ? alternateInspection : inspection);
    vi.spyOn(api, "imageModels").mockResolvedValue({models: [imageModels.models[0]!, {...imageModels.models[0]!, modelId: alternateModelId, label: "Alternate Image"}, imageModels.models[1]!]});
    vi.spyOn(api, "referenceAssets").mockResolvedValue({schemaVersion: 1, projectId: "demo-project", assets: inspection.references, updatedAt: "2026-07-23T00:00:00.000Z"});
    vi.spyOn(api, "runs").mockResolvedValue({runs: [], nextCursor: null});

    render(<ImageWorkbench projectId="demo-project" beatId="beat-1" planningHash={"a".repeat(64)}/>);
    await screen.findByLabelText("主体");

    await userEvent.selectOptions(screen.getByRole("combobox", {name: "图片模型"}), alternateModelId);
    await waitFor(() => expect(imageGenerationDraft).toHaveBeenCalledWith("demo-project", "beat-1", alternateModelId));
    await userEvent.click(screen.getByRole("tab", {name: "最终 Prompt"}));

    expect(screen.getByText(/模型约束：Alternate Image/u)).toBeInTheDocument();
    expect(screen.getByText(new RegExp("f{64}", "u"))).toBeInTheDocument();
    expect(screen.getByText(alternateModelId)).toBeInTheDocument();
  });
});
