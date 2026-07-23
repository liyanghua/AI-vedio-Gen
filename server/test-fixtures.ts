import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { PlanningBundle, PlanningBundleV2 } from "../shared";

const temporaryRoots: string[] = [];

export const makeRoot = async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "workbench-project-store-"));
  temporaryRoots.push(root);
  await mkdir(path.join(root, "video-projects"), { recursive: true });
  return root;
};

export const cleanupRoots = async () => {
  await Promise.all(temporaryRoots.splice(0).map((root) => rm(root, { recursive: true })));
};

export const makeBundle = (projectId = "demo-project"): PlanningBundle => {
  const scenes: PlanningBundle["storyboard"]["scenes"] = Array.from(
    { length: 6 },
    (_, index) => ({
      id: `scene-${index + 1}`,
      kind: "statement" as const,
      title: `Scene ${index + 1}`,
      narration: `Narration for scene ${index + 1}.`,
      subtitleSegments: [
        { text: `Subtitle ${index + 1}`, startSeconds: 0, endSeconds: 1 },
      ],
      plannedDurationSeconds: 2,
      sourceClaimIds: ["claim-1"],
      data: { body: `Evidence-backed statement ${index + 1}.` },
    }),
  );
  return {
    schemaVersion: 1,
    brief: {
      schemaVersion: 1,
      status: "complete",
      projectId,
      title: "Demo project",
      audience: ["Operators"],
      questions: ["What changed?"],
      coreMessage: "The evidence supports the conclusion.",
      terminology: [],
      cta: null,
    },
    claims: [
      {
        id: "claim-1",
        statement: "A sourced fact.",
        sourceQuote: "The source states this fact.",
        sourceLocator: "Page 1",
        claimType: "fact",
      },
    ],
    storyboard: { schemaVersion: 1, projectId, scenes },
    narration: {
      schemaVersion: 1,
      projectId,
      scenes: scenes.map((scene) => ({ sceneId: scene.id, text: scene.narration })),
    },
    imagePrompts: {
      schemaVersion: 1,
      projectId,
      prompts: [{ sceneId: "scene-1", prompt: "Editorial research desk" }],
    },
    subtitles: {
      schemaVersion: 1,
      projectId,
      scenes: scenes.map((scene) => ({
        sceneId: scene.id,
        segments: scene.subtitleSegments,
      })),
    },
    timeline: {
      fps: 30,
      width: 1920,
      height: 1080,
      entries: scenes.map((scene, index) => ({
        sceneId: scene.id,
        startFrame: index * 60,
        endFrame: (index + 1) * 60,
      })),
    },
  };
};

export const makeBundleV2 = (projectId = "demo-project"): PlanningBundleV2 => {
  const v1 = makeBundle(projectId);
  return {
    schemaVersion: 2,
    brief: v1.brief,
    claims: v1.claims,
    chapters: Array.from({length: 6}, (_, index) => ({
      id: `chapter-${index + 1}`,
      title: `章节 ${index + 1}`,
      purpose: `解释问题 ${index + 1}`,
    })),
    beats: Array.from({length: 12}, (_, index) => ({
      id: `beat-${index + 1}`,
      chapterId: `chapter-${Math.floor(index / 2) + 1}`,
      purpose: `解释 ${index + 1}`,
      message: `结论 ${index + 1}`,
      narrationCues: [{
        id: `cue-${index + 1}`,
        spokenText: `解释第${index + 1}个机制。`,
        captionText: `第${index + 1}个机制`,
      }],
      sourceClaimIds: ["claim-1"],
      plannedDurationSeconds: 6,
      visualStrategy: "infographic",
      visualData: {kind: "statement", body: `结论 ${index + 1}`},
      assetRequest: null,
    })),
    imagePrompts: {schemaVersion: 1, projectId, prompts: []},
  };
};

export const makeProject = async (
  root: string,
  projectId = "demo-project",
  status = "ingested",
) => {
  const directory = path.join(root, "video-projects", projectId);
  await mkdir(path.join(directory, "public/images"), { recursive: true });
  await mkdir(path.join(directory, "outputs"), { recursive: true });
  await Promise.all([
    writeFile(
      path.join(directory, "project.json"),
      JSON.stringify({
        schemaVersion: 1,
        id: projectId,
        title: "Demo project",
        createdAt: "2026-07-19T00:00:00.000Z",
        source: { file: "source/original.md", format: "markdown", sha256: "a".repeat(64) },
      }),
    ),
    writeFile(
      path.join(directory, "state.json"),
      JSON.stringify({
        schemaVersion: 1,
        status,
        history: [{ status, at: "2026-07-19T01:00:00.000Z" }],
        stages: {},
      }),
    ),
    writeFile(path.join(directory, "brief.json"), "{}"),
    writeFile(path.join(directory, "public/images/scene-1.webp"), "image"),
    writeFile(path.join(directory, "outputs/preview.mp4"), "video"),
  ]);
  return directory;
};
