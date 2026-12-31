import { describe, expect, it } from "vite-plus/test";
import { resolveProjectDir } from "./project-dir.js";

const root = {
  flag: undefined,
  env: " /srv/kaneo ",
  cwd: "/home/me/work",
  exists: (path: string) => path === "/kaneo",
};

describe("resolveProjectDir", () => {
  it("resolves the project flag before the environment and /kaneo", () => {
    expect(resolveProjectDir({ ...root, flag: "../my-kaneo" })).toBe(
      "/home/me/my-kaneo",
    );
    expect(resolveProjectDir(root)).toBe("/srv/kaneo");
  });

  it("checks /kaneo before falling back to the working directory", () => {
    const defaults = { ...root, flag: "  ", env: "" };
    expect(resolveProjectDir(defaults)).toBe("/kaneo");
    expect(resolveProjectDir({ ...defaults, exists: () => false })).toBe(
      root.cwd,
    );
  });
});
