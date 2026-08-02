import {imageModelCandidateSchema, type ImageModelCandidate} from "../../shared";
import {ImageModelCatalogError} from "./openrouter-image-model-catalog";

export interface ImageModelCatalog {
  list(): Promise<ImageModelCandidate[]>;
  requireAvailable(modelId: string, options: {hasReferences: boolean}): Promise<ImageModelCandidate>;
}

export class ConfiguredImageModelCatalog implements ImageModelCatalog {
  private readonly candidate: ImageModelCandidate;

  public constructor(options: {
    modelId: string;
    label?: string;
    supportsReferences: boolean;
    configured: boolean;
    unavailableReason?: string;
    clock?: () => Date;
  }) {
    const now = (options.clock ?? (() => new Date()))().toISOString();
    this.candidate = imageModelCandidateSchema.parse({
      modelId: options.modelId || "dashscope-unconfigured",
      label: options.label?.trim() || options.modelId || "DashScope 图片模型",
      availability: options.configured ? "available" : "unavailable",
      supportsTextInput: options.configured,
      supportsImageReferences: options.configured && options.supportsReferences,
      supportsImageOutput: options.configured,
      ...(options.configured ? {} : {unavailableReason: options.unavailableReason ?? "DashScope 图片配置不完整"}),
      catalogCheckedAt: now,
    });
  }

  public async list(): Promise<ImageModelCandidate[]> {
    return [this.candidate];
  }

  public async requireAvailable(modelId: string, options: {hasReferences: boolean}): Promise<ImageModelCandidate> {
    if (modelId !== this.candidate.modelId) {
      throw new ImageModelCatalogError("IMAGE_MODEL_NOT_CONFIGURED", `图片模型未配置：${modelId}。`);
    }
    if (this.candidate.availability !== "available") {
      throw new ImageModelCatalogError("IMAGE_MODEL_UNAVAILABLE", this.candidate.unavailableReason ?? "图片模型当前不可用。");
    }
    if (options.hasReferences && !this.candidate.supportsImageReferences) {
      throw new ImageModelCatalogError("IMAGE_MODEL_REFERENCE_INPUT_UNSUPPORTED", "当前 DashScope 接口不支持参考图片输入，请改用多模态生成端点。");
    }
    return this.candidate;
  }
}
