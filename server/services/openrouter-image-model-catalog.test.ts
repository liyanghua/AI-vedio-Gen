import {describe, expect, it, vi} from "vitest";
import {
  OpenRouterImageModelCatalog,
  parseConfiguredImageModelIds,
} from "./openrouter-image-model-catalog";

const checkedAt = "2026-07-24T00:00:00.000Z";
const configured = [
  "google/gemini-3.1-flash-lite-image",
  "bytedance-seed/seedream-4.5",
  "openai/gpt-image-2",
];

describe("OpenRouterImageModelCatalog", () => {
  it("uses the plural env list, supports the legacy single-model env, and defaults to the manual candidates", () => {
    expect(parseConfiguredImageModelIds({
      OPENROUTER_IMAGE_MODELS: " google/gemini-3.1-flash-lite-image,bytedance-seed/seedream-4.5,openai/gpt-image-2,google/gemini-3.1-flash-lite-image ",
      OPENROUTER_IMAGE_MODEL: "legacy/ignored",
    })).toEqual(configured);
    expect(parseConfiguredImageModelIds({OPENROUTER_IMAGE_MODEL: "legacy/image-model"})).toEqual(["legacy/image-model"]);
    expect(parseConfiguredImageModelIds({})).toEqual(configured);
  });

  it("maps only configured models, enables multimodal Gemini, and keeps absent GPT Image 2 disabled", async () => {
    const fetchCatalog = vi.fn(async () => ({data: [
      {
        id: "google/gemini-3.1-flash-lite-image",
        name: "Gemini 3.1 Flash Lite Image",
        architecture: {
          input_modalities: ["text", "image"],
          output_modalities: ["text", "image"],
        },
      },
      {
        id: "bytedance-seed/seedream-4.5",
        name: "Seedream 4.5",
        architecture: {
          input_modalities: ["text", "image"],
          output_modalities: ["image"],
        },
      },
      {
        id: "unconfigured/image-model",
        name: "Must not leak",
        architecture: {input_modalities: ["text"], output_modalities: ["image"]},
      },
    ]}));
    const catalog = new OpenRouterImageModelCatalog({
      configuredModelIds: configured,
      fetchCatalog,
      clock: () => new Date(checkedAt),
      cacheTtlMs: 60_000,
    });

    const [first, concurrent] = await Promise.all([catalog.list(), catalog.list()]);
    const second = await catalog.list();

    expect(first).toEqual([
      {
        modelId: configured[0],
        label: "Gemini 3.1 Flash Lite Image",
        availability: "available",
        supportsTextInput: true,
        supportsImageReferences: true,
        supportsImageOutput: true,
        catalogCheckedAt: checkedAt,
      },
      {
        modelId: configured[1],
        label: "Seedream 4.5",
        availability: "available",
        supportsTextInput: true,
        supportsImageReferences: true,
        supportsImageOutput: true,
        catalogCheckedAt: checkedAt,
      },
      {
        modelId: configured[2],
        label: "GPT Image 2",
        availability: "unavailable",
        supportsTextInput: false,
        supportsImageReferences: false,
        supportsImageOutput: false,
        unavailableReason: "OpenRouter 当前未提供",
        catalogCheckedAt: checkedAt,
      },
    ]);
    expect(second).toEqual(first);
    expect(concurrent).toEqual(first);
    expect(fetchCatalog).toHaveBeenCalledTimes(1);
    expect(first.some((model) => model.modelId === "unconfigured/image-model")).toBe(false);
  });

  it("returns unknown capabilities after catalog failure and never marks a model available", async () => {
    const catalog = new OpenRouterImageModelCatalog({
      configuredModelIds: configured,
      fetchCatalog: async () => { throw new Error("network unavailable"); },
      clock: () => new Date(checkedAt),
    });

    await expect(catalog.list()).resolves.toEqual(configured.map((modelId, index) => ({
      modelId,
      label: index === 0 ? "Gemini 3.1 Flash Lite Image" : index === 1 ? "Seedream 4.5" : "GPT Image 2",
      availability: "unknown",
      supportsTextInput: false,
      supportsImageReferences: false,
      supportsImageOutput: false,
      unavailableReason: "OpenRouter 模型目录暂时不可用",
      catalogCheckedAt: checkedAt,
    })));
  });

  it.each([{}, {data: null}])("treats malformed catalog payload %# as an unknown protocol failure", async (payload) => {
    const catalog = new OpenRouterImageModelCatalog({
      configuredModelIds: configured,
      fetchCatalog: async () => payload,
      clock: () => new Date(checkedAt),
    });

    const models = await catalog.list();

    expect(models.every((model) => model.availability === "unknown")).toBe(true);
    expect(models.every((model) => model.unavailableReason === "OpenRouter 模型目录暂时不可用")).toBe(true);
  });

  it("rejects unconfigured, unknown, incompatible, and reference-incapable selections", async () => {
    const catalog = new OpenRouterImageModelCatalog({
      configuredModelIds: configured,
      fetchCatalog: async () => ({data: [{
        id: configured[0],
        architecture: {input_modalities: ["text"], output_modalities: ["text"]},
      }]}),
      clock: () => new Date(checkedAt),
    });

    await expect(catalog.requireAvailable("unconfigured/image", {hasReferences: false})).rejects.toMatchObject({code: "IMAGE_MODEL_NOT_CONFIGURED"});
    await expect(catalog.requireAvailable(configured[2], {hasReferences: false})).rejects.toMatchObject({code: "IMAGE_MODEL_UNAVAILABLE"});
    await expect(catalog.requireAvailable(configured[0], {hasReferences: false})).rejects.toMatchObject({code: "IMAGE_MODEL_IMAGE_OUTPUT_UNSUPPORTED"});

    const noReferences = new OpenRouterImageModelCatalog({
      configuredModelIds: [configured[0]],
      fetchCatalog: async () => ({data: [{
        id: configured[0],
        architecture: {input_modalities: ["text"], output_modalities: ["image"]},
      }]}),
      clock: () => new Date(checkedAt),
    });
    await expect(noReferences.requireAvailable(configured[0], {hasReferences: true})).rejects.toMatchObject({code: "IMAGE_MODEL_REFERENCE_INPUT_UNSUPPORTED"});

    const unknown = new OpenRouterImageModelCatalog({
      configuredModelIds: [configured[0]],
      fetchCatalog: async () => { throw new Error("offline"); },
      clock: () => new Date(checkedAt),
    });
    await expect(unknown.requireAvailable(configured[0], {hasReferences: false})).rejects.toMatchObject({code: "IMAGE_MODEL_AVAILABILITY_UNKNOWN"});
  });
});
