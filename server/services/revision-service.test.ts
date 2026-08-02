import { cp, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ZodError } from "zod";
import { hashPlanningBundle } from "../core";
import { cleanupRoots, makeBundleV2, makeProject, makeRoot } from "../test-fixtures";
import { ProjectStore } from "./project-store";
import { RevisionService } from "./revision-service";
import type { PlanningBundleV2 } from "../../shared";
import {createDirectorSpecV2} from "../../src/ResearchVideo/director-v2";
import {createSequenceContinuityPlan} from "../../src/ResearchVideo/continuity";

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

const snapshotDirectory = async (directory: string) => Object.fromEntries(await Promise.all(
  (await filesUnder(directory)).sort().map(async (file) => [path.relative(directory, file), await readFile(file, "base64")]),
));

const makeContinuitySource = async (root: string, projectId = "continuity-source-r11") => {
  const directory = await makeProject(root, projectId, "ingested");
  const store = new ProjectStore({root});
  const planning = makeBundleV2(projectId);
  const chapterEnds = [3, 6, 8, 10, 12, 14];
  planning.beats = Array.from({length: 14}, (_, index) => {
    const chapterIndex = chapterEnds.findIndex((end) => index < end);
    return {
      id: `beat-${index + 1}`,
      displayTitle: `业务标题 ${index + 1}`,
      chapterId: `chapter-${chapterIndex + 1}`,
      purpose: `解释连续机制 ${index + 1}`,
      message: `业务结论 ${index + 1}`,
      narrationCues: [{id: `cue-${index + 1}`, spokenText: `第${index + 1}段连续旁白。`, captionText: `连续字幕 ${index + 1}`}],
      sourceClaimIds: ["claim-1"],
      plannedDurationSeconds: 6,
      visualStrategy: "infographic" as const,
      visualData: index % 2 === 0
        ? {kind: "cards" as const, cards: [{title: "输入", body: "事实"}, {title: "输出", body: "结论"}, {title: "复核", body: "质量"}]}
        : {kind: "process" as const, steps: [{title: "输入", description: "读取"}, {title: "输出", description: "生成"}]},
      assetRequest: null,
    };
  });
  await store.savePlanning(projectId, planning, null);
  const planningHash = hashPlanningBundle(planning);
  const director = createDirectorSpecV2(planning, planningHash);
  await store.saveDirector(projectId, director, planningHash);
  const assets = {
    schemaVersion: 1,
    projectId,
    disclosure: ["继承素材"],
    assets: [
      {kind: "narration", file: "audio/narration/final/beat-1.mp3", sha256: "1".repeat(64)},
      {kind: "image", file: "images/beat-1.webp", sha256: "2".repeat(64)},
    ],
  };
  await writeFile(path.join(directory, "assets.json"), JSON.stringify(assets));
  const hashes = {planningHash, directorHash: hashPlanningBundle(director), assetsHash: hashPlanningBundle(assets)};
  const continuityPlan = createSequenceContinuityPlan(planning, director, hashes);
  await store.saveContinuityPlan(projectId, continuityPlan, hashes);

  await Promise.all([
    mkdir(path.join(directory, "public/audio/narration/final"), {recursive: true}),
    mkdir(path.join(directory, "public/images"), {recursive: true}),
    mkdir(path.join(directory, "public/fonts"), {recursive: true}),
    mkdir(path.join(directory, ".asset-cache/narration"), {recursive: true}),
  ]);
  await Promise.all([
    writeFile(path.join(directory, "public/audio/narration/final/beat-1.mp3"), "voice-one"),
    writeFile(path.join(directory, "public/audio/music.mp3"), "music-bed"),
    writeFile(path.join(directory, "public/images/beat-1.webp"), "image-one"),
    writeFile(path.join(directory, "public/fonts/project-font.ttf"), "font-data"),
    writeFile(path.join(directory, ".asset-cache/narration/cue-1.json"), "cached-voice"),
    writeFile(path.join(directory, "asset-build.json"), JSON.stringify({schemaVersion: 1, projectId, inputHash: planningHash, model: "test", voice: "test", stage: "complete", status: "completed", startedAt: "2026-07-23T00:00:00.000Z", updatedAt: "2026-07-23T00:01:00.000Z", completedAt: "2026-07-23T00:01:00.000Z", scenes: planning.beats.map((beat, index) => ({sceneId: beat.id, index, total: 14, title: beat.displayTitle, status: "completed", narrationChars: beat.narrationCues[0]!.spokenText.length, subtitleCount: 1, finalFile: `audio/narration/final/${beat.id}.mp3`, attempts: 1})), imageFallbacks: []})),
    writeFile(path.join(directory, "quality-report.json"), JSON.stringify({
      schemaVersion: 1,
      projectId,
      inputHash: "a".repeat(64),
      generatedAt: "2026-07-23T00:01:00.000Z",
      status: "blocked",
      dimensions: {
        content: {status: "passed"},
        evidence: {status: "passed"},
        narration: {status: "passed"},
        subtitles: {status: "passed"},
        images: {status: "warning"},
        visualRhythm: {status: "blocked", qaFrameMeasurements: [{beatId: "beat-1", ratio: 0.001}]},
        technicalMedia: {status: "passed", mode: "final"},
      },
      beats: planning.beats.map((beat) => ({
        id: beat.id,
        displayTitle: beat.displayTitle,
        message: beat.message,
        plannedSeconds: beat.plannedDurationSeconds,
        finalSeconds: beat.plannedDurationSeconds,
        claimIds: beat.sourceClaimIds,
        requestedImage: false,
        requiredImage: false,
        imageAvailable: true,
        captionSegments: [{cueId: beat.narrationCues[0]!.id, text: beat.narrationCues[0]!.captionText, startSeconds: 0, endSeconds: beat.plannedDurationSeconds}],
      })),
      issues: [
        {severity: "warning", code: "OPTIONAL_IMAGE_FALLBACK", beatId: "beat-1", message: "Optional image fallback."},
        {severity: "blocker", code: "INSUFFICIENT_VISUAL_CHANGE", beatId: "beat-1", message: "Stale preview measurement."},
      ],
    })),
    writeFile(path.join(directory, "preview-review.json"), "{}"),
    writeFile(path.join(directory, "outputs/final-1080p.mp4"), "final"),
    writeFile(path.join(directory, "outputs/qc.md"), "qc"),
  ]);
  const renderPropsPath = path.join(directory, "render-props.json");
  const renderProps = JSON.parse(await readFile(renderPropsPath, "utf8"));
  renderProps.projectId = projectId;
  renderProps.metadata.projectId = projectId;
  renderProps.claims[0].projectId = projectId;
  renderProps.timeline.projectId = projectId;
  renderProps.musicAsset = "audio/music.mp3";
  renderProps.scenes = renderProps.scenes.map((scene: Record<string, unknown>, index: number) => ({
    ...scene,
    projectId,
    narrationAsset: `audio/narration/final/beat-${index + 1}.mp3`,
    ...(index === 0 ? {imageAsset: "images/beat-1.webp"} : {}),
    ...(index === 0 ? {visualStyle: {title: {textTone: "ink", emphasis: "strong"}}} : {}),
    subtitleSegments: [{text: `连续字幕 ${index + 1}`, startSeconds: 0, endSeconds: 6}],
  }));
  await writeFile(renderPropsPath, JSON.stringify(renderProps));
  const statePath = path.join(directory, "state.json");
  const state = JSON.parse(await readFile(statePath, "utf8"));
  state.status = "awaiting_preview_approval";
  state.history.push({status: "awaiting_preview_approval", at: "2026-07-23T00:02:00.000Z"});
  state.stages.awaiting_preview_approval = {completedAt: "2026-07-23T00:02:00.000Z", approvedBy: "reviewer"};
  await writeFile(statePath, JSON.stringify(state));
  return {directory, store, planning, planningHash, director, continuityPlan, assets};
};

describe("RevisionService", () => {
  it("creates an asset-ready continuity revision with preserved semantic cues and media", async () => {
    const root = await makeRoot();
    const source = await makeContinuitySource(root);
    const sourceBefore = await snapshotDirectory(source.directory);
    const service = new RevisionService({root, projectStore: source.store, clock: () => new Date("2026-07-24T00:00:00.000Z")});

    expect(service.createContinuityRevision).toBeTypeOf("function");
    const revision = await service.createContinuityRevision("continuity-source-r11", source.planningHash);

    expect(revision).toMatchObject({projectId: "continuity-source-r12", revision: 12, revisionOf: "continuity-source-r11"});
    const target = path.join(root, "video-projects/continuity-source-r12");
    const [targetPlanning, targetDirector, targetPlan] = await Promise.all([
      source.store.loadPlanningSource(revision.projectId),
      source.store.loadDirector(revision.projectId),
      source.store.loadContinuityPlan(revision.projectId),
    ]);
    expect(targetPlanning).toMatchObject({schemaVersion: 2, brief: {projectId: revision.projectId}, claims: source.planning.claims});
    expect(targetPlanning?.schemaVersion === 2 ? targetPlanning.beats : []).toHaveLength(14);
    expect(targetDirector).toMatchObject({schemaVersion: 2, projectId: revision.projectId, planningHash: hashPlanningBundle(targetPlanning)});
    expect(targetPlan?.acts).toHaveLength(3);
    expect(targetPlan?.boundaries).toHaveLength(13);
    expect(targetPlan?.projectId).toBe(revision.projectId);

    const audit = JSON.parse(await readFile(path.join(target, "continuity-revision.json"), "utf8"));
    expect(audit).toMatchObject({schemaVersion: 1, sourceProjectId: "continuity-source-r11", targetProjectId: "continuity-source-r12", createdAt: "2026-07-24T00:00:00.000Z"});
    expect(audit.source.semanticCueHash).toBe(audit.target.semanticCueHash);
    expect(audit.source.audioHashes).toEqual(audit.target.audioHashes);
    expect(audit.source.imageHashes).toEqual(audit.target.imageHashes);
    expect(audit.source.imageHashes).toMatchObject({"beat-1.webp": expect.stringMatching(/^[a-f0-9]{64}$/u)});
    expect(audit.hashes).toMatchObject({planning: hashPlanningBundle(targetPlanning), director: hashPlanningBundle(targetDirector), assets: expect.stringMatching(/^[a-f0-9]{64}$/u), continuity: hashPlanningBundle(targetPlan)});

    const targetProps = JSON.parse(await readFile(path.join(target, "render-props.json"), "utf8"));
    expect(targetProps.continuityHash).toBe(hashPlanningBundle(targetPlan));
    expect(targetProps.musicAsset).toBe("audio/music.mp3");
    expect(targetProps.metadata).toEqual({title: "Demo project", language: "zh-CN", author: "Research Workbench"});
    expect(targetProps.scenes[0]).toMatchObject({narrationAsset: "audio/narration/final/beat-1.mp3", imageAsset: "images/beat-1.webp", visualStyle: {title: {textTone: "ink", emphasis: "strong"}}, subtitleSegments: [{text: "连续字幕 1", startSeconds: 0, endSeconds: 6}]});
    expect(JSON.stringify(targetProps)).not.toContain("continuity-source-r11");
    expect(JSON.parse(await readFile(path.join(target, "assets.json"), "utf8"))).toMatchObject({projectId: revision.projectId, assets: source.assets.assets});
    expect(JSON.parse(await readFile(path.join(target, "asset-build.json"), "utf8"))).toMatchObject({projectId: revision.projectId, status: "completed"});
    await expect(readFile(path.join(target, "public/audio/narration/final/beat-1.mp3"), "utf8")).resolves.toBe("voice-one");
    await expect(readFile(path.join(target, "public/images/beat-1.webp"), "utf8")).resolves.toBe("image-one");
    await expect(readFile(path.join(target, "public/fonts/project-font.ttf"), "utf8")).resolves.toBe("font-data");
    await expect(readFile(path.join(target, ".asset-cache/narration/cue-1.json"), "utf8")).resolves.toBe("cached-voice");
    await expect(filesUnder(path.join(target, "outputs"))).resolves.toEqual([]);
    const inheritedQuality = JSON.parse(await readFile(path.join(target, "quality-report.json"), "utf8"));
    expect(inheritedQuality).toMatchObject({
      schemaVersion: 1,
      projectId: revision.projectId,
      inputHash: hashPlanningBundle(targetProps),
      generatedAt: "2026-07-24T00:00:00.000Z",
      status: "warning",
      dimensions: {
        content: {status: "passed"},
        evidence: {status: "passed"},
        narration: {status: "passed"},
        subtitles: {status: "passed"},
        images: {status: "warning"},
        visualRhythm: {status: "passed"},
        technicalMedia: {status: "pending"},
      },
    });
    expect(inheritedQuality.beats).toHaveLength(14);
    expect(inheritedQuality.issues).toEqual([
      expect.objectContaining({severity: "warning", code: "OPTIONAL_IMAGE_FALLBACK", beatId: "beat-1"}),
    ]);
    expect(inheritedQuality.dimensions.visualRhythm).not.toHaveProperty("qaFrameMeasurements");
    await expect(readFile(path.join(target, "preview-review.json"))).rejects.toMatchObject({code: "ENOENT"});
    expect(JSON.parse(await readFile(path.join(target, "state.json"), "utf8"))).toMatchObject({status: "assets_ready", stages: {approved: {inheritedFrom: "continuity-source-r11"}, assets_ready: {inheritedFrom: "continuity-source-r11"}}});
    expect(await snapshotDirectory(source.directory)).toEqual(sourceBefore);
  });

  it("refreshes a missing continuity quality report without changing inherited media", async () => {
    const root = await makeRoot();
    const source = await makeContinuitySource(root);
    const sourceBefore = await snapshotDirectory(source.directory);
    const service = new RevisionService({root, projectStore: source.store, clock: () => new Date("2026-07-24T00:00:00.000Z")});
    const revision = await service.createContinuityRevision("continuity-source-r11", source.planningHash);
    const target = path.join(root, "video-projects", revision.projectId);
    await rm(path.join(target, "quality-report.json"));

    const refreshed = await service.refreshContinuityQuality(revision.projectId);

    expect(refreshed).toMatchObject({projectId: revision.projectId, beatCount: 14, sourceProjectId: "continuity-source-r11"});
    const quality = JSON.parse(await readFile(path.join(target, "quality-report.json"), "utf8"));
    const renderProps = JSON.parse(await readFile(path.join(target, "render-props.json"), "utf8"));
    expect(quality).toMatchObject({projectId: revision.projectId, inputHash: hashPlanningBundle(renderProps), status: "warning"});
    expect(quality.issues).not.toContainEqual(expect.objectContaining({code: "INSUFFICIENT_VISUAL_CHANGE"}));
    expect(await snapshotDirectory(source.directory)).toEqual(sourceBefore);
  });

  it("removes the partial continuity revision when continuity persistence fails", async () => {
    const root = await makeRoot();
    const source = await makeContinuitySource(root);
    const sourceBefore = await snapshotDirectory(source.directory);
    vi.spyOn(source.store, "saveContinuityPlan").mockRejectedValueOnce(new Error("injected continuity failure"));
    const service = new RevisionService({root, projectStore: source.store});

    await expect(service.createContinuityRevision("continuity-source-r11", source.planningHash)).rejects.toThrow("injected continuity failure");

    await expect(readdir(path.join(root, "video-projects"))).resolves.not.toContain("continuity-source-r12");
    expect(await snapshotDirectory(source.directory)).toEqual(sourceBefore);
  });

  it("removes the target before assets-ready when a copied image hash changes", async () => {
    const root = await makeRoot();
    const source = await makeContinuitySource(root);
    const sourceBefore = await snapshotDirectory(source.directory);
    const saveDirector = source.store.saveDirector.bind(source.store);
    vi.spyOn(source.store, "saveDirector").mockImplementation(async (projectId, input, expectedPlanningHash) => {
      if (projectId === "continuity-source-r12") {
        await writeFile(path.join(root, "video-projects", projectId, "public/images/beat-1.webp"), "corrupted-image");
      }
      return saveDirector(projectId, input, expectedPlanningHash);
    });
    const service = new RevisionService({root, projectStore: source.store});

    await expect(service.createContinuityRevision("continuity-source-r11", source.planningHash)).rejects.toThrow(/image/i);

    await expect(readdir(path.join(root, "video-projects"))).resolves.not.toContain("continuity-source-r12");
    expect(await snapshotDirectory(source.directory)).toEqual(sourceBefore);
  });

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

  it("creates r11 from r10 without accumulating revision suffixes in the title", async () => {
    const root = await makeRoot();
    const directory = await makeProject(root, "input-r10", "ingested");
    const store = new ProjectStore({root});
    const bundle = makeBundleV2("input-r10");
    await store.savePlanning("input-r10", bundle, null);
    const projectPath = path.join(directory, "project.json");
    const project = JSON.parse(await readFile(projectPath, "utf8"));
    project.title = "input (Revision 2) (Revision 3) (Revision 4) (Revision 5) (Revision 7) (Revision 8) (Revision 9) (Revision 10)";
    await writeFile(projectPath, JSON.stringify(project));
    const statePath = path.join(directory, "state.json");
    const state = JSON.parse(await readFile(statePath, "utf8"));
    state.status = "awaiting_preview_approval";
    await writeFile(statePath, JSON.stringify(state));
    const service = new RevisionService({root, projectStore: store});

    const revision = await service.create("input-r10", hashPlanningBundle(bundle));

    expect(revision).toMatchObject({projectId: "input-r11", revision: 11});
    expect(JSON.parse(await readFile(path.join(root, "video-projects/input-r11/project.json"), "utf8"))).toMatchObject({
      title: "input (Revision 11)",
    });
    expect(JSON.parse(await readFile(projectPath, "utf8"))).toMatchObject({
      title: project.title,
    });
  });

  it("maps revision schema failures to INVALID_REVISION and removes the partial target", async () => {
    const root = await copySmoke();
    const store = new ProjectStore({root});
    const bundle = await store.loadPlanning("research-pipeline-smoke");
    if (!bundle) throw new Error("Expected smoke planning bundle.");
    vi.spyOn(store, "savePlanning").mockRejectedValueOnce(new ZodError([{
      code: "custom",
      path: ["title"],
      message: "Revision title is invalid.",
      input: null,
    }]));
    const service = new RevisionService({root, projectStore: store});

    await expect(service.create("research-pipeline-smoke", hashPlanningBundle(bundle))).rejects.toMatchObject({
      code: "INVALID_REVISION",
      message: expect.stringContaining("Revision title is invalid"),
    });
    await expect(readdir(path.join(root, "video-projects"))).resolves.not.toContain("research-pipeline-smoke-r2");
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
