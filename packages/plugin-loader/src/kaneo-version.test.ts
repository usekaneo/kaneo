import { join } from "node:path";
import { afterEach, expect, it, vi } from "vite-plus/test";
import { findKaneoInstallation } from "./kaneo-installation.js";
import { findKaneoVersion } from "./kaneo-version.js";
import {
  createTempDir,
  removeTempDirs,
  writeFiles,
} from "./testing/fixtures.js";

afterEach(async () => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  vi.resetModules();
  await removeTempDirs();
});

it("ignores unrelated packages and Kaneo manifests without versions", async () => {
  const root = await createTempDir();
  await writeFiles(root, {
    "package.json": JSON.stringify({ name: "kaneo" }),
    "other/package.json": JSON.stringify({ name: "other", version: "1.0.0" }),
  });
  expect(findKaneoVersion(join(root, "other"))).toBeNull();
});

it("prefers KANEO_VERSION", async () => {
  vi.stubEnv("KANEO_VERSION", "3.1.0");
  const { getKaneoVersion } = await import("./kaneo-version.js");
  expect(getKaneoVersion()).toBe("3.1.0");
});

it("caches the enclosing installation's version only for the working directory", async () => {
  vi.stubEnv("KANEO_VERSION", "");
  const root = await createTempDir();
  const other = await createTempDir();
  await writeFiles(root, {
    "package.json": JSON.stringify({ name: "kaneo", version: "2.29.3" }),
    "apps/api/package.json": JSON.stringify({
      name: "@kaneo/api",
      version: "1.0.0",
    }),
    "apps/api/dist/.keep": "",
  });
  await writeFiles(other, {
    "package.json": JSON.stringify({ name: "kaneo", version: "2.53.0" }),
  });
  const dir = join(root, "apps/api/dist");
  expect(findKaneoInstallation(dir)).toEqual({ root, version: "2.29.3" });
  vi.spyOn(process, "cwd").mockReturnValue(dir);
  const { getKaneoVersion } = await import("./kaneo-version.js");
  expect(getKaneoVersion()).toBe("2.29.3");
  expect(getKaneoVersion(dir)).toBe("2.29.3");
  expect(getKaneoVersion(other)).toBe("2.53.0");
  vi.stubEnv("KANEO_VERSION", "9.9.9");
  expect(getKaneoVersion()).toBe("2.29.3");
});
