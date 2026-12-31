import { afterEach, describe, expect, it } from "vite-plus/test";
import {
  createTempDir,
  removeTempDirs,
  writePluginPackage,
} from "../testing/fixtures.js";
import { loadOfficialDescriptors } from "./load-official-descriptors.js";

afterEach(removeTempDirs);

describe("loadOfficialDescriptors", () => {
  it("fails at resolve with a hint when the package is missing", async () => {
    const dir = await createTempDir();
    const missing = {
      id: "missing",
      packageName: "@kaneo/plugin-that-is-not-installed",
    };
    await expect(loadOfficialDescriptors([missing], dir)).rejects.toMatchObject(
      {
        name: "PluginLoadError",
        stage: "resolve",
        plugin: missing.packageName,
        message: expect.stringContaining(dir),
        hint: expect.stringContaining("official: { missing: false }"),
      },
    );
  });

  it("fails when the default export is not a plugin factory", async () => {
    const { dir } = await writePluginPackage({
      name: "@kaneo/gantt",
      files: { "dist/index.js": "export default 42;\n" },
    });
    const plugin = { id: "gantt", packageName: "@kaneo/gantt" };
    await expect(loadOfficialDescriptors([plugin], dir)).rejects.toMatchObject({
      stage: "resolve",
      plugin: plugin.packageName,
      message: expect.stringContaining("plugin factory"),
    });
  });
});
