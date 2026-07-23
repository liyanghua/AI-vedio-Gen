import path from "node:path";
import { fileURLToPath } from "node:url";
import { createWorkbenchApp } from "./app";

const isMain = process.argv[1]
  ? path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
  : false;

export const startWorkbenchServer = async () => {
  const root = process.cwd();
  const app = createWorkbenchApp({
    root,
    spaDirectory: path.join(root, "dist/workbench"),
  });
  const port = Number(process.env.WORKBENCH_PORT ?? 4178);
  await app.listen({ host: "127.0.0.1", port });
  const close = async () => {
    await app.close();
  };
  process.once("SIGINT", () => void close());
  process.once("SIGTERM", () => void close());
  return app;
};

if (isMain) {
  void startWorkbenchServer().catch(() => {
    process.exitCode = 1;
  });
}
