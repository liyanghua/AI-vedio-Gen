import { EventEmitter } from "node:events";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { PassThrough } from "node:stream";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanupRoots, makeProject, makeRoot } from "../test-fixtures";
import { EventStore } from "./event-store";
import {
  JobManager,
  type ChildProcessAdapter,
  type SpawnAdapter,
} from "./job-manager";
import { ProjectStore } from "./project-store";
import { RunStore } from "./run-store";

class FakeChild extends EventEmitter implements ChildProcessAdapter {
  public readonly stdout = new PassThrough();
  public readonly stderr = new PassThrough();
  public readonly kill = vi.fn(() => true);
}

const writeStatus = async (root: string, projectId: string, status: string) => {
  await writeFile(
    path.join(root, "video-projects", projectId, "state.json"),
    JSON.stringify({
      schemaVersion: 1,
      status,
      history: [{ status, at: "2026-07-19T02:00:00.000Z" }],
      stages: {},
    }),
  );
};

const setup = async (status = "ingested") => {
  const root = await makeRoot();
  await makeProject(root, "demo-project", status);
  const children: FakeChild[] = [];
  const spawn = vi.fn<SpawnAdapter>(() => {
    const child = new FakeChild();
    children.push(child);
    return child;
  });
  const events = new EventStore({ root });
  const projectStore = new ProjectStore({ root });
  const manager = new JobManager({
    root,
    eventStore: events,
    projectStore,
    spawn,
    idFactory: () => `job-${children.length + 1}`,
    clock: () => new Date("2026-07-19T03:00:00.000Z"),
  });
  await manager.recover();
  return { root, children, spawn, events, manager, projectStore };
};

afterEach(cleanupRoots);

describe("JobManager", () => {
  it("persists one unified run and maps structured asset progress", async () => {
    const root = await makeRoot();
    await makeProject(root, "demo-project", "approved");
    const child = new FakeChild();
    const events = new EventStore({ root });
    const runs = new RunStore({ root, clock: () => new Date("2026-07-19T03:00:00.000Z") });
    const manager = new JobManager({
      root,
      eventStore: events,
      projectStore: new ProjectStore({ root }),
      runStore: runs,
      spawn: vi.fn(() => child),
      idFactory: () => "job-assets",
      clock: () => new Date("2026-07-19T03:00:00.000Z"),
    });
    await manager.start("demo-project", "assets");
    child.stdout.write('RV_PROGRESS {"stage":"narration","status":"running","progress":{"completed":2,"total":6},"message":"scene 3"}\n');
    await writeStatus(root, "demo-project", "assets_ready");
    child.emit("exit", 0, null);
    await manager.wait("demo-project");

    const run = await runs.get("demo-project", "job-assets");
    expect(run).toMatchObject({
      kind: "assets", status: "completed", currentStage: "narration",
      progress: { completed: 2, total: 6, unit: "scenes" },
    });
    expect(run.progress?.percent).toBeCloseTo(100 / 3);
    expect((await events.replay("demo-project")).map((event) => event.type)).toEqual(expect.arrayContaining([
      "run.started", "run.progress", "run.completed",
    ]));
  });

  it("maps render progress and snapshots completed preview outputs", async () => {
    const root = await makeRoot();
    const directory = await makeProject(root, "demo-project", "assets_ready");
    const child = new FakeChild();
    const events = new EventStore({ root });
    const runs = new RunStore({ root });
    const manager = new JobManager({ root, eventStore: events, projectStore: new ProjectStore({ root }), runStore: runs, spawn: vi.fn(() => child), idFactory: () => "job-preview" });
    await manager.start("demo-project", "preview");
    child.stdout.write('RV_RUN_PROGRESS {"stage":"bundling","completed":100,"total":100,"unit":"percent","percent":10,"elapsedMs":100}\n');
    child.stdout.write('RV_RUN_PROGRESS {"stage":"rendering","completed":120,"total":240,"unit":"frames","percent":50,"elapsedMs":1000,"estimatedRemainingMs":1000}\n');
    child.stdout.write('RV_RUN_PROGRESS {"stage":"encoding","completed":240,"total":240,"unit":"frames","percent":70,"elapsedMs":1500}\n');
    child.stdout.write('RV_RUN_PROGRESS {"stage":"media-probe","completed":1,"total":1,"unit":"steps","percent":72,"elapsedMs":1800}\n');
    await writeFile(path.join(directory, "outputs/contact-sheet.jpg"), "sheet");
    await writeFile(path.join(directory, "outputs/qc.md"), "qc");
    await writeFile(path.join(directory, "outputs/render-ledger.json"), "{}");
    await writeStatus(root, "demo-project", "awaiting_preview_approval");
    child.emit("exit", 0, null);
    await manager.wait("demo-project");
    const run = await runs.get("demo-project", "job-preview");
    expect(run.progress).toMatchObject({ percent: 72, elapsedMs: 1800 });
    expect(run.stages.find((stage) => stage.id === "bundling")?.status).toBe("completed");
    expect(run.stages.find((stage) => stage.id === "rendering")?.status).toBe("completed");
    expect(run.stages.find((stage) => stage.id === "encoding")?.status).toBe("completed");
    expect(run.stages.find((stage) => stage.id === "media-probe")?.status).toBe("completed");
    expect(run.artifacts.map((artifact) => artifact.artifactId)).toEqual(expect.arrayContaining(["preview", "contact-sheet", "qc", "render-ledger"]));
  });

  it("uses a fixed Node spawn, locks the project, streams safe lines, and completes", async () => {
    const { root, children, spawn, events, manager } = await setup();

    const started = await manager.start("demo-project", "plan-ready");

    expect(started).toMatchObject({
      jobId: "job-1",
      projectId: "demo-project",
      action: "plan-ready",
      status: "running",
    });
    expect(spawn).toHaveBeenCalledWith(
      process.execPath,
      [path.join(root, "scripts/research-video-plan-ready.mjs"), "--project", "demo-project"],
      expect.objectContaining({ cwd: root, shell: false, env: expect.any(Object) }),
    );
    await expect(manager.start("demo-project", "plan-ready")).rejects.toMatchObject({
      code: "JOB_BUSY",
    });

    children[0]!.stdout.write(
      'first line\nOPENROUTER_API_KEY=must-not-leak {"apiKey":"json-secret"} authorization: Bearer bearer-secret cookie=cookie-secret credential=credential-secret session=session-secret private=private-secret',
    );
    children[0]!.stdout.write('\nRV_PROGRESS {"stage":"narration","status":"running","progress":{"completed":1,"total":6},"message":"scene 2","scene":{"sceneId":"scene-2","index":1,"total":6,"title":"Scene 2","status":"running","narrationChars":20,"subtitleCount":1,"sourceClaimIds":["claim-1"],"attempts":1}}\n');
    children[0]!.stdout.write("\n" + "x".repeat(5_000) + "\n");
    children[0]!.stderr.write("warning line\n");
    await writeStatus(root, "demo-project", "awaiting_approval");
    children[0]!.emit("exit", 0, null);
    const completed = await manager.wait("demo-project");

    expect(completed.status).toBe("completed");
    const replay = await events.replay("demo-project");
    expect(replay.map((event) => event.type)).toEqual([
      "run.started",
      "action.started",
      "job.log",
      "job.log",
      "run.progress",
      "asset.progress",
      "job.log",
      "job.log",
      "job.log",
      "run.completed",
      "action.completed",
    ]);
    for (const secret of [
      "must-not-leak",
      "json-secret",
      "bearer-secret",
      "cookie-secret",
      "credential-secret",
      "session-secret",
      "private-secret",
    ]) expect(JSON.stringify(replay)).not.toContain(secret);
    const longLine = replay.find(
      (event) => event.type === "job.log" && String(event.payload.line).startsWith("xxx"),
    );
    expect(String(longLine?.payload.line).length).toBeLessThanOrEqual(4_000);
    expect(
      JSON.parse(
        await readFile(path.join(root, "video-projects/demo-project/job.json"), "utf8"),
      ),
    ).toMatchObject({ status: "completed", exitCode: 0 });
  });

  it("spawns the dedicated image regeneration script for an approved revision", async () => {
    const {root, children, spawn, manager} = await setup("approved");
    await manager.start("demo-project", "regenerate-images");
    expect(spawn).toHaveBeenCalledWith(
      process.execPath,
      [path.join(root, "scripts/research-video-images.mjs"), "--project", "demo-project"],
      expect.objectContaining({cwd: root, shell: false}),
    );
    await writeStatus(root, "demo-project", "assets_ready");
    children[0]!.emit("exit", 0, null);
    await expect(manager.wait("demo-project")).resolves.toMatchObject({status: "completed"});
  });

  it("atomically reserves a project before awaiting project metadata", async () => {
    const { children, spawn, manager } = await setup();
    const results = await Promise.allSettled([
      manager.start("demo-project", "plan-ready"),
      manager.start("demo-project", "plan-ready"),
    ]);
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(results.filter((result) => result.status === "rejected")).toHaveLength(1);
    expect((results.find((result) => result.status === "rejected") as PromiseRejectedResult).reason).toMatchObject({
      code: "JOB_BUSY",
    });
    expect(spawn).toHaveBeenCalledOnce();
    children[0]!.emit("exit", 1, null);
    await manager.wait("demo-project");
  });

  it("turns state refresh failures into a failed job instead of a stuck promise", async () => {
    const { children, manager, projectStore } = await setup("awaiting_approval");
    await manager.start("demo-project", "approve");
    vi.spyOn(projectStore, "get").mockRejectedValueOnce(new Error("state read failed"));
    children[0]!.emit("exit", 0, null);
    await expect(manager.wait("demo-project")).resolves.toMatchObject({ status: "failed" });
  });

  it("marks non-zero exits failed and rejects a false success state", async () => {
    const failedSetup = await setup("awaiting_approval");
    await failedSetup.manager.start("demo-project", "approve");
    failedSetup.children[0]!.emit("exit", 2, null);
    await expect(failedSetup.manager.wait("demo-project")).resolves.toMatchObject({
      status: "failed",
      exitCode: 2,
    });

    await cleanupRoots();
    const wrongStateSetup = await setup("awaiting_approval");
    await wrongStateSetup.manager.start("demo-project", "approve");
    wrongStateSetup.children[0]!.emit("exit", 0, null);
    await expect(wrongStateSetup.manager.wait("demo-project")).resolves.toMatchObject({
      status: "failed",
      exitCode: 0,
    });
  });

  it("aborts only the active child for the requested project", async () => {
    const { children, manager } = await setup();
    await manager.start("demo-project", "plan-ready");

    await expect(manager.abort("other-project")).rejects.toMatchObject({
      code: "JOB_NOT_FOUND",
    });
    await expect(manager.abort("demo-project")).resolves.toMatchObject({ status: "aborted" });
    expect(children[0]!.kill).toHaveBeenCalledWith("SIGTERM");
    children[0]!.emit("exit", null, "SIGTERM");
    await expect(manager.wait("demo-project")).resolves.toMatchObject({ status: "aborted" });
  });

  it("clears an aborted job when kill fails and the child never exits", async () => {
    const { children, manager } = await setup();
    await manager.start("demo-project", "plan-ready");
    children[0]!.kill.mockReturnValue(false);
    await manager.abort("demo-project");
    await expect(manager.wait("demo-project")).resolves.toMatchObject({ status: "aborted" });
  });

  it("recovers a running ledger as interrupted without inferring success", async () => {
    const root = await makeRoot();
    await makeProject(root);
    await writeFile(
      path.join(root, "video-projects/demo-project/job.json"),
      JSON.stringify({
        schemaVersion: 1,
        jobId: "orphan-job",
        projectId: "demo-project",
        action: "plan-ready",
        status: "running",
        startedAt: "2026-07-19T00:00:00.000Z",
      }),
    );
    const events = new EventStore({ root });
    const manager = new JobManager({
      root,
      eventStore: events,
      projectStore: new ProjectStore({ root }),
      spawn: vi.fn<SpawnAdapter>(),
      clock: () => new Date("2026-07-19T03:00:00.000Z"),
    });

    await manager.recover();

    expect(
      JSON.parse(
        await readFile(path.join(root, "video-projects/demo-project/job.json"), "utf8"),
      ),
    ).toMatchObject({ status: "interrupted", finishedAt: "2026-07-19T03:00:00.000Z" });
    await expect(events.replay("demo-project")).resolves.toEqual([
      expect.objectContaining({ type: "job.interrupted", jobId: "orphan-job" }),
    ]);
  });
});
