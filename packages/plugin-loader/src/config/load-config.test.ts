import { join } from "node:path";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { loadConfig } from "./load-config.js";
import { PluginLoadError } from "../load-error.js";
import {
  createTempDir,
  removeTempDirs,
  writeFiles,
} from "../testing/fixtures.js";

afterEach(removeTempDirs);

async function config(source: string, file = "kaneo.config.mjs") {
  const dir = await createTempDir();
  await writeFiles(dir, { [file]: source });
  return join(dir, file);
}

const OFFICIAL_IDS = ["gantt"];

async function configError(path: string) {
  const error = await loadConfig(path, OFFICIAL_IDS).then(
    () => null,
    (reason: unknown) => reason,
  );
  expect(error).toBeInstanceOf(PluginLoadError);
  return error as PluginLoadError;
}

const DESCRIPTOR =
  '{ kind: "kaneo-plugin", apiVersion: 1, url: "file:///kaneo/node_modules/x/dist/index.js", options: { a: 1 }, schema: null }';

describe("loadConfig", () => {
  it("loads plugin descriptors and options from a TypeScript config", async () => {
    const path = await config(
      `const plugins: unknown[] = [${DESCRIPTOR}]; export default { plugins };`,
      "kaneo.config.ts",
    );
    expect(await loadConfig(path, OFFICIAL_IDS)).toEqual({
      official: {},
      plugins: [
        {
          kind: "kaneo-plugin",
          apiVersion: 1,
          url: "file:///kaneo/node_modules/x/dist/index.js",
          options: { a: 1 },
          schema: null,
        },
      ],
    });
  });

  it("rejects unknown built-in plugins and non boolean toggles", async () => {
    const unknown = await config(
      "export default { official: { gant: false } };",
    );
    expect((await configError(unknown)).message).toContain("official.gant ");

    const invalid = await config(
      'export default { official: { gantt: "no" } };',
    );
    expect((await configError(invalid)).message).toContain("official.gantt");

    const notObject = await config("export default { official: [] };");
    expect((await configError(notObject)).message).toContain('"official"');
  });

  it("requires a default export object", async () => {
    const path = await config("export const x = 1;");
    const error = await configError(path);
    expect(error.stage).toBe("config");
    expect(error.format()).toContain("defineConfig()");
    expect(error.format()).toContain(`Fix ${path}`);
  });

  it("requires plugins to be an array", async () => {
    const path = await config("export default { plugins: {} };");
    expect((await configError(path)).message).toContain('"plugins"');
  });

  it("explains a factory passed without calling it", async () => {
    const path = await config(
      `export default { plugins: [${DESCRIPTOR}, () => null] };`,
    );
    expect((await configError(path)).message).toContain(
      "plugins[1] is a function",
    );
  });

  it("reports configs that fail to import", async () => {
    const path = await config(
      'import missing from "kaneo-plugin-that-is-not-installed";\nexport default { plugins: [missing()] };',
    );
    const error = await configError(path);
    expect(error.message).toContain("kaneo-plugin-that-is-not-installed");
  });
});
