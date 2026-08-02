import {imageModelCandidateSchema, type ImageModelCandidate} from "../../shared";

const DEFAULT_IMAGE_MODEL_IDS = [
  "google/gemini-3.1-flash-lite-image",
  "bytedance-seed/seedream-4.5",
  "openai/gpt-image-2",
] as const;

const knownLabels: Record<string, string> = {
  "google/gemini-3.1-flash-lite-image": "Gemini 3.1 Flash Lite Image",
  "bytedance-seed/seedream-4.5": "Seedream 4.5",
  "openai/gpt-image-2": "GPT Image 2",
};

type Environment = Record<string, string | undefined>;
type CatalogModel = {
  id?: unknown;
  name?: unknown;
  architecture?: {
    input_modalities?: unknown;
    output_modalities?: unknown;
    modality?: unknown;
  };
};

export class ImageModelCatalogError extends Error {
  public constructor(public readonly code:
    | "IMAGE_MODEL_NOT_CONFIGURED"
    | "IMAGE_MODEL_UNAVAILABLE"
    | "IMAGE_MODEL_AVAILABILITY_UNKNOWN"
    | "IMAGE_MODEL_TEXT_INPUT_UNSUPPORTED"
    | "IMAGE_MODEL_IMAGE_OUTPUT_UNSUPPORTED"
    | "IMAGE_MODEL_REFERENCE_INPUT_UNSUPPORTED",
  message: string) {
    super(message);
    this.name = "ImageModelCatalogError";
  }
}

const uniqueIds = (value: string) => [...new Set(value.split(",").map((item) => item.trim()).filter(Boolean))];

export const parseConfiguredImageModelIds = (environment: Environment = process.env): string[] => {
  if (environment.OPENROUTER_IMAGE_MODELS?.trim()) return uniqueIds(environment.OPENROUTER_IMAGE_MODELS);
  if (environment.OPENROUTER_IMAGE_MODEL?.trim()) return uniqueIds(environment.OPENROUTER_IMAGE_MODEL);
  return [...DEFAULT_IMAGE_MODEL_IDS];
};

const defaultFetchCatalog = async (): Promise<unknown> => {
  const response = await fetch("https://openrouter.ai/api/v1/models", {
    headers: {accept: "application/json"},
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error(`OpenRouter catalog HTTP ${response.status}.`);
  return response.json();
};

const stringArray = (value: unknown) => Array.isArray(value)
  ? value.filter((item): item is string => typeof item === "string").map((item) => item.toLowerCase())
  : [];

const modalities = (model: CatalogModel) => {
  const input = stringArray(model.architecture?.input_modalities);
  const output = stringArray(model.architecture?.output_modalities);
  if (input.length > 0 || output.length > 0) return {input, output};
  const [rawInput = "", rawOutput = ""] = typeof model.architecture?.modality === "string"
    ? model.architecture.modality.toLowerCase().split("->", 2)
    : [];
  return {input: rawInput.split("+").filter(Boolean), output: rawOutput.split("+").filter(Boolean)};
};

export class OpenRouterImageModelCatalog {
  private readonly configuredModelIds: string[];
  private readonly fetchCatalog: () => Promise<unknown>;
  private readonly clock: () => Date;
  private readonly cacheTtlMs: number;
  private cached: {expiresAt: number; models: ImageModelCandidate[]} | null = null;
  private pending: Promise<ImageModelCandidate[]> | null = null;

  public constructor(options: {
    configuredModelIds?: string[];
    fetchCatalog?: () => Promise<unknown>;
    clock?: () => Date;
    cacheTtlMs?: number;
  } = {}) {
    this.configuredModelIds = [...new Set(options.configuredModelIds ?? parseConfiguredImageModelIds())];
    this.fetchCatalog = options.fetchCatalog ?? defaultFetchCatalog;
    this.clock = options.clock ?? (() => new Date());
    this.cacheTtlMs = options.cacheTtlMs ?? 5 * 60_000;
  }

  public async list(): Promise<ImageModelCandidate[]> {
    const now = this.clock();
    if (this.cached && this.cached.expiresAt > now.getTime()) return this.cached.models;
    if (this.pending) return this.pending;
    this.pending = this.refresh(now);
    try {
      return await this.pending;
    } finally {
      this.pending = null;
    }
  }

  private async refresh(now: Date): Promise<ImageModelCandidate[]> {
    let models: ImageModelCandidate[];
    try {
      const payload = await this.fetchCatalog() as {data?: unknown} | null;
      if (!payload || !Array.isArray(payload.data)) throw new Error("OpenRouter catalog payload is invalid.");
      const publicModels = payload.data as CatalogModel[];
      const byId = new Map(publicModels
        .filter((model): model is CatalogModel & {id: string} => typeof model.id === "string")
        .map((model) => [model.id, model]));
      models = this.configuredModelIds.map((modelId) => {
        const model = byId.get(modelId);
        if (!model) {
          return imageModelCandidateSchema.parse({
            modelId,
            label: knownLabels[modelId] ?? modelId,
            availability: "unavailable",
            supportsTextInput: false,
            supportsImageReferences: false,
            supportsImageOutput: false,
            unavailableReason: "OpenRouter 当前未提供",
            catalogCheckedAt: now.toISOString(),
          });
        }
        const capability = modalities(model);
        return imageModelCandidateSchema.parse({
          modelId,
          label: typeof model.name === "string" && model.name.trim() ? model.name : knownLabels[modelId] ?? modelId,
          availability: "available",
          supportsTextInput: capability.input.includes("text"),
          supportsImageReferences: capability.input.includes("image"),
          supportsImageOutput: capability.output.includes("image"),
          catalogCheckedAt: now.toISOString(),
        });
      });
    } catch {
      models = this.configuredModelIds.map((modelId) => imageModelCandidateSchema.parse({
        modelId,
        label: knownLabels[modelId] ?? modelId,
        availability: "unknown",
        supportsTextInput: false,
        supportsImageReferences: false,
        supportsImageOutput: false,
        unavailableReason: "OpenRouter 模型目录暂时不可用",
        catalogCheckedAt: now.toISOString(),
      }));
    }
    this.cached = {expiresAt: now.getTime() + this.cacheTtlMs, models};
    return models;
  }

  public async requireAvailable(modelId: string, options: {hasReferences: boolean}): Promise<ImageModelCandidate> {
    if (!this.configuredModelIds.includes(modelId)) {
      throw new ImageModelCatalogError("IMAGE_MODEL_NOT_CONFIGURED", `图片模型未配置：${modelId}。`);
    }
    const candidate = (await this.list()).find((model) => model.modelId === modelId)!;
    if (candidate.availability === "unknown") {
      throw new ImageModelCatalogError("IMAGE_MODEL_AVAILABILITY_UNKNOWN", candidate.unavailableReason ?? "图片模型目录状态未知。");
    }
    if (candidate.availability === "unavailable") {
      throw new ImageModelCatalogError("IMAGE_MODEL_UNAVAILABLE", candidate.unavailableReason ?? "图片模型当前不可用。");
    }
    if (!candidate.supportsTextInput) {
      throw new ImageModelCatalogError("IMAGE_MODEL_TEXT_INPUT_UNSUPPORTED", "当前图片模型不支持文字提示输入。");
    }
    if (!candidate.supportsImageOutput) {
      throw new ImageModelCatalogError("IMAGE_MODEL_IMAGE_OUTPUT_UNSUPPORTED", "当前图片模型不支持图片输出。");
    }
    if (options.hasReferences && !candidate.supportsImageReferences) {
      throw new ImageModelCatalogError("IMAGE_MODEL_REFERENCE_INPUT_UNSUPPORTED", "当前图片模型不支持参考图片输入。");
    }
    return candidate;
  }
}
