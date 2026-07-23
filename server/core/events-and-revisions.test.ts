import { describe, expect, it } from "vitest";
import {
  EventSequencer,
  buildApprovedRevisionManifest,
  nextApprovedRevisionProjectId,
  redactSecrets,
} from "./index";

describe("workbench events", () => {
  it("assigns monotonically increasing sequence numbers and redacts secrets", () => {
    const sequencer = new EventSequencer({
      clock: () => new Date("2026-07-19T00:00:00.000Z"),
    });
    const first = sequencer.next({
      projectId: "demo-project",
      source: "job",
      type: "action.started",
      stage: "approved",
      jobId: "job-1",
      payload: {
        action: "assets",
        OPENROUTER_API_KEY: "must-not-leak",
        nested: {
          accessToken: "also-secret",
          authorization: "Bearer hidden",
          cookie: "session=hidden",
          credential: "hidden",
          sessionId: "hidden",
          privateValue: "hidden",
          safe: "visible",
        },
      },
    });
    const second = sequencer.next({
      projectId: "demo-project",
      source: "system",
      type: "action.completed",
      stage: "assets_ready",
      jobId: null,
      payload: { action: "assets" },
    });

    expect(first.seq).toBe(1);
    expect(second.seq).toBe(2);
    expect(JSON.stringify(first)).not.toContain("must-not-leak");
    expect(first).toMatchObject({
      timestamp: "2026-07-19T00:00:00.000Z",
      source: "job",
      stage: "approved",
      jobId: "job-1",
    });
    expect(first.payload).toEqual({
      action: "assets",
      OPENROUTER_API_KEY: "[REDACTED]",
      nested: {
        accessToken: "[REDACTED]",
        authorization: "[REDACTED]",
        cookie: "[REDACTED]",
        credential: "[REDACTED]",
        sessionId: "[REDACTED]",
        privateValue: "[REDACTED]",
        safe: "visible",
      },
    });
    expect(Object.keys(first).sort()).toEqual(
      [
        "schemaVersion",
        "seq",
        "timestamp",
        "projectId",
        "source",
        "type",
        "stage",
        "jobId",
        "payload",
      ].sort(),
    );
  });

  it("redacts recursively without mutating the source value", () => {
    const source = [
      { password: "p", value: 1 },
      { api_key: "k", bearer: "b", safe: "visible" },
    ];
    expect(redactSecrets(source)).toEqual([
      { password: "[REDACTED]", value: 1 },
      {
        api_key: "[REDACTED]",
        bearer: "[REDACTED]",
        safe: "visible",
      },
    ]);
    expect(source[0]!.password).toBe("p");
    expect(source[1]!.bearer).toBe("b");
  });
});

describe("approved project revisions", () => {
  it("allocates a top-level revision project id and an audited copy manifest", () => {
    expect(
      nextApprovedRevisionProjectId("demo-project-r2", [
        "demo-project",
        "demo-project-r2",
        "demo-project-r3",
        "unrelated-project",
      ]),
    ).toBe("demo-project-r4");
    const manifest = buildApprovedRevisionManifest({
      projectId: "demo-project-r2",
      status: "assets_ready",
      existingProjectIds: [
        "demo-project",
        "demo-project-r2",
        "unrelated-project",
      ],
    });
    expect(manifest.targetProjectId).toBe("demo-project-r3");
    expect(manifest.sourceProjectId).toBe("demo-project-r2");
    expect(manifest.targetStatus).toBe("awaiting_approval");
    expect(manifest.copies).toContainEqual({
      source: "brief.json",
      destination: "brief.json",
      recursive: false,
    });
    expect(manifest.copies).toContainEqual({
      source: "source",
      destination: "source",
      recursive: true,
    });
    expect(manifest.copies).toContainEqual({
      source: "public/fonts",
      destination: "public/fonts",
      recursive: true,
    });
    expect(manifest.copies).toContainEqual({
      source: "public/images",
      destination: "public/images",
      recursive: true,
    });
    expect(
      manifest.copies.some(({ source }) => /audio|outputs|qc/i.test(source)),
    ).toBe(false);
    expect(
      manifest.copies.every(
        ({ source, destination }) =>
          !source.includes("..") && !destination.includes(".."),
      ),
    ).toBe(true);
  });

  it("rejects non-approved states and unsafe existing revision names", () => {
    expect(() =>
      buildApprovedRevisionManifest({
        projectId: "demo-project",
        status: "awaiting_approval",
        existingProjectIds: [],
      }),
    ).toThrow(/approved/i);
    expect(() =>
      nextApprovedRevisionProjectId("demo-project", ["../escape"]),
    ).toThrow(/revision project/i);
  });

  it.each([
    "approved",
    "assets_ready",
    "preview_ready",
    "qc_passed",
    "final_ready",
  ] as const)("allows a revision from %s", (status) => {
    expect(
      buildApprovedRevisionManifest({
        projectId: "demo-project",
        status,
        existingProjectIds: ["demo-project"],
      }).targetProjectId,
    ).toBe("demo-project-r2");
  });

  it("continues a revision family from r10 to r11", () => {
    expect(
      nextApprovedRevisionProjectId("demo-project-r10", [
        "demo-project",
        "demo-project-r9",
        "demo-project-r10",
      ]),
    ).toBe("demo-project-r11");
  });
});
