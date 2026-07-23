import { execFile } from "node:child_process";
import path from "node:path";
import { promisify } from "node:util";

import { describe, expect, it } from "vitest";

const execFileAsync = promisify(execFile);

describe("Pi Agent runtime module loading", () => {
  it("loads the server module through tsx without requiring ESM-only dependencies", async () => {
    const root = path.resolve(import.meta.dirname, "../..");

    await expect(
      execFileAsync(
        process.execPath,
        ["--import", "tsx", "--eval", 'import("./server/services/pi-agent.ts")'],
        { cwd: root },
      ),
    ).resolves.toMatchObject({ stderr: "" });
  });
});
