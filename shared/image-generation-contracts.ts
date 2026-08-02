import {z} from "zod";

const projectIdSchema = z.string().regex(/^[a-z0-9][a-z0-9-]{1,62}$/u);
const stableIdSchema = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/u);
const sha256Schema = z.string().regex(/^[a-f0-9]{64}$/u);
const text = (maximum: number) => z.string().trim().min(1).max(maximum);
const referenceFileSchema = z.string().regex(/^images\/references\/[A-Za-z0-9][A-Za-z0-9._-]{0,127}\.(?:png|jpe?g|webp)$/iu);
const candidateFileSchema = z.string().regex(/^candidates\/[A-Za-z0-9][A-Za-z0-9._-]{0,127}\.png$/u);
const imageModelIdSchema = z.string().trim().min(1).max(200).regex(/^[A-Za-z0-9][A-Za-z0-9._:/-]*$/u);

export const referenceAssetKinds = ["style", "character", "location", "prop", "source", "candidate"] as const;
export const imageGenerationModes = ["generate", "variant", "refine", "continuity"] as const;

export const imageModelCandidateSchema = z.object({
  modelId: imageModelIdSchema,
  label: text(200),
  availability: z.enum(["available", "unavailable", "unknown"]),
  supportsTextInput: z.boolean(),
  supportsImageReferences: z.boolean(),
  supportsImageOutput: z.boolean(),
  unavailableReason: text(500).optional(),
  catalogCheckedAt: z.iso.datetime({offset: true}),
}).strict();

export const referenceAssetSchema = z.object({
  assetId: stableIdSchema,
  label: text(120),
  kind: z.enum(referenceAssetKinds),
  file: referenceFileSchema,
  mediaType: z.enum(["image/png", "image/jpeg", "image/webp"]),
  width: z.number().int().min(1).max(16_384),
  height: z.number().int().min(1).max(16_384),
  bytes: z.number().int().min(1).max(10 * 1024 * 1024),
  sha256: sha256Schema,
  provenance: text(500),
  createdAt: z.iso.datetime({offset: true}),
}).strict();

export const referenceAssetLedgerSchema = z.object({
  schemaVersion: z.literal(1),
  projectId: projectIdSchema,
  assets: z.array(referenceAssetSchema).max(100),
  updatedAt: z.iso.datetime({offset: true}),
}).strict();

export const imagePromptSectionsSchema = z.object({
  subject: text(500),
  action: text(500),
  environment: text(500),
  composition: text(500),
  camera: text(300),
  lighting: text(300),
  style: text(500),
  textPolicy: text(500),
}).strict();

export const imageGenerationDraftSchema = z.object({
  schemaVersion: z.literal(1),
  projectId: projectIdSchema,
  planningHash: sha256Schema,
  beatId: stableIdSchema,
  mode: z.enum(imageGenerationModes),
  promptSections: imagePromptSectionsSchema,
  negativePrompt: z.string().trim().max(1_000).optional(),
  referenceAssetIds: z.array(stableIdSchema).max(4),
  neighborPolicy: z.enum(["none", "previous", "both"]),
  candidates: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  updatedAt: z.iso.datetime({offset: true}),
}).strict().superRefine((draft, context) => {
  if (new Set(draft.referenceAssetIds).size !== draft.referenceAssetIds.length) {
    context.addIssue({code: "custom", path: ["referenceAssetIds"], message: "Reference asset IDs must be unique."});
  }
});

export const resolvedImageRequestSchema = z.object({
  schemaVersion: z.literal(1),
  projectId: projectIdSchema,
  beatId: stableIdSchema,
  draftHash: sha256Schema,
  model: text(200),
  resolvedPrompt: text(8_000),
  referenceAssets: z.array(z.object({
    assetId: stableIdSchema,
    sha256: sha256Schema,
    mediaType: z.enum(["image/png", "image/jpeg", "image/webp"]),
  }).strict()).max(4),
  variationDirective: text(500),
  requestHash: sha256Schema,
}).strict();

export const imageGenerationCandidateSchema = z.object({
  candidateId: stableIdSchema,
  beatId: stableIdSchema,
  file: candidateFileSchema,
  mediaType: z.literal("image/png"),
  width: z.literal(1920),
  height: z.literal(1080),
  bytes: z.number().int().positive(),
  sha256: sha256Schema,
  requestHash: sha256Schema,
}).strict();

export const imageGenerationResultSchema = z.object({
  schemaVersion: z.literal(1),
  projectId: projectIdSchema,
  runId: stableIdSchema,
  beatId: stableIdSchema,
  draftHash: sha256Schema,
  status: z.literal("awaiting_review"),
  candidates: z.array(imageGenerationCandidateSchema).max(3),
  warnings: z.array(z.object({code: text(100), message: text(1_000)}).strict()).max(20),
  fallbackRequired: z.boolean(),
  createdAt: z.iso.datetime({offset: true}),
}).strict().superRefine((result, context) => {
  if ((result.candidates.length === 0) !== result.fallbackRequired) {
    context.addIssue({code: "custom", path: ["fallbackRequired"], message: "Fallback is required exactly when no candidates were generated."});
  }
});

export const imageReferenceHashesSchema = z.array(z.object({
  assetId: stableIdSchema,
  sha256: sha256Schema,
}).strict()).max(4).superRefine((references, context) => {
  if (new Set(references.map((reference) => reference.assetId)).size !== references.length) {
    context.addIssue({code: "custom", message: "Reference asset hashes must be unique."});
  }
});

export const imageGenerationStartRequestSchema = z.object({
  modelId: imageModelIdSchema,
  beatId: stableIdSchema,
  planningHash: sha256Schema,
  draftHash: sha256Schema,
  referenceHashes: imageReferenceHashesSchema,
  confirmationToken: text(512),
}).strict();

export const imageGenerationApplyRequestSchema = z.object({
  planningHash: sha256Schema,
  draftHash: sha256Schema,
  candidateId: stableIdSchema.optional(),
  acceptFallback: z.boolean().optional(),
  fallbackReason: z.string().trim().max(1_000).optional(),
  confirmationToken: text(512),
}).strict().superRefine((request, context) => {
  if (Boolean(request.candidateId) === (request.acceptFallback === true)) {
    context.addIssue({code: "custom", message: "Choose one candidate or explicitly accept fallback."});
  }
});

export const imageGenerationConfirmationRequestSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("generate-image-candidates"),
    modelId: imageModelIdSchema,
    beatId: stableIdSchema,
    planningHash: sha256Schema,
    draftHash: sha256Schema,
    referenceHashes: imageReferenceHashesSchema,
  }).strict(),
  z.object({
    action: z.literal("apply-image-candidate"),
    runId: stableIdSchema,
    planningHash: sha256Schema,
    draftHash: sha256Schema,
    candidateId: stableIdSchema.optional(),
    acceptFallback: z.boolean().optional(),
    fallbackReason: z.string().trim().max(1_000).optional(),
  }).strict().superRefine((request, context) => {
    if (Boolean(request.candidateId) === (request.acceptFallback === true)) {
      context.addIssue({code: "custom", message: "Choose one candidate or explicitly accept fallback."});
    }
  }),
]);

export type ReferenceAsset = z.infer<typeof referenceAssetSchema>;
export type ImageModelCandidate = z.infer<typeof imageModelCandidateSchema>;
export type ReferenceAssetLedger = z.infer<typeof referenceAssetLedgerSchema>;
export type ImageGenerationDraft = z.infer<typeof imageGenerationDraftSchema>;
export type ResolvedImageRequest = z.infer<typeof resolvedImageRequestSchema>;
export type ImageGenerationCandidate = z.infer<typeof imageGenerationCandidateSchema>;
export type ImageGenerationResult = z.infer<typeof imageGenerationResultSchema>;
export type ImageGenerationStartRequest = z.infer<typeof imageGenerationStartRequestSchema>;
export type ImageGenerationApplyRequest = z.infer<typeof imageGenerationApplyRequestSchema>;
export type ImageGenerationConfirmationRequest = z.infer<typeof imageGenerationConfirmationRequestSchema>;
