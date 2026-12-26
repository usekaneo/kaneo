import { join } from "node:path";
import { afterEach, describe, expect, it } from "vite-plus/test";
import {
  removeTempDirs,
  type PluginPackageOptions,
  writePluginPackage,
} from "../testing/fixtures.js";
import { resolveEntries } from "./resolve-entries.js";
import { resolvePackage } from "./resolve-package.js";

async function resolveFixture(options: PluginPackageOptions = {}) {
  const { url } = await writePluginPackage(options);
  const { root, plugin, factory } = await resolvePackage(url);
  return { root, run: () => resolveEntries(root, plugin, factory) };
}

afterEach(removeTempDirs);

describe("resolveEntries", () => {
  it("serves web assets from a folder of their own", async () => {
    const { root, run } = await resolveFixture();

    expect(await run()).toEqual({
      root,
      server: join(root, "dist/server.js"),
      web: {
        root: join(root, "dist/web"),
        entry: "index.js",
        styles: null,
        excluded: [join(root, "dist/server.js")],
      },
    });
  });

  it("rejects a web folder that contains the server entry", async () => {
    const { run } = await resolveFixture({
      exports: {
        ".": "./dist/index.js",
        "./server": "./dist/web/server.js",
        "./web": "./dist/web/index.js",
      },
      files: { "dist/web/server.js": "export default {};\n" },
    });

    await expect(run()).rejects.toThrow("./server is inside");
  });

  it("rejects a web folder that contains the factory entry", async () => {
    const { run } = await resolveFixture({
      exports: {
        ".": "./dist/index.js",
        "./web": "./dist/web.js",
      },
      files: { "dist/web.js": "export default {};\n" },
    });

    await expect(run()).rejects.toThrow('the "." entry is inside');
  });

  it("rejects a web entry at the package root", async () => {
    const { run } = await resolveFixture({
      exports: {
        ".": "./dist/index.js",
        "./web": "./web.js",
      },
      files: { "web.js": "export default {};\n" },
    });

    await expect(run()).rejects.toThrow("must not contain server code");
  });
});
