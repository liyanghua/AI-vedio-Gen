import {
  workbenchEventSchema,
  type WorkbenchEvent,
  type WorkbenchEvent as ParsedWorkbenchEvent,
} from "../../shared";

const secretKey =
  /key|token|secret|password|authorization|cookie|credential|session|bearer|private/iu;

export const redactSecrets = (
  value: unknown,
  ancestors = new Set<object>(),
): unknown => {
  if (value === null || typeof value !== "object") return value;
  if (ancestors.has(value)) return "[REDACTED]";
  ancestors.add(value);
  try {
    if (Array.isArray(value)) {
      return value.map((item) => redactSecrets(item, ancestors));
    }
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [
        key,
        secretKey.test(key) ? "[REDACTED]" : redactSecrets(item, ancestors),
      ]),
    );
  } finally {
    ancestors.delete(value);
  }
};

interface EventSequencerOptions {
  clock?: () => Date;
  startSeq?: number;
}

type EventInput = Pick<
  WorkbenchEvent,
  "projectId" | "source" | "type" | "stage" | "jobId"
> & {
  payload: Record<string, unknown>;
};

export class EventSequencer {
  private readonly clock: () => Date;
  private seq: number;

  public constructor(options: EventSequencerOptions = {}) {
    this.clock = options.clock ?? (() => new Date());
    this.seq = options.startSeq ?? 0;
  }

  public next(input: EventInput): ParsedWorkbenchEvent {
    const event = {
      schemaVersion: 1 as const,
      seq: ++this.seq,
      timestamp: this.clock().toISOString(),
      projectId: input.projectId,
      source: input.source,
      type: input.type,
      stage: input.stage,
      jobId: input.jobId,
      payload: redactSecrets(input.payload),
    };
    return workbenchEventSchema.parse(event);
  }
}
