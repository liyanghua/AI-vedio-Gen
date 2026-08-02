import { WorkbenchCoreError } from "./errors";

export const ARTIFACT_PATHS = [
  "project.json",
  "state.json",
  "source/normalized.md",
  "planning-bundle.json",
  "brief.json",
  "claims.json",
  "storyboard.json",
  "narration.txt",
  "image-prompts.json",
  "subtitles.json",
  "timeline.json",
  "render-props.json",
  "continuity-plan.json",
  "motion-program.json",
  "assets.json",
  "quality-report.json",
  "shot-list.csv",
  "outputs/qc.md",
] as const;

const artifactPaths = new Set<string>(ARTIFACT_PATHS);

export const validateProjectId = (value: unknown): string => {
  if (typeof value !== "string" || !/^[a-z0-9][a-z0-9-]{1,62}$/.test(value)) {
    throw new WorkbenchCoreError(
      "INVALID_PATH",
      "Invalid project id: use 2-63 lowercase letters, digits, and hyphens.",
    );
  }
  return value;
};

const assertSafeRelativePath = (value: unknown, label: string): string => {
  if (
    typeof value !== "string" ||
    value.length === 0 ||
    value.length > 240 ||
    value.startsWith("/") ||
    value.includes("\\") ||
    value.includes("%") ||
    /[?#<>"'`]/u.test(value) ||
    [...value].some((character) => character.charCodeAt(0) < 32) ||
    /^[a-z][a-z0-9+.-]*:/iu.test(value) ||
    value
      .split("/")
      .some((segment) => !segment || segment === "." || segment === "..")
  ) {
    throw new WorkbenchCoreError("INVALID_PATH", `Invalid ${label} path.`);
  }
  return value;
};

export const assertArtifactPath = (value: unknown): string => {
  const safe = assertSafeRelativePath(value, "artifact");
  if (!artifactPaths.has(safe)) {
    throw new WorkbenchCoreError(
      "INVALID_PATH",
      "Artifact path is not allowlisted.",
    );
  }
  return safe;
};

const mediaRules = [
  { prefix: "public/images/", extension: /\.(?:avif|jpe?g|png|webp)$/iu },
  { prefix: "public/audio/", extension: /\.(?:aac|m4a|mp3|ogg|wav)$/iu },
  { prefix: "public/fonts/", extension: /\.(?:otf|ttf|woff2?)$/iu },
  { prefix: "outputs/", extension: /\.(?:jpe?g|mp4|webp)$/iu },
] as const;

export const assertMediaPath = (value: unknown): string => {
  const safe = assertSafeRelativePath(value, "media");
  if (
    !mediaRules.some(
      ({ prefix, extension }) =>
        safe.startsWith(prefix) && extension.test(safe),
    )
  ) {
    throw new WorkbenchCoreError(
      "INVALID_PATH",
      "Media path is not allowlisted.",
    );
  }
  return safe;
};
