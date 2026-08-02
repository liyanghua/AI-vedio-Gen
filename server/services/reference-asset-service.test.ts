import {createCanvas} from "@napi-rs/canvas";
import {readFile, stat} from "node:fs/promises";
import path from "node:path";
import {afterEach, describe, expect, it} from "vitest";
import {cleanupRoots, makeProject, makeRoot} from "../test-fixtures";
import {ProjectStore} from "./project-store";
import {ReferenceAssetService} from "./reference-asset-service";

afterEach(cleanupRoots);

describe("ReferenceAssetService", () => {
  it("decodes, hashes, stores and lists an uploaded reference image", async () => {
    const root = await makeRoot();
    await makeProject(root, "demo-project");
    const canvas = createCanvas(1280, 720);
    canvas.getContext("2d").fillRect(0, 0, 1280, 720);
    const contents = await canvas.encode("png");
    const service = new ReferenceAssetService({
      root,
      projectStore: new ProjectStore({root}),
      idFactory: () => "style-main",
      clock: () => new Date("2026-07-23T00:00:00.000Z"),
    });

    const asset = await service.add("demo-project", {
      label: "企业纪实风格",
      kind: "style",
      provenance: "用户上传，内部使用",
      contents,
    });

    expect(asset).toMatchObject({
      assetId: "style-main",
      file: "images/references/style-main.png",
      mediaType: "image/png",
      width: 1280,
      height: 720,
      bytes: contents.length,
    });
    expect(asset.sha256).toMatch(/^[a-f0-9]{64}$/u);
    expect((await service.list("demo-project")).assets).toEqual([asset]);
    await expect(stat(path.join(root, "video-projects/demo-project/public", asset.file))).resolves.toMatchObject({size: contents.length});
    expect(JSON.parse(await readFile(path.join(root, "video-projects/demo-project/reference-assets.json"), "utf8"))).toMatchObject({assets: [asset]});
  });

  it("rejects undecodable, oversized and duplicate reference assets", async () => {
    const root = await makeRoot();
    await makeProject(root, "demo-project");
    const service = new ReferenceAssetService({root, projectStore: new ProjectStore({root}), idFactory: () => "same-id"});
    await expect(service.add("demo-project", {label: "bad", kind: "style", provenance: "upload", contents: Buffer.from("not-image")})).rejects.toMatchObject({code: "INVALID_REFERENCE_IMAGE"});
    await expect(service.add("demo-project", {label: "large", kind: "style", provenance: "upload", contents: Buffer.alloc(10 * 1024 * 1024 + 1)})).rejects.toMatchObject({code: "REFERENCE_IMAGE_TOO_LARGE"});

    const canvas = createCanvas(1280, 720);
    const contents = await canvas.encode("png");
    await service.add("demo-project", {label: "first", kind: "style", provenance: "upload", contents});
    await expect(service.add("demo-project", {label: "second", kind: "style", provenance: "upload", contents})).rejects.toMatchObject({code: "REFERENCE_ASSET_EXISTS"});
  });
});
