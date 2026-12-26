import { describe, expect, it } from "vite-plus/test";
import { parsePluginPackage } from "./parse-plugin-package.js";
describe("parsePluginPackage", () => {
  const base = {
    name: "@Org/My.Plugin",
    version: "1.2.0",
    description: "Track progress",
    engines: { kaneo: ">=2.30 <3" },
    exports: {
      ".": "./dist/index.js",
      "./server": { import: "./dist/server.js", types: "./dist/server.d.ts" },
      "./web": "./dist/web/index.js",
    },
    kaneo: { name: "Task progress" },
  };

  it("derives a URL-safe scoped ID and reads conditional entries and metadata", () => {
    expect(parsePluginPackage(base)).toEqual({
      ok: true,
      plugin: {
        id: "org-my-plugin",
        name: "Task progress",
        packageName: "@Org/My.Plugin",
        version: "1.2.0",
        description: "Track progress",
        engines: ">=2.30 <3",
        server: "./dist/server.js",
        web: "./dist/web/index.js",
      },
    });
  });

  it("rejects packages without plugin entries", () => {
    const result = parsePluginPackage({
      ...base,
      exports: { ".": "./dist/index.js" },
    });
    expect(result.ok).toBe(false);
  });

  it("rejects entries that escape the package", () => {
    const result = parsePluginPackage({
      ...base,
      exports: { "./server": "../outside.js" },
    });
    expect(result.ok).toBe(false);
  });

  it("rejects invalid id overrides", () => {
    const result = parsePluginPackage({ ...base, kaneo: { id: "Bad Id" } });
    expect(result.ok).toBe(false);
  });
});
