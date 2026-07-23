import { describe, expect, it } from "vitest";
import {
  assertArtifactPath,
  assertExpectedHash,
  assertMediaPath,
  hashPlanningBundle,
  validateProjectId,
} from "./index";

describe("workbench safety and concurrency", () => {
  it("accepts safe project ids and rejects every traversal-shaped id", () => {
    expect(validateProjectId("research-2026")).toBe("research-2026");
    for (const value of [
      "../escape",
      "/absolute",
      "two/parts",
      "UPPER",
      ".",
      "a",
    ]) {
      expect(() => validateProjectId(value), value).toThrow(/project id/i);
    }
  });

  it("serves only allowlisted artifacts and media types", () => {
    expect(assertArtifactPath("brief.json")).toBe("brief.json");
    expect(assertArtifactPath("source/normalized.md")).toBe(
      "source/normalized.md",
    );
    expect(assertMediaPath("public/images/scene-1.webp")).toBe(
      "public/images/scene-1.webp",
    );
    expect(assertMediaPath("outputs/preview.mp4")).toBe("outputs/preview.mp4");
    for (const value of [
      "../brief.json",
      "/etc/passwd",
      "public/images/../../state.json",
      "public/images/script.html",
      "outputs/private.env",
      "https://example.com/image.png",
      "public\\images\\scene.png",
    ]) {
      expect(() => assertMediaPath(value), value).toThrow(/media path/i);
    }
    expect(() => assertArtifactPath("secrets.json")).toThrow(/artifact path/i);
  });

  it("hashes canonical bundle content and reports expectedHash conflicts", () => {
    const left = { schemaVersion: 1, nested: { a: 1, b: 2 } };
    const right = { nested: { b: 2, a: 1 }, schemaVersion: 1 };
    const leftHash = hashPlanningBundle(left);
    expect(leftHash).toMatch(/^[a-f0-9]{64}$/);
    expect(hashPlanningBundle(right)).toBe(leftHash);
    expect(assertExpectedHash(leftHash, leftHash)).toBe(leftHash);
    expect(() => assertExpectedHash("0".repeat(64), leftHash)).toThrow(
      /hash conflict/i,
    );
  });
});
