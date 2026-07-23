// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { api, formatImageRegenerationError } from "./api";

afterEach(() => vi.unstubAllGlobals());

describe("workbench API client", () => {
  it("identifies the failed image-regeneration stage and Beat", () => {
    expect(formatImageRegenerationError("确认请求", ["b01_gap"], new Error("INVALID_BEAT_IDS: beatIds invalid")))
      .toBe("图片重生失败。失败发生在：确认请求；Beat：b01_gap。INVALID_BEAT_IDS: beatIds invalid");
  });

  it("uses encoded project URLs and parses JSON", async () => {
    const fetchMock = vi.fn(
      async () =>
        new Response(
          JSON.stringify({ summary: { projectId: "demo-project" } }),
          {
            status: 200,
            headers: { "content-type": "application/json" },
          },
        ),
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(api.project("demo-project")).resolves.toMatchObject({
      summary: { projectId: "demo-project" },
    });
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/projects/demo-project",
      expect.any(Object),
    );
  });

  it("throws a structured error for failed requests", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              error: { code: "NOT_FOUND", message: "Missing" },
            }),
            {
              status: 404,
              headers: { "content-type": "application/json" },
            },
          ),
      ),
    );

    await expect(api.projects()).rejects.toEqual(
      expect.objectContaining({
        status: 404,
        code: "NOT_FOUND",
        message: "Missing",
      }),
    );
  });

  it("builds artifact and media URLs without allowing raw path interpolation", () => {
    expect(api.artifactUrl("demo-project", "source/normalized.md")).toBe(
      "/api/projects/demo-project/artifacts/source%2Fnormalized.md",
    );
    expect(api.mediaUrl("demo-project", "outputs/preview.mp4")).toBe(
      "/api/projects/demo-project/media/outputs%2Fpreview.mp4",
    );
  });

  it("loads encoded shot recipe candidates for one Beat", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({
      schemaVersion: 1,
      projectId: "demo-project",
      beatId: "beat-1",
      registryVersion: "research-explainer-1",
      currentRecipeId: "statement-spotlight",
      candidates: [],
      recipes: [],
    }), {status: 200, headers: {"content-type": "application/json"}}));
    vi.stubGlobal("fetch", fetchMock);

    await expect(api.shotRecipes("demo-project", "beat-1")).resolves.toMatchObject({beatId: "beat-1"});
    await api.previewBeat("demo-project", {beatId: "beat-1", basePlanningHash: "a".repeat(64), baseDirectorHash: "b".repeat(64)});
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/projects/demo-project/shot-recipes?beatId=beat-1",
      expect.any(Object),
    );
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      "/api/projects/demo-project/review-draft/preview-beat",
      expect.objectContaining({method: "POST"}),
    );
  });

  it("sends planning, confirmation, action, revision, and agent session requests", async () => {
    const fetchMock = vi.fn(
      async () =>
        new Response(JSON.stringify({ ok: true }), {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const bundle = { schemaVersion: 1 } as never;

    await api.savePlanning("demo-project", bundle, "a".repeat(64));
    await api.confirmation("demo-project", "assets", "a".repeat(64));
    await api.action("demo-project", {
      action: "assets",
      expectedHash: "a".repeat(64),
      confirmationToken: "token-1",
    });
    await api.revision("demo-project", "a".repeat(64));
    await api.agentSession("demo-project", "design-tuning");

    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      "/api/projects/demo-project/planning",
      expect.objectContaining({
        method: "PUT",
        body: JSON.stringify({ bundle, expectedHash: "a".repeat(64) }),
      }),
    );
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      "/api/projects/demo-project/confirmations",
      expect.objectContaining({ method: "POST" }),
    );
    expect(fetchMock).toHaveBeenNthCalledWith(
      4,
      "/api/projects/demo-project/revisions",
      expect.objectContaining({ method: "POST" }),
    );
    expect(fetchMock).toHaveBeenNthCalledWith(
      5,
      "/api/projects/demo-project/agent/session?mode=design-tuning",
      expect.any(Object),
    );
  });

  it("does not declare an empty JSON body for stop requests", async () => {
    const fetchMock = vi.fn<
      (url: string, init?: RequestInit) => Promise<Response>
    >(
      async () =>
        new Response(JSON.stringify({ aborted: true }), {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await api.abortAgent("demo-project");
    await api.abortPipeline("demo-project");

    for (const [, init] of fetchMock.mock.calls) {
      expect(init).toMatchObject({ method: "POST" });
      expect(new Headers(init?.headers).has("content-type")).toBe(false);
    }
  });
});
