import { join } from "node:path";
import { afterEach, describe, expect, it } from "vite-plus/test";
import {
  createTempDir,
  removeTempDirs,
  writeFiles,
} from "../testing/fixtures.js";
import { findConfigPath } from "./find-config-path.js";
import { loadDeclaredPlugins } from "./load-declared-plugins.js";

afterEach(removeTempDirs);

describe("loadDeclaredPlugins", () => {
  it("excludes the built-in disabled by a relative, toggle-only config", async () => {
    const dir = await createTempDir();
    await writeFiles(dir, {
      "kaneo.config.mjs": "export default { official: { gantt: false } };",
    });
    const path = findConfigPath({
      cwd: join(dir, "app"),
      configEnv: "../kaneo.config.mjs",
    });
    const declared = await loadDeclaredPlugins(path, { officialBaseDir: dir });
    expect(declared.config).toEqual({
      official: { gantt: false },
      plugins: [],
    });
    expect(declared.descriptors).toEqual([]);
    expect(declared.skippedOfficial).toEqual([]);
  });

  it("reports the built-in plugins it skips without an installation", async () => {
    const declared = await loadDeclaredPlugins(null, {
      officialBaseDir: null,
    });
    expect(declared.descriptors).toEqual([]);
    expect(declared.skippedOfficial).toEqual([
      { id: "gantt", packageName: "@kaneo/gantt" },
    ]);
  });
});
