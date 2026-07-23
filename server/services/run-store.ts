import { constants } from "node:fs";
import { copyFile, mkdir, readFile, readdir, rename, rm, stat, writeFile } from "node:fs/promises";
import {createHash} from "node:crypto";
import path from "node:path";
import { runRecordSchema, type RunKind, type RunRecord, type WorkbenchAction } from "../../shared";
import { validateProjectId } from "../core";

const terminalStatuses = new Set(["completed", "failed", "aborted", "interrupted"]);
const runIdPattern = /^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/u;
const sharedLocks = new Map<string, Promise<void>>();

const validateRunId = (runId: string) => {
  if (!runIdPattern.test(runId)) throw new TypeError("Invalid run id.");
  return runId;
};

export class RunStore {
  public constructor(private readonly options: { root: string; clock?: () => Date }) {}

  private now() { return (this.options.clock?.() ?? new Date()).toISOString(); }
  private projectDirectory(projectId: string) { return path.join(this.options.root, "video-projects", validateProjectId(projectId)); }
  private runDirectory(projectId: string, runId: string) { return path.join(this.projectDirectory(projectId), "runs", validateRunId(runId)); }
  private runPath(projectId: string, runId: string) { return path.join(this.runDirectory(projectId, runId), "run.json"); }

  private async withLock<T>(key: string, operation: () => Promise<T>): Promise<T> {
    const lockKey = `${path.resolve(this.options.root)}/${key}`;
    const previous = sharedLocks.get(lockKey) ?? Promise.resolve();
    let release: () => void = () => undefined;
    const current = new Promise<void>((resolve) => { release = resolve; });
    const tail = previous.then(() => current);
    sharedLocks.set(lockKey, tail);
    await previous;
    try { return await operation(); }
    finally { release(); if (sharedLocks.get(lockKey) === tail) sharedLocks.delete(lockKey); }
  }

  private async write(record: RunRecord) {
    const parsed = runRecordSchema.parse(record);
    const filePath = this.runPath(parsed.projectId, parsed.runId);
    await mkdir(path.dirname(filePath), { recursive: true });
    const temporary = `${filePath}.tmp-${crypto.randomUUID()}`;
    try { await writeFile(temporary, `${JSON.stringify(parsed, null, 2)}\n`); await rename(temporary, filePath); }
    finally { await rm(temporary, { force: true }); }
    return parsed;
  }

  public async create(input: { runId: string; projectId: string; kind: RunKind; inputHash: string | null; model?: string; recoveryAction?: WorkbenchAction }) {
    const now = this.now();
    return this.withLock(`${input.projectId}/${input.runId}`, async () => this.write({
      schemaVersion: 1, runId: validateRunId(input.runId), projectId: validateProjectId(input.projectId), kind: input.kind,
      status: "running", startedAt: now, updatedAt: now, inputHash: input.inputHash,
      ...(input.model ? { model: input.model } : {}), stages: [], artifacts: [], retries: 0,
      ...(input.recoveryAction ? { recoveryAction: input.recoveryAction } : {}),
    }));
  }

  public async get(projectId: string, runId: string): Promise<RunRecord> {
    return runRecordSchema.parse(JSON.parse(await readFile(this.runPath(projectId, runId), "utf8")));
  }

  public async update(projectId: string, runId: string, patch: Partial<Omit<RunRecord, "schemaVersion" | "runId" | "projectId" | "kind" | "startedAt" | "inputHash">>) {
    const key = `${projectId}/${runId}`;
    return this.withLock(key, async () => {
      const current = await this.get(projectId, runId);
      if (terminalStatuses.has(current.status)) throw new Error("Completed run records are immutable.");
      const now = this.now();
      return this.write({ ...current, ...patch, updatedAt: now, ...(patch.status && terminalStatuses.has(patch.status) ? { completedAt: now } : {}) });
    });
  }

  public async list(projectId: string, options: { limit?: number; cursor?: string } = {}) {
    const limit = Math.min(100, Math.max(1, options.limit ?? 20));
    const runsDirectory = path.join(this.projectDirectory(projectId), "runs");
    let entries;
    try { entries = await readdir(runsDirectory, { withFileTypes: true }); }
    catch (error) { if ((error as NodeJS.ErrnoException).code === "ENOENT") return { runs: [], nextCursor: null }; throw error; }
    const records = (await Promise.all(entries.filter((entry) => entry.isDirectory()).map((entry) => this.get(projectId, entry.name).catch(() => null))))
      .filter((record): record is RunRecord => record !== null)
      .sort((left, right) => right.startedAt.localeCompare(left.startedAt));
    const start = options.cursor ? Math.max(0, records.findIndex((record) => record.runId === options.cursor) + 1) : 0;
    const runs = records.slice(start, start + limit);
    return { runs, nextCursor: records[start + limit]?.runId ?? null };
  }

  public async recover() {
    const projectsDirectory = path.join(this.options.root, "video-projects");
    let projects;
    try { projects = await readdir(projectsDirectory, { withFileTypes: true }); }
    catch { return []; }
    const recovered: RunRecord[] = [];
    for (const project of projects.filter((entry) => entry.isDirectory() && !entry.name.startsWith("."))) {
      const { runs } = await this.list(project.name, { limit: 100 });
      for (const run of runs.filter((item) => !terminalStatuses.has(item.status))) {
        const key = `${project.name}/${run.runId}`;
        const interrupted = await this.withLock(key, async () => {
          const current = await this.get(project.name, run.runId);
          if (terminalStatuses.has(current.status)) return null;
          const now = this.now();
          return this.write({
            ...current,
            status: "interrupted",
            updatedAt: now,
            completedAt: now,
            error: {
              code: "WORKBENCH_RESTARTED",
              message: "服务重启时任务仍在运行。",
              stage: current.currentStage,
              at: now,
            },
          });
        });
        if (interrupted) recovered.push(interrupted);
      }
    }
    return recovered;
  }

  public async snapshotArtifact(projectId: string, runId: string, input: { artifactId: string; label: string; kind: RunRecord["artifacts"][number]["kind"]; sourcePath: string; fileName: string }) {
    if (!/^[a-z0-9][a-z0-9-]{0,63}$/u.test(input.artifactId) || !/^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/u.test(input.fileName)) throw new TypeError("Invalid run artifact.");
    const destination = path.join(this.runDirectory(projectId, runId), "artifacts", input.fileName);
    await mkdir(path.dirname(destination), { recursive: true });
    try { await copyFile(input.sourcePath, destination, constants.COPYFILE_FICLONE); }
    catch { await copyFile(input.sourcePath, destination); }
    const info = await stat(destination);
    const artifact = { artifactId: input.artifactId, label: input.label, kind: input.kind, file: input.fileName, bytes: info.size, available: true } as const;
    await this.update(projectId, runId, { artifacts: [...(await this.get(projectId, runId)).artifacts.filter((item) => item.artifactId !== input.artifactId), artifact] });
    return artifact;
  }

  public async snapshotJsonArtifact(projectId: string, runId: string, input: {
    artifactId: string;
    label: string;
    fileName: string;
    value: unknown;
  }) {
    if (!/^[a-z0-9][a-z0-9-]{0,63}$/u.test(input.artifactId) || !/^[A-Za-z0-9][A-Za-z0-9._-]{0,127}\.json$/u.test(input.fileName)) {
      throw new TypeError("Invalid run artifact.");
    }
    const destination = path.join(this.runDirectory(projectId, runId), "artifacts", input.fileName);
    const contents = `${JSON.stringify(input.value, null, 2)}\n`;
    const temporary = `${destination}.tmp-${crypto.randomUUID()}`;
    await mkdir(path.dirname(destination), {recursive: true});
    try {
      await writeFile(temporary, contents, "utf8");
      await rename(temporary, destination);
    } finally {
      await rm(temporary, {force: true});
    }
    const artifact = {
      artifactId: input.artifactId,
      label: input.label,
      kind: "report" as const,
      file: input.fileName,
      sha256: createHash("sha256").update(contents).digest("hex"),
      bytes: Buffer.byteLength(contents),
      available: true,
    };
    const run = await this.get(projectId, runId);
    await this.update(projectId, runId, {
      artifacts: [...run.artifacts.filter((item) => item.artifactId !== input.artifactId), artifact],
    });
    return artifact;
  }

  public async snapshotPlanning(projectId: string, runId: string) {
    const projectDirectory = this.projectDirectory(projectId);
    const files = ["planning-bundle.json", "brief.json", "claims.json", "storyboard.json", "narration.txt", "image-prompts.json", "subtitles.json", "timeline.json", "render-props.json", "shot-list.csv"];
    const destinationDirectory = path.join(this.runDirectory(projectId, runId), "artifacts", "planning");
    await mkdir(destinationDirectory, { recursive: true });
    await Promise.all(files.map(async (file) => {
      const source = path.join(projectDirectory, file);
      const destination = path.join(destinationDirectory, file);
      try { await copyFile(source, destination, constants.COPYFILE_FICLONE); }
      catch { await copyFile(source, destination); }
    }));
    const artifact = { artifactId: "planning", label: "策划快照", kind: "planning" as const, file: "planning/planning-bundle.json", available: true };
    const run = await this.get(projectId, runId);
    await this.update(projectId, runId, { artifacts: [...run.artifacts.filter((item) => item.artifactId !== "planning"), artifact] });
    return artifact;
  }

  public async resolveArtifact(projectId: string, runId: string, artifactId: string) {
    if (!/^[a-z0-9][a-z0-9-]{0,63}$/u.test(artifactId)) throw new TypeError("Invalid artifact id.");
    const run = await this.get(projectId, runId);
    const artifact = run.artifacts.find((item) => item.artifactId === artifactId);
    if (!artifact?.available || !artifact.file) throw Object.assign(new Error("Run artifact not found."), { code: "ENOENT" });
    return { run, artifact, filePath: path.join(this.runDirectory(projectId, runId), "artifacts", artifact.file) };
  }
}
