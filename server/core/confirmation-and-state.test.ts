import { describe, expect, it } from "vitest";
import {
  ConfirmationTokenStore,
  applyActionTransition,
  assertStateTransition,
  getAvailableActions,
} from "./index";

describe("confirmation tokens", () => {
  it("binds a token to project, action, and input hash and consumes it once", () => {
    const now = Date.parse("2026-07-19T00:00:00.000Z");
    const store = new ConfirmationTokenStore({ clock: () => now });
    const issued = store.issue({
      projectId: "demo-project",
      action: "approve",
      inputHash: "a".repeat(64),
    });

    expect(
      store.consume(issued.token, {
        projectId: "demo-project",
        action: "approve",
        inputHash: "a".repeat(64),
      }),
    ).toBe(true);
    expect(() =>
      store.consume(issued.token, {
        projectId: "demo-project",
        action: "approve",
        inputHash: "a".repeat(64),
      }),
    ).toThrow(/already used/i);
  });

  it("rejects changed bindings and expires tokens after five minutes", () => {
    let now = 1_000;
    const store = new ConfirmationTokenStore({ clock: () => now });
    const bound = store.issue({
      projectId: "demo-project",
      action: "assets",
      inputHash: "a".repeat(64),
    });
    expect(() =>
      store.consume(bound.token, {
        projectId: "other-project",
        action: "assets",
        inputHash: "a".repeat(64),
      }),
    ).toThrow(/binding/i);

    const expiring = store.issue({
      projectId: "demo-project",
      action: "final",
      inputHash: "b".repeat(64),
    });
    now += 5 * 60 * 1000 + 1;
    expect(() =>
      store.consume(expiring.token, {
        projectId: "demo-project",
        action: "final",
        inputHash: "b".repeat(64),
      }),
    ).toThrow(/expired/i);
  });

  it("binds image regeneration confirmations to the selected Beat scope", () => {
    const store = new ConfirmationTokenStore({clock: () => 0});
    const issued = store.issue({
      projectId: "demo-project",
      action: "regenerate-images",
      inputHash: "a".repeat(64),
      scope: "beat-1,beat-2",
    });
    expect(() => store.consume(issued.token, {
      projectId: "demo-project",
      action: "regenerate-images",
      inputHash: "a".repeat(64),
      scope: "beat-1",
    })).toThrow(/binding/i);
  });
});

describe("workbench action state machine", () => {
  it("allows only the ordered status transitions", () => {
    expect(assertStateTransition("created", "ingested")).toBe("ingested");
    expect(assertStateTransition("planned", "awaiting_approval")).toBe(
      "awaiting_approval",
    );
    expect(() => assertStateTransition("ingested", "approved")).toThrow(
      /transition/i,
    );
  });

  it("maps actions to their exact status path and confirmation policy", () => {
    expect(applyActionTransition("ingested", "plan-ready")).toEqual({
      status: "awaiting_approval",
      statusPath: ["planned", "awaiting_approval"],
      confirmationRequired: false,
    });
    expect(applyActionTransition("awaiting_approval", "approve")).toMatchObject(
      {
        status: "approved",
        confirmationRequired: true,
      },
    );
    expect(applyActionTransition("assets_ready", "preview")).toMatchObject({
      status: "awaiting_preview_approval",
      statusPath: ["preview_ready", "technical_qc_passed", "awaiting_preview_approval"],
    });
    expect(getAvailableActions("qc_passed")).toEqual(["final"]);
    expect(applyActionTransition("approved", "regenerate-images")).toEqual({
      status: "assets_ready",
      statusPath: ["assets_ready"],
      confirmationRequired: true,
    });
    expect(() => applyActionTransition("created", "assets")).toThrow(/action/i);
  });

  it("requires a protected preview approval after technical QC", () => {
    expect(applyActionTransition("assets_ready", "preview")).toEqual({
      status: "awaiting_preview_approval",
      statusPath: ["preview_ready", "technical_qc_passed", "awaiting_preview_approval"],
      confirmationRequired: false,
    });
    expect(applyActionTransition("awaiting_preview_approval", "approve-preview")).toEqual({
      status: "qc_passed",
      statusPath: ["qc_passed"],
      confirmationRequired: true,
    });
    expect(getAvailableActions("awaiting_preview_approval")).toContain("approve-preview");
    expect(() => applyActionTransition("awaiting_preview_approval", "final")).toThrow(/action/i);
  });
});
