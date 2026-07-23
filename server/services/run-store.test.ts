import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { cleanupRoots, makeProject, makeRoot } from "../test-fixtures";
import { RunStore } from "./run-store";

afterEach(cleanupRoots);

describe("RunStore", () => {
  it("atomically creates, updates, lists, and freezes completed runs", async () => {
    const root = await makeRoot();
    await makeProject(root);
    const store = new RunStore({ root, clock: () => new Date("2026-07-20T00:00:00.000Z") });
    await store.create({ runId: "run-1", projectId: "demo-project", kind: "preview", inputHash: "a".repeat(64), recoveryAction: "preview" });
    await Promise.all([
      store.update("demo-project", "run-1", { currentStage: "rendering", progress: { completed: 20, total: 100, unit: "frames", percent: 20, elapsedMs: 500 } }),
      store.update("demo-project", "run-1", { retries: 1 }),
    ]);
    const completed = await store.update("demo-project", "run-1", { status: "completed", outputHash: "b".repeat(64) });
    expect(completed).toMatchObject({ status: "completed", currentStage: "rendering", retries: 1 });
    await expect(store.update("demo-project", "run-1", { retries: 2 })).rejects.toThrow(/immutable/i);
    expect((await store.list("demo-project", { limit: 1 })).runs).toHaveLength(1);
    expect(JSON.parse(await readFile(path.join(root, "video-projects/demo-project/runs/run-1/run.json"), "utf8"))).toMatchObject({ status: "completed" });
  });

  it("marks unfinished runs interrupted on recovery", async () => {
    const root = await makeRoot();
    await makeProject(root);
    const store = new RunStore({ root, clock: () => new Date("2026-07-20T00:01:00.000Z") });
    await store.create({ runId: "run-1", projectId: "demo-project", kind: "agent-planning", inputHash: null });
    const recovered = await store.recover();
    expect(recovered).toHaveLength(1);
    const run = await store.get("demo-project", "run-1");
    expect(run).toMatchObject({ status: "interrupted" });
    expect(run).not.toHaveProperty("recoveryAction");
  });

  it("recovers the same unfinished run idempotently across store instances", async () => {
    const root = await makeRoot();
    await makeProject(root);
    const first = new RunStore({ root, clock: () => new Date("2026-07-20T00:01:00.000Z") });
    const second = new RunStore({ root, clock: () => new Date("2026-07-20T00:01:00.000Z") });
    await first.create({ runId: "run-1", projectId: "demo-project", kind: "preview", inputHash: "a".repeat(64) });

    const recovered = await Promise.all([first.recover(), second.recover()]);

    expect(recovered.flat()).toHaveLength(1);
    await expect(first.get("demo-project", "run-1")).resolves.toMatchObject({
      status: "interrupted",
      error: { code: "WORKBENCH_RESTARTED" },
    });
  });

  it("copies immutable artifacts into the run directory", async () => {
    const root = await makeRoot();
    const directory = await makeProject(root);
    const source = path.join(directory, "outputs/preview.mp4");
    await writeFile(source, "preview-version-one");
    const store = new RunStore({ root });
    await store.create({ runId: "run-1", projectId: "demo-project", kind: "preview", inputHash: "a".repeat(64) });
    const artifact = await store.snapshotArtifact("demo-project", "run-1", { artifactId: "preview", label: "预览", kind: "video", sourcePath: source, fileName: "preview.mp4" });
    await mkdir(path.dirname(source), { recursive: true });
    await writeFile(source, "changed-current-preview");
    expect(await readFile(path.join(directory, "runs/run-1/artifacts/preview.mp4"), "utf8")).toBe("preview-version-one");
    expect(artifact).toMatchObject({ artifactId: "preview", available: true, file: "preview.mp4" });
  });

  it("atomically snapshots immutable JSON artifacts with a content hash", async () => {
    const root = await makeRoot();
    const directory = await makeProject(root);
    const store = new RunStore({ root });
    await store.create({ runId: "run-issue", projectId: "demo-project", kind: "agent-design-tuning", inputHash: null });

    const artifact = await store.snapshotJsonArtifact("demo-project", "run-issue", {
      artifactId: "workbench-issue",
      label: "工作台问题单",
      fileName: "workbench-issue.json",
      value: {schemaVersion: 1, category: "workbench-layout", originalRequest: "镜头配方布局有空白"},
    });

    expect(artifact).toMatchObject({artifactId: "workbench-issue", kind: "report", available: true, sha256: expect.stringMatching(/^[a-f0-9]{64}$/u)});
    await expect(readFile(path.join(directory, "runs/run-issue/artifacts/workbench-issue.json"), "utf8"))
      .resolves.toContain('"category": "workbench-layout"');
  });
});
