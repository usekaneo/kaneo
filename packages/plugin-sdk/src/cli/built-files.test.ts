import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it, onTestFinished } from "vite-plus/test";
import { listBuiltFiles } from "./built-files.js";
import { checkOutputs } from "./check-outputs.js";
import { readManifest } from "./manifest.js";

async function project() {
  const root = await mkdtemp(join(tmpdir(), "kaneo-built-files-"));
  onTestFinished(() => rm(root, { recursive: true, force: true }));
  return root;
}

it("reports an unreadable output directory instead of skipping bundle validation", async () => {
  const root = await project();
  await writeFile(join(root, "dist"), "not a directory");
  await expect(listBuiltFiles(root)).rejects.toMatchObject({ code: "ENOTDIR" });
});

it("checks nested web bundles and stylesheets from the build inventory", async () => {
  const root = await project();
  await mkdir(join(root, "dist/web"), { recursive: true });
  await writeFile(join(root, "dist/index.js"), "");
  await writeFile(
    join(root, "dist/web/index.js"),
    `import "react";
     import "../index.js";
     import "data:text/javascript,1";
     import "unavailable-module";
     await import("node:fs");`,
  );
  await writeFile(join(root, "dist/web/index.css"), ".hidden{display:none}");
  await writeFile(
    join(root, "package.json"),
    JSON.stringify({
      name: "kaneo-plugin-demo",
      version: "1.0.0",
      type: "module",
      exports: { ".": "./dist/index.js", "./web": "./dist/web/index.js" },
    }),
  );
  const files = await listBuiltFiles(root);
  expect(files).toContainEqual({ path: "dist/index.js", bytes: 0 });
  const issues = await checkOutputs(
    root,
    await readManifest(root),
    { index: "src/index.ts", server: null, web: "src/web.tsx" },
    false,
    files,
  );
  expect(issues.errors).toHaveLength(3);
  expect(issues.errors).toEqual(
    expect.arrayContaining([
      expect.stringContaining("unavailable-module"),
      expect.stringContaining('imports "node:fs"'),
      expect.stringContaining("dist/web/index.css"),
    ]),
  );
});
