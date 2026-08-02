import { cp, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { hashPlanningBundle } from "../core";
import { normalizePlanningBundle, type PlanningBundleV2 } from "../../shared";
import { cleanupRoots, makeBundle, makeBundleV2, makeProject, makeRoot } from "../test-fixtures";
import { ProjectStore } from "./project-store";
import { createDefaultDirectorSpec } from "../../src/ResearchVideo/director";
import {createDirectorSpecV2} from "../../src/ResearchVideo/director-v2";
import {createSequenceContinuityPlan} from "../../src/ResearchVideo/continuity";
import {recommendRecipes} from "../../src/ResearchVideo/recipes/selection";

afterEach(cleanupRoots);

describe("ProjectStore", () => {
  it("atomically persists V2 motion and recipe recommendation artifacts", async () => {
    const root = await makeRoot();
    const directory = await makeProject(root);
    const store = new ProjectStore({root});
    const planning = makeBundleV2();
    planning.beats.forEach((beat, index) => { beat.visualData = index % 2 === 0 ? {kind: "cards", cards: [{title:"A",body:"a"},{title:"B",body:"b"},{title:"C",body:"c"}]} : {kind:"process",steps:[{title:"A",description:"a"},{title:"B",description:"b"}]}; });
    await store.savePlanning("demo-project", planning, null);
    const planningHash = hashPlanningBundle(planning);
    const director = createDirectorSpecV2(planning, planningHash);
    await store.saveDirector("demo-project", director, planningHash);
    const recommendations = {schemaVersion: 1, projectId: "demo-project", planningHash, registryVersion: director.registryVersion, generatedAt: "2026-07-21T00:00:00.000Z", beats: planning.beats.map((beat, beatIndex) => {const candidates = recommendRecipes({planning, beatIndex, previousFamily: null, usage: {}, modelAvailable: false}); return {beatId: beat.id, selectedRecipeId: director.beats[beatIndex].recipe.recipeId, candidates};})};
    await store.saveRecipeRecommendations("demo-project", recommendations, planningHash);
    await expect(store.loadRecipeRecommendations("demo-project")).resolves.toEqual(recommendations);
    await expect(readFile(path.join(directory, "motion-program.json"), "utf8").then(JSON.parse)).resolves.toMatchObject({schemaVersion: 2, inputs: {planningHash}});
    await expect(readFile(path.join(directory, "directed-timeline.json"))).rejects.toMatchObject({code: "ENOENT"});
  });

  it("atomically saves a hash-bound continuity plan, recompiles props, and invalidates stale previews", async () => {
    const root = await makeRoot();
    const directory = await makeProject(root);
    const store = new ProjectStore({root});
    const planning = makeBundleV2();
    planning.beats.forEach((beat, index) => { beat.visualData = index % 2 === 0 ? {kind: "cards", cards: [{title:"A",body:"a"},{title:"B",body:"b"}]} : {kind:"process",steps:[{title:"A",description:"a"},{title:"B",description:"b"}]}; });
    await store.savePlanning("demo-project", planning, null);
    const assets = {schemaVersion: 1, projectId: "demo-project", assets: [], disclosure: []};
    await writeFile(path.join(directory, "assets.json"), JSON.stringify(assets));
    const planningHash = hashPlanningBundle(planning);
    const director = createDirectorSpecV2(planning, planningHash);
    await store.saveDirector("demo-project", director, planningHash);
    const hashes = {planningHash, directorHash: hashPlanningBundle(director), assetsHash: hashPlanningBundle(assets)};
    const plan = createSequenceContinuityPlan(planning, director, hashes);
    const statePath = path.join(directory, "state.json");
    const state = JSON.parse(await readFile(statePath, "utf8"));
    state.status = "awaiting_preview_approval";
    await writeFile(statePath, JSON.stringify(state));
    await writeFile(path.join(directory, "preview-review.json"), "{}");

    await store.saveContinuityPlan("demo-project", plan, hashes);

    await expect(store.loadContinuityPlan("demo-project")).resolves.toEqual(plan);
    await expect(readFile(path.join(directory, "motion-program.json"), "utf8").then(JSON.parse)).resolves.toMatchObject({inputs: {continuityHash: hashPlanningBundle(plan)}});
    await expect(readFile(path.join(directory, "render-props.json"), "utf8").then(JSON.parse)).resolves.toMatchObject({continuityPlan: plan, motionProgram: {inputs: {continuityHash: hashPlanningBundle(plan)}}});
    await expect(readFile(path.join(directory, "outputs/preview.mp4"))).rejects.toMatchObject({code: "ENOENT"});
    await expect(readFile(path.join(directory, "preview-review.json"))).rejects.toMatchObject({code: "ENOENT"});
    await expect(store.get("demo-project")).resolves.toMatchObject({summary: {status: "assets_ready"}});
  });

  it("removes continuity derived from stale planning or director hashes", async () => {
    const root = await makeRoot();
    const directory = await makeProject(root);
    const store = new ProjectStore({root});
    const planning = makeBundleV2();
    planning.beats.forEach((beat, index) => { beat.visualData = index % 2 === 0 ? {kind: "cards", cards: [{title:"A",body:"a"},{title:"B",body:"b"}]} : {kind:"process",steps:[{title:"A",description:"a"},{title:"B",description:"b"}]}; });
    await store.savePlanning("demo-project", planning, null);
    const assets = {schemaVersion: 1, projectId: "demo-project", assets: [], disclosure: []};
    await writeFile(path.join(directory, "assets.json"), JSON.stringify(assets));
    const planningHash = hashPlanningBundle(planning);
    const director = createDirectorSpecV2(planning, planningHash);
    await store.saveDirector("demo-project", director, planningHash);
    const hashes = {planningHash, directorHash: hashPlanningBundle(director), assetsHash: hashPlanningBundle(assets)};
    await store.saveContinuityPlan("demo-project", createSequenceContinuityPlan(planning, director, hashes), hashes);

    const changed = structuredClone(planning);
    changed.beats[0]!.message = "更新后的结论";
    await store.savePlanning("demo-project", changed, planningHash);

    await expect(store.loadContinuityPlan("demo-project")).resolves.toBeNull();
    await expect(readFile(path.join(directory, "continuity-plan.json"))).rejects.toMatchObject({code: "ENOENT"});
  });

  it("rolls back continuity artifacts and preview state when the atomic state replacement fails", async () => {
    const root = await makeRoot();
    const directory = await makeProject(root);
    const store = new ProjectStore({root, beforeContinuityCommit: (name: string) => { if (name === "state.json") throw new Error("injected state replacement failure"); }});
    const planning = makeBundleV2();
    planning.beats.forEach((beat, index) => { beat.visualData = index % 2 === 0 ? {kind: "cards", cards: [{title:"A",body:"a"},{title:"B",body:"b"}]} : {kind:"process",steps:[{title:"A",description:"a"},{title:"B",description:"b"}]}; });
    await store.savePlanning("demo-project", planning, null);
    const assets = {schemaVersion: 1, projectId: "demo-project", assets: [], disclosure: []};
    await writeFile(path.join(directory, "assets.json"), JSON.stringify(assets));
    const planningHash = hashPlanningBundle(planning);
    const director = createDirectorSpecV2(planning, planningHash);
    await store.saveDirector("demo-project", director, planningHash);
    const hashes = {planningHash, directorHash: hashPlanningBundle(director), assetsHash: hashPlanningBundle(assets)};
    const originalPlan = createSequenceContinuityPlan(planning, director, hashes);
    await store.saveContinuityPlan("demo-project", originalPlan, hashes);
    const statePath = path.join(directory, "state.json");
    const previewState = {...JSON.parse(await readFile(statePath, "utf8")), status: "awaiting_preview_approval", stages: {preview_ready: {inputHash: "old-preview"}}};
    await writeFile(statePath, JSON.stringify(previewState));
    await writeFile(path.join(directory, "outputs/preview.mp4"), "old-preview");
    const before = await Promise.all(["continuity-plan.json", "motion-program.json", "render-props.json", "state.json"].map((name) => readFile(path.join(directory, name), "utf8")));
    const changedPlan = structuredClone(originalPlan);
    changedPlan.imageStyle.texture = "paper-grain";

    await expect(store.saveContinuityPlan("demo-project", changedPlan, hashes)).rejects.toThrow(/injected state replacement failure/i);

    await expect(Promise.all(["continuity-plan.json", "motion-program.json", "render-props.json", "state.json"].map((name) => readFile(path.join(directory, name), "utf8")))).resolves.toEqual(before);
    await expect(readFile(path.join(directory, "outputs/preview.mp4"), "utf8")).resolves.toBe("old-preview");
  });

  it("restores every invalidated output when an invalidation rename fails", async () => {
    const root = await makeRoot();
    const directory = await makeProject(root);
    const store = new ProjectStore({root, beforeContinuityCommit: (name: string) => { if (name === "outputs/qc.md") throw new Error("injected invalidation rename failure"); }});
    const planning = makeBundleV2();
    planning.beats.forEach((beat, index) => { beat.visualData = index % 2 === 0 ? {kind: "cards", cards: [{title:"A",body:"a"},{title:"B",body:"b"}]} : {kind:"process",steps:[{title:"A",description:"a"},{title:"B",description:"b"}]}; });
    await store.savePlanning("demo-project", planning, null);
    const assets = {schemaVersion: 1, projectId: "demo-project", assets: [], disclosure: []};
    await writeFile(path.join(directory, "assets.json"), JSON.stringify(assets));
    const planningHash = hashPlanningBundle(planning);
    const director = createDirectorSpecV2(planning, planningHash);
    await store.saveDirector("demo-project", director, planningHash);
    const hashes = {planningHash, directorHash: hashPlanningBundle(director), assetsHash: hashPlanningBundle(assets)};
    const originalPlan = createSequenceContinuityPlan(planning, director, hashes);
    await store.saveContinuityPlan("demo-project", originalPlan, hashes);
    const statePath = path.join(directory, "state.json");
    await writeFile(statePath, JSON.stringify({...JSON.parse(await readFile(statePath, "utf8")), status: "awaiting_preview_approval", stages: {preview_ready: {inputHash: "old-preview"}}}));
    const invalidated = [
      "outputs/preview.mp4", "outputs/final-1080p.mp4", "outputs/contact-sheet.jpg", "outputs/qc.md",
      "outputs/render-ledger.json", "preview-review.json", "quality-report.json",
    ];
    await Promise.all(invalidated.map((name, index) => writeFile(path.join(directory, name), `old-${index}`)));
    const protectedFiles = ["continuity-plan.json", "motion-program.json", "render-props.json", "state.json", ...invalidated];
    const before = await Promise.all(protectedFiles.map((name) => readFile(path.join(directory, name), "utf8")));
    const changedPlan = structuredClone(originalPlan);
    changedPlan.imageStyle.texture = "paper-grain";

    await expect(store.saveContinuityPlan("demo-project", changedPlan, hashes)).rejects.toThrow(/injected invalidation rename failure/i);

    await expect(Promise.all(protectedFiles.map((name) => readFile(path.join(directory, name), "utf8")))).resolves.toEqual(before);
  });

  it.each([
    ["stale continuity plan invalidation", "after-invalidation", "continuity-plan.json"],
    ["QC output invalidation", "after-invalidation", "outputs/qc.md"],
    ["state replacement", "before-commit", "state.json"],
  ])("rolls back saveDirector after injected %s failure", async (_label, phase, failureName) => {
    const root = await makeRoot();
    const directory = await makeProject(root);
    const options = phase === "after-invalidation"
      ? {root, afterDirectorInvalidation: (name: string) => { if (name === failureName) throw new Error(`injected director ${failureName} failure`); }}
      : {root, beforeDirectorCommit: (name: string) => { if (name === failureName) throw new Error(`injected director ${failureName} failure`); }};
    const store = new ProjectStore(options);
    const planning = makeBundleV2();
    planning.beats.forEach((beat, index) => { beat.visualData = index % 2 === 0 ? {kind: "cards", cards: [{title:"A",body:"a"},{title:"B",body:"b"}]} : {kind:"process",steps:[{title:"A",description:"a"},{title:"B",description:"b"}]}; });
    await store.savePlanning("demo-project", planning, null);
    const assets = {schemaVersion: 1, projectId: "demo-project", assets: [], disclosure: []};
    await writeFile(path.join(directory, "assets.json"), JSON.stringify(assets));
    const planningHash = hashPlanningBundle(planning);
    const director = createDirectorSpecV2(planning, planningHash);
    await store.saveDirector("demo-project", director, planningHash);
    const hashes = {planningHash, directorHash: hashPlanningBundle(director), assetsHash: hashPlanningBundle(assets)};
    await store.saveContinuityPlan("demo-project", createSequenceContinuityPlan(planning, director, hashes), hashes);
    const statePath = path.join(directory, "state.json");
    await writeFile(statePath, JSON.stringify({...JSON.parse(await readFile(statePath, "utf8")), status: "awaiting_preview_approval", stages: {preview_ready: {inputHash: "old-preview"}}}));
    const invalidated = ["outputs/preview.mp4", "outputs/final-1080p.mp4", "outputs/contact-sheet.jpg", "outputs/qc.md", "outputs/render-ledger.json", "quality-report.json", "preview-review.json"];
    await Promise.all(invalidated.map((name, index) => writeFile(path.join(directory, name), `old-${index}`)));
    const protectedFiles = ["director.json", "continuity-plan.json", "motion-program.json", "render-props.json", "state.json", ...invalidated];
    const before = await Promise.all(protectedFiles.map((name) => readFile(path.join(directory, name), "utf8")));
    const changedDirector = structuredClone(director);
    changedDirector.styleProfile.signalColor = director.styleProfile.signalColor === "green" ? "blue" : "green";

    await expect(store.saveDirector("demo-project", changedDirector, planningHash)).rejects.toThrow(new RegExp(`injected director ${failureName.replace(".", "\\.")} failure`, "i"));

    await expect(Promise.all(protectedFiles.map((name) => readFile(path.join(directory, name), "utf8")))).resolves.toEqual(before);
  });

  it("rolls back savePlanning and all old-planning derived files when invalidation fails", async () => {
    const root = await makeRoot();
    const directory = await makeProject(root);
    const store = new ProjectStore({root, afterPlanningInvalidation: (name: string) => { if (name === "motion-program.json") throw new Error("injected planning invalidation failure"); }});
    const planning = makeBundleV2();
    planning.beats.forEach((beat, index) => { beat.visualData = index % 2 === 0 ? {kind: "cards", cards: [{title:"A",body:"a"},{title:"B",body:"b"}]} : {kind:"process",steps:[{title:"A",description:"a"},{title:"B",description:"b"}]}; });
    await store.savePlanning("demo-project", planning, null);
    const assets = {schemaVersion: 1, projectId: "demo-project", assets: [], disclosure: []};
    await writeFile(path.join(directory, "assets.json"), JSON.stringify(assets));
    const planningHash = hashPlanningBundle(planning);
    const director = createDirectorSpecV2(planning, planningHash);
    await store.saveDirector("demo-project", director, planningHash);
    const hashes = {planningHash, directorHash: hashPlanningBundle(director), assetsHash: hashPlanningBundle(assets)};
    await store.saveContinuityPlan("demo-project", createSequenceContinuityPlan(planning, director, hashes), hashes);
    const protectedFiles = ["planning-bundle.json", "brief.json", "claims.json", "storyboard.json", "narration.txt", "image-prompts.json", "subtitles.json", "timeline.json", "shot-list.csv", "director.json", "continuity-plan.json", "motion-program.json", "render-props.json"];
    const before = await Promise.all(protectedFiles.map((name) => readFile(path.join(directory, name), "utf8")));
    const changedPlanning = structuredClone(planning);
    changedPlanning.beats[0]!.message = "修改后的规划结论";

    await expect(store.savePlanning("demo-project", changedPlanning, planningHash)).rejects.toThrow(/injected planning invalidation failure/i);

    await expect(Promise.all(protectedFiles.map((name) => readFile(path.join(directory, name), "utf8")))).resolves.toEqual(before);
  });
  it("atomically persists a DirectorSpec and compiled timeline bound to V2 planning", async () => {
    const root = await makeRoot();
    const directory = await makeProject(root);
    const store = new ProjectStore({ root });
    const v1 = makeBundle();
    const v2: PlanningBundleV2 = {
      schemaVersion: 2,
      brief: v1.brief,
      claims: v1.claims,
      chapters: Array.from({length: 6}, (_, index) => ({id: `chapter-${index + 1}`, title: `章节 ${index + 1}`, purpose: `目的 ${index + 1}`})),
      beats: Array.from({length: 12}, (_, index) => ({
        id: `beat-${index + 1}`, chapterId: `chapter-${index % 6 + 1}`, purpose: `解释 ${index + 1}`,
        message: `结论 ${index + 1}`,
        narrationCues: [{id: `cue-${index + 1}`, spokenText: `第${index + 1}个结论`, captionText: `第${index + 1}个结论`}],
        sourceClaimIds: ["claim-1"], plannedDurationSeconds: 5,
        visualStrategy: "infographic", visualData: {kind: "statement", body: `结论 ${index + 1}`}, assetRequest: null,
      })),
      imagePrompts: {schemaVersion: 1, projectId: "demo-project", prompts: []},
    };
    await store.savePlanning("demo-project", v2, null);
    const planningHash = hashPlanningBundle(v2);
    const director = createDefaultDirectorSpec(v2, planningHash);

    await store.saveDirector("demo-project", director, planningHash);

    await expect(store.loadDirector("demo-project")).resolves.toEqual(director);
    await expect(readFile(path.join(directory, "directed-timeline.json"), "utf8").then(JSON.parse)).resolves.toMatchObject({fps: 30, entries: expect.arrayContaining([expect.objectContaining({beatId: "beat-1"})])});
    await expect(readFile(path.join(directory, "render-props.json"), "utf8").then(JSON.parse)).resolves.toMatchObject({director, directedTimeline: {fps: 30}});
  });

  it("invalidates a completed preview when director input changes", async () => {
    const root = await makeRoot();
    const directory = await makeProject(root);
    const store = new ProjectStore({root});
    const v2 = makeBundleV2();
    await store.savePlanning("demo-project", v2, null);
    const statePath = path.join(directory, "state.json");
    const state = JSON.parse(await readFile(statePath, "utf8"));
    state.status = "awaiting_preview_approval";
    state.stages = {preview_ready: {inputHash: "a".repeat(64)}};
    await writeFile(statePath, JSON.stringify(state));
    await writeFile(path.join(directory, "outputs/preview.mp4"), "stale");
    const planningHash = hashPlanningBundle(v2);
    await store.saveDirector("demo-project", createDefaultDirectorSpec(v2, planningHash), planningHash);
    await expect(store.get("demo-project")).resolves.toMatchObject({summary: {status: "assets_ready"}});
    await expect(readFile(path.join(directory, "outputs/preview.mp4"))).rejects.toMatchObject({code: "ENOENT"});
  });

  it("rejects stale or V1 director writes without changing existing files", async () => {
    const root = await makeRoot();
    await makeProject(root);
    const store = new ProjectStore({ root });
    await store.savePlanning("demo-project", makeBundle(), null);
    await expect(store.ensureDirector("demo-project")).rejects.toThrow(/V2/i);
    await expect(store.loadDirector("demo-project")).resolves.toBeNull();
  });
  it("preserves a V2 planning source while atomically deriving V1 render mirrors", async () => {
    const root = await makeRoot();
    const directory = await makeProject(root);
    const store = new ProjectStore({ root });
    const v1 = makeBundle();
    const v2: PlanningBundleV2 = {
      schemaVersion: 2,
      brief: v1.brief,
      claims: v1.claims,
      chapters: Array.from({length: 6}, (_, index) => ({id: `chapter-${index + 1}`, title: `章节 ${index + 1}`, purpose: `目的 ${index + 1}`})),
      beats: Array.from({length: 12}, (_, index) => ({
        id: `beat-${index + 1}`, chapterId: `chapter-${index % 6 + 1}`, purpose: `解释 ${index + 1}`,
        message: `结论 ${index + 1}`,
        narrationCues: [{id: `cue-${index + 1}`, spokenText: `第${index + 1}个结论`, captionText: `第${index + 1}个结论`}],
        sourceClaimIds: ["claim-1"], plannedDurationSeconds: 5,
        visualStrategy: "infographic", visualData: {kind: "statement", body: `结论 ${index + 1}`}, assetRequest: null,
      })),
      imagePrompts: {schemaVersion: 1, projectId: "demo-project", prompts: []},
    };

    const saved = await store.savePlanning("demo-project", v2, null);
    const normalized = normalizePlanningBundle(v2);

    expect(saved.bundleHash).toBe(hashPlanningBundle(v2));
    await expect(store.loadPlanningSource("demo-project")).resolves.toEqual(v2);
    await expect(store.loadPlanning("demo-project")).resolves.toEqual(normalized);
    await expect(readFile(path.join(directory, "planning-bundle.json"), "utf8").then(JSON.parse)).resolves.toEqual(v2);
    await expect(readFile(path.join(directory, "render-props.json"), "utf8").then(JSON.parse)).resolves.toMatchObject({scenes: normalized.storyboard.scenes});
  });
  it("lists project summaries and loads project detail", async () => {
    const root = await makeRoot();
    await makeProject(root);
    const store = new ProjectStore({ root });

    await expect(store.list()).resolves.toEqual([
      expect.objectContaining({
        projectId: "demo-project",
        title: "Demo project",
        status: "ingested",
        bundleHash: null,
        availableActions: ["plan-ready"],
      }),
    ]);
    await expect(store.get("demo-project")).resolves.toMatchObject({
      summary: { projectId: "demo-project" },
      project: { id: "demo-project" },
      state: { status: "ingested" },
      planningBundle: null,
    });
  });

  it("recognizes multi-digit revision project families", async () => {
    const root = await makeRoot();
    await makeProject(root, "demo-project-r10");
    const store = new ProjectStore({ root });

    await expect(store.get("demo-project-r10")).resolves.toMatchObject({
      summary: { revision: 10, baseProjectId: "demo-project" },
    });
  });

  it("serves only allowlisted artifacts and media without traversal", async () => {
    const root = await makeRoot();
    await makeProject(root);
    const store = new ProjectStore({ root });

    await expect(store.readArtifact("demo-project", "brief.json")).resolves.toEqual(
      Buffer.from("{}"),
    );
    await expect(
      store.readMedia("demo-project", "public/images/scene-1.webp"),
    ).resolves.toEqual(Buffer.from("image"));
    await expect(store.readArtifact("demo-project", "../project.json")).rejects.toThrow(
      /artifact path/i,
    );
    await expect(
      store.readMedia("demo-project", "public/images/../../state.json"),
    ).rejects.toThrow(/media path/i);
  });

  it("saves a canonical bundle and all derived planning mirrors", async () => {
    const root = await makeRoot();
    const directory = await makeProject(root);
    const store = new ProjectStore({ root });
    const bundle = makeBundle();

    const saved = await store.savePlanning("demo-project", bundle, null);

    expect(saved.bundleHash).toBe(hashPlanningBundle(bundle));
    await expect(store.loadPlanning("demo-project")).resolves.toEqual(bundle);
    await expect(readFile(path.join(directory, "brief.json"), "utf8")).resolves.toContain(
      '"status": "complete"',
    );
    await expect(readFile(path.join(directory, "narration.txt"), "utf8")).resolves.toContain(
      "## scene-1 Scene 1\nNarration for scene 1.",
    );
    await expect(readFile(path.join(directory, "render-props.json"), "utf8")).resolves.toContain(
      '"author": "Research Workbench"',
    );
    await expect(readFile(path.join(directory, "shot-list.csv"), "utf8")).resolves.toContain(
      "scene-1,statement,Scene 1,Narration for scene 1.,claim-1",
    );
    await expect(
      readFile(path.join(directory, "timeline.json"), "utf8").then(JSON.parse),
    ).resolves.toEqual({ schemaVersion: 1, ...bundle.timeline });
    await expect(
      readFile(path.join(directory, "subtitles.json"), "utf8").then(JSON.parse),
    ).resolves.toEqual({
      schemaVersion: 1,
      projectId: "demo-project",
      scenes: bundle.subtitles.scenes.map((scene) => ({
        sceneId: scene.sceneId,
        subtitleSegments: scene.segments,
      })),
    });
  });

  it("uses the canonical Brief title in summaries after planning is saved", async () => {
    const root = await makeRoot();
    await makeProject(root);
    const store = new ProjectStore({ root });
    const bundle = makeBundle();

    await store.savePlanning("demo-project", bundle, null);

    await expect(store.list()).resolves.toEqual([
      expect.objectContaining({
        projectId: "demo-project",
        title: bundle.brief.title,
        status: "ingested",
        bundleHash: hashPlanningBundle(bundle),
      }),
    ]);
  });

  it("derives a canonical planning bundle from a legacy smoke package", async () => {
    const root = await makeRoot();
    const projectId = "research-pipeline-smoke";
    await cp(
      path.join(process.cwd(), "video-projects", projectId),
      path.join(root, "video-projects", projectId),
      { recursive: true },
    );
    const store = new ProjectStore({ root });

    const bundle = await store.loadPlanning(projectId);
    expect(bundle).not.toBeNull();
    expect(bundle!.storyboard.scenes[0]).toMatchObject({
      id: "S01",
      kind: "hook",
      data: { keyMessage: "共享背景决定协作质量" },
    });
    expect(bundle!.subtitles.scenes[0]!.segments).toHaveLength(1);
    await expect(store.get(projectId)).resolves.toMatchObject({
      planningBundle: bundle,
      summary: { bundleHash: hashPlanningBundle(bundle) },
    });
  });

  it("rejects stale planning writes without changing the canonical bundle", async () => {
    const root = await makeRoot();
    await makeProject(root);
    const store = new ProjectStore({ root });
    const original = makeBundle();
    await store.savePlanning("demo-project", original, null);
    const changed = structuredClone(original);
    changed.brief.coreMessage = "Changed after a stale read.";

    await expect(
      store.savePlanning("demo-project", changed, "0".repeat(64)),
    ).rejects.toMatchObject({ code: "HASH_CONFLICT" });
    await expect(store.loadPlanning("demo-project")).resolves.toEqual(original);
  });

  it("requires a revision once a project is approved", async () => {
    const root = await makeRoot();
    await makeProject(root, "demo-project", "approved");
    const store = new ProjectStore({ root });

    await expect(store.savePlanning("demo-project", makeBundle(), null)).rejects.toThrow(
      /revision required/i,
    );
  });

  it.each(["technical_qc_passed", "awaiting_preview_approval"])("requires a revision when preview state is %s", async (status) => {
    const root = await makeRoot();
    await makeProject(root, "demo-project", status);
    const store = new ProjectStore({ root });
    await expect(store.savePlanning("demo-project", makeBundle(), null)).rejects.toThrow(/revision required/i);
  });
});
