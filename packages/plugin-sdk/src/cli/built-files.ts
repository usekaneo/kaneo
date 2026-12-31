import { readdir, stat } from "node:fs/promises";
import { join, relative, sep } from "node:path";
import type { BuiltFile } from "./build-result.js";

export async function listBuiltFiles(root: string): Promise<BuiltFile[]> {
  const entries = await readdir(join(root, "dist"), {
    recursive: true,
    withFileTypes: true,
  });
  const files = entries
    .filter((entry) => entry.isFile())
    .map((entry) =>
      relative(root, join(entry.parentPath, entry.name)).split(sep).join("/"),
    )
    .sort();
  return Promise.all(
    files.map(async (path) => ({
      path,
      bytes: (await stat(join(root, path))).size,
    })),
  );
}
