import {readFileSync} from "node:fs";
import path from "node:path";
import type {ImageRequestAdapter} from "./image-generation-service";
import {ConfiguredImageModelCatalog, type ImageModelCatalog} from "./configured-image-model-catalog";
import {OpenRouterImageModelCatalog} from "./openrouter-image-model-catalog";
// @ts-expect-error Runtime JS configuration helpers do not publish declarations.
import {missingImageProviderConfiguration, resolveImageProviderConfig} from "../../scripts/lib/image-provider.mjs";
// @ts-expect-error Runtime JS image client does not publish declarations.
import {requestDashScopeImage} from "../../scripts/lib/dashscope-image-client.mjs";
// @ts-expect-error Runtime JS image normalizer does not publish declarations.
import {normalizeGeneratedImage} from "../../scripts/lib/openrouter-image-client.mjs";

type Environment = Record<string, string | undefined>;

type ProviderConfiguration = {
  provider: "openrouter" | "dashscope";
  apiKey: string;
  endpoint: string;
  model: string;
  supportsReferences: boolean;
};

const parseEnv = (source: string): Environment => {
  const values: Environment = {};
  for (const rawLine of source.split(/\r?\n/u)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const separator = line.indexOf("=");
    if (separator < 1) continue;
    const key = line.slice(0, separator).trim();
    let value = line.slice(separator + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) value = value.slice(1, -1);
    values[key] = value;
  }
  return values;
};

const readWorkspaceEnvironment = (root: string, environment: Environment): Environment => {
  let fileValues: Environment = {};
  try { fileValues = parseEnv(readFileSync(path.join(root, ".env"), "utf8")); }
  catch { /* Environment variables may be provided by the process. */ }
  return {...fileValues, ...environment};
};

export interface ImageProviderRuntime {
  provider: "openrouter" | "dashscope";
  model: string;
  apiKey: string;
  supportsReferences: boolean;
  modelCatalog: ImageModelCatalog;
  requestImage?: ImageRequestAdapter;
}

export const loadImageProviderRuntime = ({
  root,
  environment = process.env,
}: {
  root: string;
  environment?: Environment;
}): ImageProviderRuntime => {
  const merged = readWorkspaceEnvironment(root, environment);
  const configuration = resolveImageProviderConfig(merged) as ProviderConfiguration;
  if (configuration.provider === "openrouter") {
    return {
      provider: "openrouter",
      model: configuration.model,
      apiKey: configuration.apiKey,
      supportsReferences: true,
      modelCatalog: new OpenRouterImageModelCatalog({
        configuredModelIds: merged.OPENROUTER_IMAGE_MODELS?.trim()
          ? merged.OPENROUTER_IMAGE_MODELS.split(",").map((item) => item.trim()).filter(Boolean)
          : [configuration.model],
      }),
    };
  }
  const missing = missingImageProviderConfiguration(configuration) as string[];
  const configured = missing.length === 0;
  const modelCatalog = new ConfiguredImageModelCatalog({
    modelId: configuration.model,
    label: configuration.model ? `DashScope · ${configuration.model}` : "DashScope 图片模型",
    supportsReferences: configuration.supportsReferences,
    configured,
    ...(configured ? {} : {unavailableReason: `DashScope 配置缺失：${missing.join("、")}`}),
  });
  const requestImage: ImageRequestAdapter = async ({model, prompt, references}) => {
    const response = await requestDashScopeImage({
      apiKey: configuration.apiKey,
      endpoint: configuration.endpoint,
      model,
      prompt,
      references,
      timeoutMs: Number(merged.IMAGE_REQUEST_TIMEOUT_MS || 1_200_000),
    });
    const normalized = await normalizeGeneratedImage(response);
    return {...normalized, usage: response.usage, attempts: response.attempts};
  };
  return {
    provider: "dashscope",
    model: configuration.model || "dashscope-unconfigured",
    apiKey: configuration.apiKey,
    supportsReferences: configuration.supportsReferences,
    modelCatalog,
    requestImage,
  };
};
