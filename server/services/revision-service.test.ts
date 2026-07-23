import { cp, mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { hashPlanningBundle } from "../core";
import { cleanupRoots, makeBundleV2, makeProject, makeRoot } from "../test-fixtures";
import { ProjectStore } from "./project-store";
import { RevisionService } from "./revision-service";
import type { PlanningBundleV2 } from "../../shared";

const smokeSource = path.join(process.cwd(), "video-projects", "research-pipeline-smoke");

afterEach(cleanupRoots);

const copySmoke = async () => {
  const root = await makeRoot();
  await cp(smokeSource, path.join(root, "video-projects/research-pipeline-smoke"), {
    recursive: true,
  });
  return root;
};

const filesUnder = async (directory: string): Promise<string[]> => {
  const entries = await readdir(directory, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    const entryPath = path.join(directory, entry.name);
    if (entry.isDirectory()) files.push(...(await filesUnder(entryPath)));
    else files.push(entryPath);
  }
  return files;
};

describe("RevisionService", () => {
  it("creates an isolated top-level revision and leaves the source unchanged", async () => {
    const root = await copySmoke();
    const store = new ProjectStore({ root });
    const sourceBefore = await Promise.all([
      readFile(path.join(root, "video-projects/research-pipeline-smoke/project.json"), "utf8"),
      readFile(path.join(root, "video-projects/research-pipeline-smoke/state.json"), "utf8"),
      readFile(path.join(root, "video-projects/research-pipeline-smoke/render-props.json"), "utf8"),
    ]);
    const bundle = await store.loadPlanning("research-pipeline-smoke");
    if (!bundle) throw new Error("Expected smoke planning bundle.");
    const service = new RevisionService({
      root,
      projectStore: store,
      clock: () => new Date("2026-07-19T04:00:00.000Z"),
    });

    const revision = await service.create("research-pipeline-smoke", hashPlanningBundle(bundle));

    expect(revision).toMatchObject({ projectId: "research-pipeline-smoke-r2", revision: 2 });
    const target = path.join(root, "video-projects/research-pipeline-smoke-r2");
    expect(JSON.parse(await readFile(path.join(target, "project.json"), "utf8"))).toMatchObject({
      id: "research-pipeline-smoke-r2",
      revisionOf: "research-pipeline-smoke",
      createdAt: "2026-07-19T04:00:00.000Z",
    });
    expect(JSON.parse(await readFile(path.join(target, "state.json"), "utf8"))).toMatchObject({
      status: "awaiting_approval",
      history: [
        { status: "created" },
        { status: "ingested" },
        { status: "planned" },
        { status: "awaiting_approval" },
      ],
    });
    const targetBundle = await store.loadPlanning("research-pipeline-smoke-r2");
    expect(targetBundle?.brief.projectId).toBe("research-pipeline-smoke-r2");
    expect(targetBundle?.storyboard.scenes[0]).not.toHaveProperty("narrationAsset");
    const props = JSON.parse(await readFile(path.join(target, "render-props.json"), "utf8"));
    expect(props).not.toHaveProperty("musicAsset");
    expect(props.scenes[0]).not.toHaveProperty("narrationAsset");
    expect(JSON.parse(await readFile(path.join(target, "assets.json"), "utf8"))).toMatchObject({
      assets: [],
    });
    expect(JSON.parse(await readFile(path.join(target, "agent/session.json"), "utf8"))).toEqual({
      schemaVersion: 1,
      messages: [],
    });
    await expect(filesUnder(path.join(target, "public/audio"))).resolves.toEqual([]);
    await expect(filesUnder(path.join(target, "outputs"))).resolves.toEqual([]);
    expect((await readFile(path.join(target, "source/original.md"), "utf8")).length).toBeGreaterThan(0);
    expect(await readFile(path.join(root, "video-projects/research-pipeline-smoke/project.json"), "utf8")).toBe(sourceBefore[0]);
    expect(await readFile(path.join(root, "video-projects/research-pipeline-smoke/state.json"), "utf8")).toBe(sourceBefore[1]);
    expect(await readFile(path.join(root, "video-projects/research-pipeline-smoke/render-props.json"), "utf8")).toBe(sourceBefore[2]);
  });

  it("rejects a stale hash and does not create a target", async () => {
    const root = await copySmoke();
    const service = new RevisionService({
      root,
      projectStore: new ProjectStore({ root }),
    });

    await expect(service.create("research-pipeline-smoke", "0".repeat(64))).rejects.toMatchObject({
      code: "HASH_CONFLICT",
    });
    await expect(readdir(path.join(root, "video-projects"))).resolves.not.toContain(
      "research-pipeline-smoke-r2",
    );
  });

  it("preserves a V2 planning source when creating a revision", async () => {
    const root = await copySmoke();
    const store = new ProjectStore({root});
    const v1 = await store.loadPlanning("research-pipeline-smoke");
    if (!v1) throw new Error("Expected smoke planning bundle.");
    const claimId = v1.claims[0]!.id;
    const v2: PlanningBundleV2 = {
      schemaVersion: 2,
      brief: v1.brief,
      claims: v1.claims,
      chapters: Array.from({length: 6}, (_, index) => ({id: `chapter-${index + 1}`, title: `章节 ${index + 1}`, purpose: `问题 ${index + 1}`})),
      beats: Array.from({length: 12}, (_, index) => ({
        id: `beat-${index + 1}`, chapterId: `chapter-${index % 6 + 1}`, purpose: `目的 ${index + 1}`,
        message: `结论 ${index + 1}`, narrationCues: [{id: `cue-${index + 1}`, spokenText: `第${index + 1}段解释`, captionText: `第${index + 1}段`}],
        sourceClaimIds: [claimId], plannedDurationSeconds: 5, visualStrategy: "infographic",
        visualData: {kind: "statement", body: `结论 ${index + 1}`}, assetRequest: null,
      })),
      imagePrompts: {...v1.imagePrompts},
    };
    await writeFile(path.join(root, "video-projects/research-pipeline-smoke/planning-bundle.json"), `${JSON.stringify(v2, null, 2)}\n`);
    await mkdir(path.join(root, "video-projects/research-pipeline-smoke/.asset-cache/narration"), {recursive: true});
    await writeFile(path.join(root, "video-projects/research-pipeline-smoke/.asset-cache/narration/cue.json"), "cached");
    const service = new RevisionService({root, projectStore: store});

    const revision = await service.create("research-pipeline-smoke", hashPlanningBundle(v2));
    const source = await store.loadPlanningSource(revision.projectId);
    expect(source).toMatchObject({schemaVersion: 2, brief: {projectId: revision.projectId}});
    expect(source?.schemaVersion === 2 ? source.beats : []).toHaveLength(12);
    await expect(readFile(path.join(root, `video-projects/${revision.projectId}/.asset-cache/narration/cue.json`), "utf8")).resolves.toBe("cached");
  });

  it("serializes concurrent revisions in one family without deleting either target", async () => {
    const root = await copySmoke();
    const store = new ProjectStore({ root });
    const bundle = await store.loadPlanning("research-pipeline-smoke");
    if (!bundle) throw new Error("Expected smoke planning bundle.");
    const service = new RevisionService({ root, projectStore: store });
    const [first, second] = await Promise.all([
      service.create("research-pipeline-smoke", hashPlanningBundle(bundle)),
      service.create("research-pipeline-smoke", hashPlanningBundle(bundle)),
    ]);
    expect(new Set([first.projectId, second.projectId])).toEqual(
      new Set(["research-pipeline-smoke-r2", "research-pipeline-smoke-r3"]),
    );
    await expect(readdir(path.join(root, "video-projects"))).resolves.toEqual(
      expect.arrayContaining(["research-pipeline-smoke-r2", "research-pipeline-smoke-r3"]),
    );
  });

  it("creates an approved image-only revision that inherits media and records selected beats", async () => {
    const root = await makeRoot();
    const directory = await makeProject(root, "image-source", "ingested");
    const store = new ProjectStore({root});
    const bundle = makeBundleV2("image-source");
    bundle.beats[0]!.visualStrategy = "generated-image";
    bundle.beats[0]!.assetRequest = {prompt: "真实企业团队，无文字", required: false, candidates: 2};
    bundle.imagePrompts.prompts = [{sceneId: bundle.beats[0]!.id, prompt: bundle.beats[0]!.assetRequest.prompt}];
    await store.savePlanning("image-source", bundle, null);
    const state = JSON.parse(await readFile(path.join(directory, "state.json"), "utf8"));
    state.status = "awaiting_preview_approval";
    await writeFile(path.join(directory, "state.json"), JSON.stringify(state));
    await mkdir(path.join(directory, "public/audio/narration/final"), {recursive: true});
    await mkdir(path.join(directory, "public/audio/music"), {recursive: true});
    await writeFile(path.join(directory, "public/audio/narration/final/s01.mp3"), "voice");
    await writeFile(path.join(directory, "public/audio/music/ambient-bed.mp3"), "music");
    await writeFile(path.join(directory, "assets.json"), JSON.stringify({schemaVersion: 1, projectId: "image-source", assets: [{kind: "audio", file: "audio/narration/final/s01.mp3"}]}));
    const service = new RevisionService({root, projectStore: store, clock: () => new Date("2026-07-22T00:00:00.000Z")});

    expect(service.createImageRegeneration).toBeTypeOf("function");
    const revision = await service.createImageRegeneration("image-source", hashPlanningBundle(bundle), [bundle.beats[0]!.id]);
    const target = path.join(root, "video-projects", revision.projectId);

    expect(revision).toMatchObject({projectId: "image-source-r2", revisionOf: "image-source", beatIds: [bundle.beats[0]!.id]});
    expect(JSON.parse(await readFile(path.join(target, "state.json"), "utf8"))).toMatchObject({status: "approved"});
    expect(JSON.parse(await readFile(path.join(target, "image-regeneration.json"), "utf8"))).toMatchObject({sourceProjectId: "image-source", beatIds: [bundle.beats[0]!.id]});
    await expect(readFile(path.join(target, "public/audio/narration/final/s01.mp3"), "utf8")).resolves.toBe("voice");
    await expect(readFile(path.join(target, "public/audio/music/ambient-bed.mp3"), "utf8")).resolves.toBe("music");
    expect(JSON.parse(await readFile(path.join(directory, "state.json"), "utf8"))).toMatchObject({status: "awaiting_preview_approval"});
  });
});
