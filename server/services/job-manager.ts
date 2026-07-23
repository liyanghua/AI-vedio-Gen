import { spawn as nodeSpawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { EventEmitter } from "node:events";
import { readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import type { Readable } from "node:stream";
import { assetProgressPayloadSchema, renderProgressPayloadSchema, type WorkbenchAction } from "../../shared";
import { applyActionTransition, validateProjectId } from "../core";
import type { EventStore } from "./event-store";
import type { ProjectStore } from "./project-store";
import { RunStore } from "./run-store";

export interface ChildProcessAdapter extends EventEmitter {
  stdout: Readable | null;
  stderr: Readable | null;
  kill(signal?: NodeJS.Signals): boolean;
}

export type SpawnAdapter = (
  command: string,
  args: readonly string[],
  options: {
    cwd: string;
    env: NodeJS.ProcessEnv;
    shell: false;
  },
) => ChildProcessAdapter;

export type JobStatus =
  | "running"
  | "completed"
  | "failed"
  | "interrupted"
  | "aborted";

export interface JobRecord {
  schemaVersion: 1;
  jobId: string;
  projectId: string;
  action: WorkbenchAction;
  status: JobStatus;
  startedAt: string;
  finishedAt?: string;
  exitCode?: number | null;
  signal?: string | null;
  error?: string;
}

export class JobManagerError extends Error {
  public constructor(
    public readonly code: "JOB_BUSY" | "JOB_NOT_FOUND",
    message: string,
  ) {
    super(message);
    this.name = "JobManagerError";
  }
}

interface JobManagerOptions {
  root: string;
  eventStore: EventStore;
  projectStore: ProjectStore;
  runStore?: RunStore;
  spawn?: SpawnAdapter;
  idFactory?: () => string;
  clock?: () => Date;
}

interface ActiveJob {
  record: JobRecord;
  child: ChildProcessAdapter;
  targetStatus: string;
  completion: Promise<JobRecord>;
  resolve: (record: JobRecord) => void;
  aborted: boolean;
}

const actionCommands: Record<WorkbenchAction, { script: string; flags: readonly string[] }> = {
  "plan-ready": { script: "research-video-plan-ready.mjs", flags: [] },
  approve: { script: "research-video-approve.mjs", flags: [] },
  "approve-preview": { script: "research-video-approve-preview.mjs", flags: [] },
  assets: { script: "research-video-assets.mjs", flags: [] },
  "regenerate-images": {script: "research-video-images.mjs", flags: []},
  preview: { script: "research-video-render.mjs", flags: ["--preview"] },
  final: { script: "research-video-render.mjs", flags: ["--final"] },
};

const redactLogLine = (line: string): string =>
  line
    .replace(
      /(["']?(?:api[_-]?key|token|secret|password|authorization|cookie|credential|session|private|bearer)["']?\s*[:=]\s*)(?:bearer\s+)?(?:"[^"]*"|'[^']*'|\S+)/giu,
      "$1[REDACTED]",
    )
    .replace(/(bearer\s+)\S+/giu, "$1[REDACTED]")
    .slice(0, 4_000);

const PROGRESS_PREFIX = "RV_PROGRESS ";
const RENDER_PROGRESS_PREFIX = "RV_RUN_PROGRESS ";

const parseAssetProgress = (line: string) => {
  if (!line.startsWith(PROGRESS_PREFIX)) return null;
  try {
    const parsed = assetProgressPayloadSchema.safeParse(
      JSON.parse(line.slice(PROGRESS_PREFIX.length)),
    );
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
};

const parseRenderProgress = (line: string) => {
  if (!line.startsWith(RENDER_PROGRESS_PREFIX)) return null;
  try {
    const parsed = renderProgressPayloadSchema.safeParse(JSON.parse(line.slice(RENDER_PROGRESS_PREFIX.length)));
    return parsed.success ? parsed.data : null;
  } catch { return null; }
};

const readLedger = async (filePath: string): Promise<JobRecord | null> => {
  try {
    return JSON.parse(await readFile(filePath, "utf8")) as JobRecord;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
};

export class JobManager {
  private readonly spawn: SpawnAdapter;
  private readonly clock: () => Date;
  private readonly idFactory: () => string;
  private readonly active = new Map<string, ActiveJob>();
  private readonly reservations = new Set<string>();
  private readonly latest = new Map<string, JobRecord>();
  private readonly recovery: Promise<void>;
  private readonly runStore: RunStore;

  public constructor(private readonly options: JobManagerOptions) {
    this.spawn =
      options.spawn ??
      ((command, args, spawnOptions) =>
        nodeSpawn(command, [...args], spawnOptions) as ChildProcessAdapter);
    this.clock = options.clock ?? (() => new Date());
    this.idFactory = options.idFactory ?? randomUUID;
    this.runStore = options.runStore ?? new RunStore({ root: options.root, clock: this.clock });
    this.recovery = Promise.all([this.recoverLedgers(), this.runStore.recover()]).then(() => undefined);
  }

  private ledgerPath(projectId: string): string {
    return path.join(this.options.root, "video-projects", projectId, "job.json");
  }

  private async writeLedger(record: JobRecord): Promise<void> {
    const filePath = this.ledgerPath(record.projectId);
    const temporary = `${filePath}.tmp-${randomUUID()}`;
    try {
      await writeFile(temporary, `${JSON.stringify(record, null, 2)}\n`);
      await rename(temporary, filePath);
    } finally {
      await rm(temporary, { force: true });
    }
    this.latest.set(record.projectId, { ...record });
  }

  private async recoverLedgers(): Promise<void> {
    let entries;
    try {
      entries = await readdir(path.join(this.options.root, "video-projects"), {
        withFileTypes: true,
      });
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return;
      throw error;
    }
    for (const entry of entries) {
      if (!entry.isDirectory() || entry.name.startsWith(".")) continue;
      const record = await readLedger(this.ledgerPath(entry.name));
      if (!record) continue;
      if (record.status !== "running") {
        this.latest.set(entry.name, record);
        continue;
      }
      const interrupted: JobRecord = {
        ...record,
        status: "interrupted",
        finishedAt: this.clock().toISOString(),
        error: "Workbench restarted while the job was running.",
      };
      await this.writeLedger(interrupted);
      let stage = null;
      try {
        stage = (await this.options.projectStore.get(entry.name)).summary.status;
      } catch {
        // The ledger remains interrupted even when project metadata is damaged.
      }
      await this.options.eventStore.append(entry.name, {
        source: "system",
        type: "job.interrupted",
        stage,
        jobId: record.jobId,
        payload: { action: record.action },
      });
    }
  }

  public async recover(): Promise<void> {
    await this.recovery;
  }

  public async start(projectId: string, action: WorkbenchAction): Promise<JobRecord> {
    await this.recovery;
    const id = validateProjectId(projectId);
    if (this.active.has(id) || this.reservations.has(id)) {
      throw new JobManagerError("JOB_BUSY", `Project ${id} already has an active job.`);
    }
    this.reservations.add(id);
    try {
      return await this.startReserved(id, action);
    } finally {
      this.reservations.delete(id);
    }
  }

  private async startReserved(id: string, action: WorkbenchAction): Promise<JobRecord> {
    const project = await this.options.projectStore.get(id);
    const transition = applyActionTransition(project.summary.status, action);
    const record: JobRecord = {
      schemaVersion: 1,
      jobId: this.idFactory(),
      projectId: id,
      action,
      status: "running",
      startedAt: this.clock().toISOString(),
    };
    await this.writeLedger(record);
    await this.runStore.create({
      runId: record.jobId,
      projectId: id,
      kind: action,
      inputHash: project.summary.bundleHash,
      recoveryAction: action,
    });
    await this.options.eventStore.append(id, {
      source: "job",
      type: "run.started",
      stage: project.summary.status,
      jobId: record.jobId,
      payload: { runId: record.jobId, kind: action },
    });
    await this.options.eventStore.append(id, {
      source: "job",
      type: "action.started",
      stage: project.summary.status,
      jobId: record.jobId,
      payload: { action },
    });

    const command = actionCommands[action];
    const args = [
      path.join(this.options.root, "scripts", command.script),
      ...command.flags,
      "--project",
      id,
    ];
    let child: ChildProcessAdapter;
    try {
      child = this.spawn(process.execPath, args, {
        cwd: this.options.root,
        env: { ...process.env },
        shell: false,
      });
    } catch (error) {
      const failed: JobRecord = {
        ...record,
        status: "failed",
        finishedAt: this.clock().toISOString(),
        error: error instanceof Error ? error.message : String(error),
      };
      await this.writeLedger(failed);
      await this.runStore.update(id, record.jobId, {
        status: "failed",
        error: { code: "SPAWN_FAILED", message: failed.error ?? "Job failed to start.", at: this.clock().toISOString() },
      });
      await this.options.eventStore.append(id, {
        source: "job",
        type: "action.failed",
        stage: project.summary.status,
        jobId: record.jobId,
        payload: { action, error: failed.error },
      });
      return failed;
    }

    let resolve: (record: JobRecord) => void = (record) => {
      void record;
    };
    const completion = new Promise<JobRecord>((done) => {
      resolve = done;
    });
    const active: ActiveJob = {
      record,
      child,
      targetStatus: transition.status,
      completion,
      resolve,
      aborted: false,
    };
    this.active.set(id, active);

    let logTail = Promise.resolve();
    const consume = (stream: Readable | null, streamName: "stdout" | "stderr") => {
      let remainder = "";
      stream?.setEncoding("utf8");
      stream?.on("data", (chunk: string) => {
        const lines = `${remainder}${chunk}`.split(/\r?\n/u);
        remainder = lines.pop() ?? "";
        for (const line of lines) {
          logTail = logTail.then(async () => {
            const progress = parseAssetProgress(line);
            const renderProgress = parseRenderProgress(line);
            if (progress) {
              const percent = progress.progress.total === 0 ? 0 : Math.min(100, progress.progress.completed / progress.progress.total * 100);
              const run = await this.runStore.get(id, record.jobId);
              const started = run.stages.find((item) => item.id === progress.stage)?.startedAt ?? this.clock().toISOString();
              const stageEntry = {
                id: progress.stage,
                label: progress.stage,
                status: progress.status === "failed" ? "failed" as const : progress.status === "completed" ? "completed" as const : "running" as const,
                startedAt: started,
                ...(progress.status === "completed" ? { completedAt: this.clock().toISOString() } : {}),
                message: progress.message,
              };
              await this.runStore.update(id, record.jobId, {
                currentStage: progress.stage,
                progress: { completed: progress.progress.completed, total: Math.max(1, progress.progress.total), unit: "scenes", percent, elapsedMs: Math.max(0, this.clock().getTime() - new Date(run.startedAt).getTime()) },
                stages: [...run.stages.filter((item) => item.id !== progress.stage), stageEntry],
              });
              await this.options.eventStore.append(id, {
                source: "job", type: "run.progress", stage: project.summary.status, jobId: record.jobId,
                payload: { runId: record.jobId, kind: action, stage: progress.stage, percent, ...progress.progress },
              });
            }
            if (renderProgress) {
              const run = await this.runStore.get(id, record.jobId);
              const now = this.clock().toISOString();
              const existing = run.stages.find((item) => item.id === renderProgress.stage);
              const stageCompleted = renderProgress.completed >= renderProgress.total;
              const stages = run.stages.map((stage) =>
                stage.status === "running" && stage.id !== renderProgress.stage
                  ? {...stage, status: "completed" as const, completedAt: now}
                  : stage,
              );
              await this.runStore.update(id, record.jobId, {
                currentStage: renderProgress.stage,
                progress: {
                  completed: renderProgress.completed,
                  total: renderProgress.total,
                  unit: renderProgress.unit,
                  percent: Math.max(run.progress?.percent ?? 0, renderProgress.percent),
                  elapsedMs: renderProgress.elapsedMs,
                  ...(renderProgress.estimatedRemainingMs === undefined ? {} : {estimatedRemainingMs: renderProgress.estimatedRemainingMs}),
                },
                stages: [...stages.filter((item) => item.id !== renderProgress.stage), {
                  id: renderProgress.stage,
                  label: renderProgress.stage,
                  status: stageCompleted ? "completed" : "running",
                  startedAt: existing?.startedAt ?? now,
                  ...(stageCompleted ? {completedAt: now} : {}),
                }],
              });
              await this.options.eventStore.append(id, {
                source: "job", type: "run.progress", stage: project.summary.status, jobId: record.jobId,
                payload: { runId: record.jobId, kind: action, ...renderProgress },
              });
            }
            if (!renderProgress) {
              await this.options.eventStore.append(id, {
                source: "job",
                type: progress ? "asset.progress" : "job.log",
                stage: project.summary.status,
                jobId: record.jobId,
                payload: progress ?? { stream: streamName, line: redactLogLine(line) },
              });
            }
          });
        }
      });
      return () => {
        if (remainder.length === 0) return;
        const line = remainder;
        remainder = "";
        logTail = logTail.then(async () => {
          await this.options.eventStore.append(id, {
            source: "job",
            type: "job.log",
            stage: project.summary.status,
            jobId: record.jobId,
            payload: { stream: streamName, line: redactLogLine(line) },
          });
        });
      };
    };
    const flushStdout = consume(child.stdout, "stdout");
    const flushStderr = consume(child.stderr, "stderr");
    let finalized = false;
    const finalize = async (exitCode: number | null, signal: string | null, error?: Error) => {
      if (finalized) return;
      finalized = true;
      let next: JobRecord = {
        ...active.record,
        status: "failed",
        finishedAt: this.clock().toISOString(),
        exitCode,
        signal,
        error: error?.message ?? "Job finalization failed.",
      };
      let stage = project.summary.status;
      try {
        flushStdout();
        flushStderr();
        await logTail;
        let failure = error?.message;
        if (active.aborted) {
          next = {
            ...active.record,
            status: "aborted",
            finishedAt: active.record.finishedAt ?? this.clock().toISOString(),
            exitCode,
            signal,
          };
        } else {
          if (exitCode === 0 && !failure) {
            const refreshed = await this.options.projectStore.get(id);
            stage = refreshed.summary.status;
            if (stage !== active.targetStatus) {
              failure = `Action ${action} exited successfully but project state is ${stage}, expected ${active.targetStatus}.`;
            }
          }
          next = failure || exitCode !== 0
            ? {
                ...active.record,
                status: "failed",
                finishedAt: this.clock().toISOString(),
                exitCode,
                signal,
                error: failure ?? `Action ${action} exited with code ${exitCode}.`,
              }
            : {
                ...active.record,
                status: "completed",
                finishedAt: this.clock().toISOString(),
                exitCode: 0,
                signal,
              };
        }
      } catch (finalizeError) {
        next = {
          ...active.record,
          status: "failed",
          finishedAt: this.clock().toISOString(),
          exitCode,
          signal,
          error: finalizeError instanceof Error ? finalizeError.message : String(finalizeError),
        };
      }
      active.record = next;
      try {
        await this.writeLedger(next);
      } catch {
        // Resolve the in-memory job even when the ledger filesystem is unavailable.
      }
      try {
        if (next.status === "completed" && (action === "preview" || action === "final")) {
          const outputs = path.join(this.options.root, "video-projects", id, "outputs");
          const mediaName = action === "preview" ? "preview.mp4" : "final-1080p.mp4";
          await this.runStore.snapshotArtifact(id, record.jobId, {artifactId: action, label: action === "preview" ? "预览" : "正式成片", kind: "video", sourcePath: path.join(outputs, mediaName), fileName: mediaName});
          await this.runStore.snapshotArtifact(id, record.jobId, {artifactId: "contact-sheet", label: "联系表", kind: "image", sourcePath: path.join(outputs, "contact-sheet.jpg"), fileName: "contact-sheet.jpg"});
          await this.runStore.snapshotArtifact(id, record.jobId, {artifactId: "qc", label: "QC", kind: "report", sourcePath: path.join(outputs, "qc.md"), fileName: "qc.md"});
          await this.runStore.snapshotArtifact(id, record.jobId, {artifactId: "render-ledger", label: "渲染台账", kind: "report", sourcePath: path.join(outputs, "render-ledger.json"), fileName: "render-ledger.json"});
        }
        const runStatus = next.status === "completed" ? "completed" : active.aborted ? "aborted" : "failed";
        await this.runStore.update(id, record.jobId, {
          status: runStatus,
          ...(next.error ? { error: { code: "JOB_FAILED", message: next.error, at: this.clock().toISOString() } } : {}),
        });
        await this.options.eventStore.append(id, {
          source: "job",
          type: runStatus === "completed" ? "run.completed" : runStatus === "aborted" ? "run.aborted" : "run.failed",
          stage,
          jobId: record.jobId,
          payload: { runId: record.jobId, kind: action, ...(next.error ? { error: next.error } : {}) },
        });
      } catch {
        // The legacy job result remains authoritative if run persistence fails.
      }
      if (!active.aborted || next.status === "failed") {
        try {
          await this.options.eventStore.append(id, {
            source: "job",
            type: next.status === "completed" ? "action.completed" : "action.failed",
            stage,
            jobId: record.jobId,
            payload: { action, ...(next.error ? { error: next.error } : {}) },
          });
        } catch {
          // Event persistence cannot keep a completed child promise pending.
        }
      }
      this.active.delete(id);
      active.resolve(next);
    };
    child.once("exit", (code: number | null, signal: string | null) => {
      void finalize(code, signal).catch(() => undefined);
    });
    child.once("error", (error: Error) => {
      void finalize(null, null, error).catch(() => undefined);
    });
    return { ...record };
  }

  public async abort(projectId: string): Promise<JobRecord> {
    await this.recovery;
    const id = validateProjectId(projectId);
    const active = this.active.get(id);
    if (!active) {
      throw new JobManagerError("JOB_NOT_FOUND", `Project ${id} has no active job.`);
    }
    active.aborted = true;
    active.record = {
      ...active.record,
      status: "aborted",
      finishedAt: this.clock().toISOString(),
    };
    await this.writeLedger(active.record);
    try { await this.runStore.update(id, active.record.jobId, { status: "stopping" }); } catch { /* Preserve abort behavior. */ }
    const killed = active.child.kill("SIGTERM");
    if (!killed) {
      active.child.emit("exit", null, "SIGTERM");
    }
    return { ...active.record };
  }

  public async wait(projectId: string): Promise<JobRecord> {
    await this.recovery;
    const id = validateProjectId(projectId);
    const active = this.active.get(id);
    if (active) return active.completion;
    const latest = this.latest.get(id) ?? (await readLedger(this.ledgerPath(id)));
    if (!latest) {
      throw new JobManagerError("JOB_NOT_FOUND", `Project ${id} has no job ledger.`);
    }
    return latest;
  }
}
