import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, readdir, rename, rm } from "node:fs/promises";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const compiler = fileURLToPath(
  new URL("./bin/tsc", import.meta.resolve("typescript/package.json")),
);

await mkdir(".cache", { recursive: true });
const stagingDir = await mkdtemp(".cache/plugin-lib-");
try {
  execFileSync(
    process.execPath,
    [compiler, "-p", "tsconfig.build.json", "--outDir", stagingDir],
    { stdio: "inherit" },
  );

  // Workspace tasks can build the SDK while other tasks read its exports.
  // Replace each file atomically so readers always see a complete file.
  for (const entry of await readdir(stagingDir, {
    recursive: true,
    withFileTypes: true,
  })) {
    if (!entry.isFile()) continue;
    const source = join(entry.parentPath, entry.name);
    const target = join("dist", relative(stagingDir, source));
    await mkdir(dirname(target), { recursive: true });
    await rename(source, target);
  }
} finally {
  await rm(stagingDir, { recursive: true, force: true });
}
