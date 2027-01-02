import { constants } from "node:fs";
import { access, mkdir, open, rename, rm, stat } from "node:fs/promises";
import { dirname, resolve, sep } from "node:path";
import { pipeline } from "node:stream/promises";
import type { ObjectStore } from "./storage-backend";

export function localStore(directory: string): ObjectStore {
  const root = resolve(directory);
  function pathOf(key: string) {
    const path = resolve(root, key);
    if (!path.startsWith(root + sep)) throw new Error("Invalid storage key.");
    return path;
  }

  return {
    async write({ key }, body) {
      const path = pathOf(key);
      // Storage keys never contain "~", so no request can name this file.
      const partial = `${path}~`;
      await mkdir(dirname(path), { recursive: true });
      // Also locks the key: only one upload can hold the partial file.
      const file = await open(partial, "wx");
      try {
        if (await stat(path).catch(() => null)) {
          throw new Error("The file already exists.");
        }
        await pipeline(body, file.createWriteStream());
        await rename(partial, path);
      } finally {
        await file.close();
        await rm(partial, { force: true });
      }
    },
    async head(key) {
      const { size, mtime } = await stat(pathOf(key));
      // The database keeps the content type of every file.
      return { size, contentType: undefined, lastModified: mtime };
    },
    async open(key, range) {
      return (await open(pathOf(key))).createReadStream(range);
    },
    async remove(key) {
      await rm(pathOf(key), { force: true });
    },
    async probe() {
      await mkdir(root, { recursive: true });
      await access(root, constants.R_OK | constants.W_OK | constants.X_OK);
    },
  };
}
