import {mkdtemp, writeFile} from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {describe, expect, it} from "vitest";
import {loadImageProviderRuntime} from "./image-provider-runtime";

describe("loadImageProviderRuntime", () => {
  it("loads DashScope aliases from the workspace .env", async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), "image-provider-runtime-"));
    await writeFile(path.join(root, ".env"), [
      "IMAGE_PROVIDER=aliyun",
      "image_alios_key=test-secret",
      "dash_scope_url=https://dashscope.aliyuncs.com/compatible-mode/v1",
      "model_name=qwen-image-plus",
    ].join("\n"));

    const runtime = loadImageProviderRuntime({root, environment: {}});

    expect(runtime).toMatchObject({
      provider: "dashscope",
      model: "qwen-image-plus",
      apiKey: "test-secret",
      supportsReferences: false,
    });
    await expect(runtime.modelCatalog.list()).resolves.toEqual([
      expect.objectContaining({modelId: "qwen-image-plus", availability: "available"}),
    ]);
  });

  it("lets process environment values override the .env file", async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), "image-provider-runtime-"));
    await writeFile(path.join(root, ".env"), "IMAGE_PROVIDER=openrouter\nOPENROUTER_IMAGE_MODEL=old/model\n");

    const runtime = loadImageProviderRuntime({
      root,
      environment: {
        IMAGE_PROVIDER: "dashscope",
        IMAGE_ALIYUN_KEY: "override-secret",
        DASH_SCOPE_URL: "https://dashscope-intl.aliyuncs.com/api/v1/services/aigc/multimodal-generation/generation",
        DASHSCOPE_IMAGE_MODEL: "qwen-image-edit-plus",
      },
    });

    expect(runtime).toMatchObject({provider: "dashscope", model: "qwen-image-edit-plus", supportsReferences: true});
  });
});
