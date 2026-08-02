import {describe, expect, it} from "vitest";
import {ConfiguredImageModelCatalog} from "./configured-image-model-catalog";

describe("ConfiguredImageModelCatalog", () => {
  it("exposes the configured DashScope model without a remote OpenRouter lookup", async () => {
    const catalog = new ConfiguredImageModelCatalog({
      modelId: "qwen-image-plus",
      label: "Qwen Image Plus",
      supportsReferences: false,
      configured: true,
      clock: () => new Date("2026-07-25T00:00:00.000Z"),
    });

    await expect(catalog.list()).resolves.toEqual([expect.objectContaining({
      modelId: "qwen-image-plus",
      availability: "available",
      supportsTextInput: true,
      supportsImageReferences: false,
      supportsImageOutput: true,
    })]);
    await expect(catalog.requireAvailable("qwen-image-plus", {hasReferences: false})).resolves.toMatchObject({modelId: "qwen-image-plus"});
    await expect(catalog.requireAvailable("qwen-image-plus", {hasReferences: true})).rejects.toMatchObject({code: "IMAGE_MODEL_REFERENCE_INPUT_UNSUPPORTED"});
  });

  it("keeps generation disabled when required DashScope configuration is incomplete", async () => {
    const catalog = new ConfiguredImageModelCatalog({
      modelId: "qwen-image-plus",
      label: "Qwen Image Plus",
      supportsReferences: false,
      configured: false,
      unavailableReason: "缺少 image_alios_key",
    });

    await expect(catalog.list()).resolves.toEqual([expect.objectContaining({
      availability: "unavailable",
      unavailableReason: "缺少 image_alios_key",
    })]);
    await expect(catalog.requireAvailable("qwen-image-plus", {hasReferences: false})).rejects.toMatchObject({code: "IMAGE_MODEL_UNAVAILABLE"});
  });
});
