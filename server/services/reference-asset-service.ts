import {createHash, randomUUID} from "node:crypto";
import {mkdir, readFile, rename, rm, writeFile} from "node:fs/promises";
import path from "node:path";
import {loadImage} from "@napi-rs/canvas";
import {
  referenceAssetLedgerSchema,
  referenceAssetSchema,
  type ReferenceAsset,
  type ReferenceAssetLedger,
} from "../../shared";
import type {ProjectStore} from "./project-store";

const maximumBytes = 10 * 1024 * 1024;
const locks = new Map<string, Promise<void>>();

const imageFormat = (contents: Buffer): {mediaType: ReferenceAsset["mediaType"]; extension: string} | null => {
  if (contents.subarray(0, 8).toString("hex") === "89504e470d0a1a0a") return {mediaType: "image/png", extension: "png"};
  if (contents.subarray(0, 3).toString("hex") === "ffd8ff") return {mediaType: "image/jpeg", extension: "jpg"};
  if (contents.subarray(0, 4).toString("ascii") === "RIFF" && contents.subarray(8, 12).toString("ascii") === "WEBP") return {mediaType: "image/webp", extension: "webp"};
  return null;
};

const digest = (contents: Buffer) => createHash("sha256").update(contents).digest("hex");

export class ReferenceAssetServiceError extends Error {
  public constructor(public readonly code: "INVALID_REFERENCE_IMAGE" | "REFERENCE_IMAGE_TOO_LARGE" | "REFERENCE_ASSET_EXISTS", message: string) {
    super(message);
    this.name = "ReferenceAssetServiceError";
  }
}
export class ReferenceAssetService {
  public constructor(private readonly options: {
    root: string;
    projectStore: ProjectStore;
    clock?: () => Date;
    idFactory?: () => string;
  }) {}

  private now() { return (this.options.clock?.() ?? new Date()).toISOString(); }
  private directory(projectId: string) { return path.join(this.options.root, "video-projects", projectId); }
  private ledgerPath(projectId: string) { return path.join(this.directory(projectId), "reference-assets.json"); }

  private async withLock<T>(projectId: string, operation: () => Promise<T>): Promise<T> {
    const previous = locks.get(projectId) ?? Promise.resolve();
    let release: () => void = () => undefined;
    const current = new Promise<void>((resolve) => { release = resolve; });
    const tail = previous.then(() => current);
    locks.set(projectId, tail);
    await previous;
    try { return await operation(); }
    finally { release(); if (locks.get(projectId) === tail) locks.delete(projectId); }
  }

  private async readLedger(projectId: string): Promise<ReferenceAssetLedger> {
    try { return referenceAssetLedgerSchema.parse(JSON.parse(await readFile(this.ledgerPath(projectId), "utf8"))); }
    catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") {
        return {schemaVersion: 1, projectId, assets: [], updatedAt: new Date(0).toISOString()};
      }
      throw error;
    }
  }

  private async writeLedger(projectId: string, ledger: ReferenceAssetLedger) {
    const filePath = this.ledgerPath(projectId);
    const temporary = `${filePath}.tmp-${randomUUID()}`;
    await writeFile(temporary, `${JSON.stringify(referenceAssetLedgerSchema.parse(ledger), null, 2)}\n`);
    await rename(temporary, filePath);
  }

  public async list(projectId: string): Promise<ReferenceAssetLedger> {
    await this.options.projectStore.get(projectId);
    return this.readLedger(projectId);
  }

  public async add(projectId: string, input: {
    label: string;
    kind: ReferenceAsset["kind"];
    provenance: string;
    contents: Buffer;
  }): Promise<ReferenceAsset> {
    await this.options.projectStore.get(projectId);
    if (input.contents.length > maximumBytes) {
      throw new ReferenceAssetServiceError("REFERENCE_IMAGE_TOO_LARGE", "Reference image exceeds the 10MB limit.");
    }
    const format = imageFormat(input.contents);
    if (!format) throw new ReferenceAssetServiceError("INVALID_REFERENCE_IMAGE", "Reference image must be PNG, JPEG, or WebP.");
    let decoded: {width: number; height: number};
    try { decoded = await loadImage(input.contents); }
    catch { throw new ReferenceAssetServiceError("INVALID_REFERENCE_IMAGE", "Reference image could not be decoded."); }
    if (decoded.width < 1 || decoded.height < 1 || decoded.width > 16_384 || decoded.height > 16_384) {
      throw new ReferenceAssetServiceError("INVALID_REFERENCE_IMAGE", "Reference image dimensions are invalid.");
    }
    return this.withLock(projectId, async () => {
      const ledger = await this.readLedger(projectId);
      const assetId = this.options.idFactory?.() ?? randomUUID().replaceAll("-", "");
      if (ledger.assets.some((asset) => asset.assetId === assetId)) {
        throw new ReferenceAssetServiceError("REFERENCE_ASSET_EXISTS", `Reference asset already exists: ${assetId}.`);
      }
      const asset = referenceAssetSchema.parse({
        assetId,
        label: input.label,
        kind: input.kind,
        file: `images/references/${assetId}.${format.extension}`,
        mediaType: format.mediaType,
        width: decoded.width,
        height: decoded.height,
        bytes: input.contents.length,
        sha256: digest(input.contents),
        provenance: input.provenance,
        createdAt: this.now(),
      });
      const target = path.join(this.directory(projectId), "public", asset.file);
      const temporary = `${target}.tmp-${randomUUID()}`;
      await mkdir(path.dirname(target), {recursive: true});
      try {
        await writeFile(temporary, input.contents);
        await rename(temporary, target);
        await this.writeLedger(projectId, {
          schemaVersion: 1,
          projectId,
          assets: [...ledger.assets, asset],
          updatedAt: this.now(),
        });
      } catch (error) {
        await rm(temporary, {force: true});
        await rm(target, {force: true});
        throw error;
      }
      return asset;
    });
  }
}
