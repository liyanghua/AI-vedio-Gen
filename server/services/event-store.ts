import { appendFile, readFile, stat } from "node:fs/promises";
import path from "node:path";
import { workbenchEventSchema, type WorkbenchEvent } from "../../shared";
import { EventSequencer, validateProjectId } from "../core";

type EventInput = Pick<
  WorkbenchEvent,
  "source" | "type" | "stage" | "jobId"
> & {
  payload: Record<string, unknown>;
};

interface EventStoreOptions {
  root: string;
  clock?: () => Date;
}

type EventListener = (event: WorkbenchEvent) => void;

export class EventStore {
  private readonly projectsDirectory: string;
  private readonly sequences = new Map<string, number>();
  private readonly lockTails = new Map<string, Promise<void>>();
  private readonly listeners = new Map<string, Set<EventListener>>();

  public constructor(private readonly options: EventStoreOptions) {
    this.projectsDirectory = path.join(options.root, "video-projects");
  }

  private projectDirectory(projectId: string): string {
    return path.join(this.projectsDirectory, validateProjectId(projectId));
  }

  private ledgerPath(projectId: string): string {
    return path.join(this.projectDirectory(projectId), "events.jsonl");
  }

  private async assertProject(projectId: string): Promise<void> {
    const info = await stat(this.projectDirectory(projectId));
    if (!info.isDirectory()) throw new Error(`Project not found: ${projectId}.`);
  }

  private async readEvents(projectId: string): Promise<WorkbenchEvent[]> {
    await this.assertProject(projectId);
    let contents: string;
    try {
      contents = await readFile(this.ledgerPath(projectId), "utf8");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
      throw error;
    }
    return contents
      .split("\n")
      .filter((line) => line.trim().length > 0)
      .map((line) => workbenchEventSchema.parse(JSON.parse(line)));
  }

  private async currentSequence(projectId: string): Promise<number> {
    const cached = this.sequences.get(projectId);
    if (cached !== undefined) return cached;
    const events = await this.readEvents(projectId);
    const sequence = events.at(-1)?.seq ?? 0;
    this.sequences.set(projectId, sequence);
    return sequence;
  }

  private async withLock<T>(projectId: string, operation: () => Promise<T>): Promise<T> {
    const previous = this.lockTails.get(projectId) ?? Promise.resolve();
    let release: () => void = () => undefined;
    const current = new Promise<void>((resolve) => {
      release = resolve;
    });
    const tail = previous.then(() => current);
    this.lockTails.set(projectId, tail);
    await previous;
    try {
      return await operation();
    } finally {
      release();
      if (this.lockTails.get(projectId) === tail) this.lockTails.delete(projectId);
    }
  }

  public async append(projectId: string, input: EventInput): Promise<WorkbenchEvent> {
    const id = validateProjectId(projectId);
    return this.withLock(id, async () => {
      const startSeq = await this.currentSequence(id);
      const event = new EventSequencer({
        startSeq,
        clock: this.options.clock,
      }).next({ projectId: id, ...input });
      await appendFile(this.ledgerPath(id), `${JSON.stringify(event)}\n`, {
        encoding: "utf8",
        flag: "a",
      });
      this.sequences.set(id, event.seq);
      for (const listener of this.listeners.get(id) ?? []) listener(event);
      return event;
    });
  }

  public async replay(projectId: string, afterSequence = 0): Promise<WorkbenchEvent[]> {
    if (!Number.isSafeInteger(afterSequence) || afterSequence < 0) {
      throw new TypeError("Last-Event-ID must be a non-negative integer.");
    }
    return (await this.readEvents(validateProjectId(projectId))).filter(
      (event) => event.seq > afterSequence,
    );
  }

  public subscribe(projectId: string, listener: EventListener): () => void {
    const id = validateProjectId(projectId);
    const projectListeners = this.listeners.get(id) ?? new Set<EventListener>();
    projectListeners.add(listener);
    this.listeners.set(id, projectListeners);
    return () => {
      projectListeners.delete(listener);
      if (projectListeners.size === 0) this.listeners.delete(id);
    };
  }
}
