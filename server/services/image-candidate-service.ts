import { copyFile, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { validateProjectId } from "../core";

const candidateIdPattern = /^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/u;

export class ImageCandidateService {
  private readonly locks = new Map<string, Promise<void>>();
  public constructor(private readonly root: string) {}

  private async withLock<T>(projectId: string, operation: () => Promise<T>) {
    const previous = this.locks.get(projectId) ?? Promise.resolve();
    let release: () => void = () => undefined;
    const current = new Promise<void>((resolve) => { release = resolve; });
    this.locks.set(projectId, previous.then(() => current));
    await previous;
    try { return await operation(); } finally { release(); }
  }

  public async select(projectId: string, candidateId: string) {
    const id = validateProjectId(projectId);
    if (!candidateIdPattern.test(candidateId)) throw new TypeError("Invalid image candidate id.");
    return this.withLock(id, async () => {
      const directory = path.join(this.root, "video-projects", id);
      const [ledger, state] = await Promise.all([
        readFile(path.join(directory, "assets.json"), "utf8").then(JSON.parse),
        readFile(path.join(directory, "state.json"), "utf8").then(JSON.parse),
      ]);
      const candidates = ledger.imageGeneration?.candidates;
      if (!Array.isArray(candidates)) throw Object.assign(new Error("Image candidates are not available."), {code: "ENOENT"});
      const selected = candidates.find((candidate: {candidateId?: unknown}) => candidate.candidateId === candidateId);
      if (!selected || typeof selected.file !== "string" || typeof selected.beatId !== "string") throw Object.assign(new Error("Image candidate not found."), {code: "ENOENT"});
      if (!/^images\/candidates\/[A-Za-z0-9._-]+\.png$/u.test(selected.file) || !/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/u.test(selected.beatId)) throw new TypeError("Image candidate ledger is invalid.");
      const stableFile = `images/${selected.beatId}.png`;
      const temporary = path.join(directory, "public", `${stableFile}.tmp-${crypto.randomUUID()}`);
      await copyFile(path.join(directory, "public", selected.file), temporary);
      await rename(temporary, path.join(directory, "public", stableFile));
      ledger.imageGeneration.candidates = candidates.map((candidate: Record<string, unknown>) => ({...candidate, selected: candidate.candidateId === candidateId}));
      const nextState = {
        ...state,
        status: "assets_ready",
        history: [...(state.history ?? []), {status: "assets_ready", at: new Date().toISOString(), reason: "image-candidate-selected"}],
      };
      await Promise.all([
        writeFile(path.join(directory, "assets.json"), `${JSON.stringify(ledger, null, 2)}\n`),
        writeFile(path.join(directory, "state.json"), `${JSON.stringify(nextState, null, 2)}\n`),
        rm(path.join(directory, "outputs/preview.mp4"), {force: true}),
        rm(path.join(directory, "outputs/qc.md"), {force: true}),
        rm(path.join(directory, "outputs/contact-sheet.jpg"), {force: true}),
        rm(path.join(directory, "preview-review.json"), {force: true}),
      ]);
      return {candidateId, beatId: selected.beatId, selectedFile: stableFile, state: "assets_ready"};
    });
  }
}
