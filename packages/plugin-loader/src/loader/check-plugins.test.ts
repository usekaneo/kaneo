import { afterEach, describe, expect, it } from "vite-plus/test";
import {
  descriptor,
  removeTempDirs,
  writePluginPackage,
} from "../testing/fixtures.js";
import { checkPlugins } from "./check-plugins.js";

const options = {
  configPath: "/kaneo/kaneo.config.ts",
  kaneoVersion: "2.29.3",
};

afterEach(removeTempDirs);

describe("checkPlugins", () => {
  it("accepts a compatible prerelease and warns about missing engines without running setup", async () => {
    const gantt = await writePluginPackage({
      name: "@kaneo/gantt",
      version: "0.1.0",
      kaneo: { id: "gantt" },
    });
    const plugin = await writePluginPackage({
      engines: null,
      files: {
        "dist/server.js": `export default {
          kind: "kaneo-server", apiVersion: 1,
          setup() { throw new Error("setup must not run during a check"); }
        };`,
      },
    });
    const official = descriptor(gantt.url);
    const warnings: string[] = [];
    expect(
      await checkPlugins([official, descriptor(plugin.url)], {
        ...options,
        kaneoVersion: "2.30.0-rc.1",
        onWarning: (message) => warnings.push(message),
        official: new Set([official]),
      }),
    ).toEqual([
      {
        ok: true,
        id: "gantt",
        packageName: "@kaneo/gantt",
        version: "0.1.0",
        official: true,
      },
      {
        ok: true,
        id: "kaneo-plugin-progress",
        packageName: "kaneo-plugin-progress",
        version: "1.2.0",
        official: false,
      },
    ]);
    expect(warnings).toEqual([
      expect.stringMatching(/kaneo-plugin-progress.*engines\.kaneo/),
    ]);
  });

  it("reports an excluded host version and a broken import before proceeding", async () => {
    const incompatible = await writePluginPackage({
      name: "kaneo-plugin-old",
      engines: ">=2.0 <2.29.3",
    });
    const broken = await writePluginPackage({
      name: "@kaneo/gantt",
      kaneo: { id: "gantt" },
      files: { "dist/server.js": "throw new Error('cannot load');\n" },
    });
    const fine = await writePluginPackage({ name: "kaneo-plugin-fine" });

    const official = descriptor(broken.url);
    const results = await checkPlugins(
      [descriptor(incompatible.url), official, descriptor(fine.url)],
      { ...options, official: new Set([official]) },
    );

    expect(results.map((result) => result.ok)).toEqual([false, false, true]);
    const [old, failed] = results;
    expect(old).toMatchObject({
      ok: false,
      official: false,
      error: {
        stage: "compatibility",
        plugin: "kaneo-plugin-old",
        message: expect.stringContaining(">=2.0 <2.29.3"),
        hint: expect.stringContaining(options.configPath),
      },
    });
    expect(failed).toMatchObject({
      ok: false,
      official: true,
      error: {
        stage: "import",
        plugin: "@kaneo/gantt",
        hint: expect.stringContaining("official: { gantt: false }"),
      },
    });
  });

  it("reports an id that a built-in plugin already uses", async () => {
    const gantt = await writePluginPackage({
      name: "@kaneo/gantt",
      kaneo: { id: "gantt" },
    });
    const fork = await writePluginPackage({
      name: "@acme/gantt",
      kaneo: { id: "gantt" },
    });
    const official = descriptor(gantt.url);

    const [, clash] = await checkPlugins([official, descriptor(fork.url)], {
      ...options,
      official: new Set([official]),
    });

    expect(clash).toMatchObject({
      ok: false,
      error: { stage: "start", plugin: "@acme/gantt" },
    });
    expect(clash?.ok === false && clash.error.hint).toContain(
      "official: { gantt: false }",
    );
  });
});
