import { type ProjectStatus } from "../../shared";
import { validateProjectId } from "./safety";

export interface ApprovedRevisionCopy {
  source: string;
  destination: string;
  recursive: boolean;
}

export const APPROVED_REVISION_COPIES: readonly ApprovedRevisionCopy[] = [
  { source: "source", destination: "source", recursive: true },
  { source: "brief.json", destination: "brief.json", recursive: false },
  { source: "claims.json", destination: "claims.json", recursive: false },
  {
    source: "storyboard.json",
    destination: "storyboard.json",
    recursive: false,
  },
  { source: "narration.txt", destination: "narration.txt", recursive: false },
  {
    source: "image-prompts.json",
    destination: "image-prompts.json",
    recursive: false,
  },
  { source: "subtitles.json", destination: "subtitles.json", recursive: false },
  { source: "timeline.json", destination: "timeline.json", recursive: false },
  {
    source: "render-props.json",
    destination: "render-props.json",
    recursive: false,
  },
  { source: "public/fonts", destination: "public/fonts", recursive: true },
  { source: "public/images", destination: "public/images", recursive: true },
];

const escapeRegExp = (value: string) =>
  value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export const nextApprovedRevisionProjectId = (
  projectId: string,
  existingProjectIds: readonly string[],
): string => {
  const current = validateProjectId(projectId);
  const revisionSuffix = /^(.*)-r(\d+)$/u.exec(current);
  const currentRevision =
    revisionSuffix && Number(revisionSuffix[2]) >= 2 ? revisionSuffix : null;
  const base = currentRevision?.[1] ?? current;
  validateProjectId(base);
  const pattern = new RegExp(`^${escapeRegExp(base)}-r(\\d+)$`, "u");
  let highestRevision = currentRevision ? Number(currentRevision[2]) : 1;
  for (const existingProjectId of existingProjectIds) {
    let safeProjectId: string;
    try {
      safeProjectId = validateProjectId(existingProjectId);
    } catch {
      throw new Error(`Invalid revision project id: ${existingProjectId}.`);
    }
    if (safeProjectId === base) continue;
    const match = pattern.exec(safeProjectId);
    if (!match || Number(match[1]) < 2) continue;
    highestRevision = Math.max(highestRevision, Number(match[1]));
  }
  const target = `${base}-r${highestRevision + 1}`;
  try {
    return validateProjectId(target);
  } catch {
    throw new Error(`Revision project id is invalid or too long: ${target}.`);
  }
};

export const buildApprovedRevisionManifest = ({
  projectId,
  status,
  existingProjectIds,
}: {
  projectId: string;
  status: ProjectStatus;
  existingProjectIds: readonly string[];
}): {
  sourceProjectId: string;
  targetProjectId: string;
  targetStatus: "awaiting_approval";
  copies: ApprovedRevisionCopy[];
} => {
  const sourceProjectId = validateProjectId(projectId);
  if (
    ![
      "approved",
      "assets_ready",
      "preview_ready",
      "technical_qc_passed",
      "awaiting_preview_approval",
      "qc_passed",
      "final_ready",
    ].includes(status)
  ) {
    throw new Error(
      `Approved revision requires state approved or later, received ${status}.`,
    );
  }
  return {
    sourceProjectId,
    targetProjectId: nextApprovedRevisionProjectId(
      sourceProjectId,
      existingProjectIds,
    ),
    targetStatus: "awaiting_approval",
    copies: APPROVED_REVISION_COPIES.map((entry) => ({ ...entry })),
  };
};
