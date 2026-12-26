import { afterEach, describe, expect, it } from "vite-plus/test";
import {
  createTempDir,
  removeTempDirs,
  writeFiles,
} from "../testing/plugin-project.js";
import { findInstallation } from "./kaneo-installation.js";

afterEach(removeTempDirs);

describe("findInstallation", () => {
  it("falls back to the next directory and needs apps/api for built-ins", async () => {
    const outside = await createTempDir();
    const root = await createTempDir();
    await writeFiles(root, {
      "package.json": JSON.stringify({ name: "kaneo", version: "2.36.0" }),
    });
    expect(findInstallation([null, outside, root])).toEqual({
      root,
      version: "2.36.0",
      officialBaseDir: null,
    });
  });
});
