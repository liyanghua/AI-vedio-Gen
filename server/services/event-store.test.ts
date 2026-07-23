import { mkdtemp, mkdir, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { EventStore } from "./event-store";

const roots: string[] = [];

const makeRoot = async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "workbench-events-"));
  roots.push(root);
  await mkdir(path.join(root, "video-projects/demo-project"), { recursive: true });
  return root;
};

afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true })));
});

describe("EventStore", () => {
  it("persists redacted events and restores the next sequence from disk", async () => {
    const root = await makeRoot();
    const firstStore = new EventStore({
      root,
      clock: () => new Date("2026-07-19T00:00:00.000Z"),
    });
    const first = await firstStore.append("demo-project", {
      source: "api",
      type: "bundle.updated",
      stage: "ingested",
      jobId: null,
      payload: { apiKey: "must-not-leak", nested: { safe: "visible" } },
    });

    const restoredStore = new EventStore({ root });
    const second = await restoredStore.append("demo-project", {
      source: "agent",
      type: "planning.proposed",
      stage: "ingested",
      jobId: null,
      payload: { bundleHash: "a".repeat(64) },
    });

    expect(first.seq).toBe(1);
    expect(first.payload).toEqual({ apiKey: "[REDACTED]", nested: { safe: "visible" } });
    expect(second.seq).toBe(2);
    const ledger = await readFile(
      path.join(root, "video-projects/demo-project/events.jsonl"),
      "utf8",
    );
    expect(ledger).not.toContain("must-not-leak");
    expect(ledger.trim().split("\n")).toHaveLength(2);
  });

  it("replays only events after Last-Event-ID and cleans up subscriptions", async () => {
    const root = await makeRoot();
    const store = new EventStore({ root });
    await store.append("demo-project", {
      source: "api",
      type: "project.created",
      stage: "ingested",
      jobId: null,
      payload: {},
    });
    const listener = vi.fn();
    const unsubscribe = store.subscribe("demo-project", listener);
    const second = await store.append("demo-project", {
      source: "system",
      type: "bundle.updated",
      stage: "ingested",
      jobId: null,
      payload: {},
    });

    await expect(store.replay("demo-project", 1)).resolves.toEqual([second]);
    expect(listener).toHaveBeenCalledOnce();
    unsubscribe();
    await store.append("demo-project", {
      source: "system",
      type: "bundle.updated",
      stage: "ingested",
      jobId: null,
      payload: {},
    });
    expect(listener).toHaveBeenCalledOnce();
  });
});
