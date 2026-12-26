import { describe, expect, it } from "vite-plus/test";
import {
  GITEA_OWNER_PATTERN,
  GITHUB_OWNER_PATTERN,
  parseRepositoryPath,
} from "./parse-repository-path";

describe("parseRepositoryPath", () => {
  it("splits owner and name and ignores surrounding space and slashes", () => {
    expect(
      parseRepositoryPath(" /acme/web.site/ ", GITHUB_OWNER_PATTERN),
    ).toEqual({ owner: "acme", name: "web.site" });
  });

  it.each(["acme", "acme/web/extra", "acme/we b"])("rejects %j", (value) => {
    expect(parseRepositoryPath(value, GITHUB_OWNER_PATTERN)).toBeNull();
  });

  it("applies the provider's owner rules", () => {
    expect(parseRepositoryPath("my_org/web", GITHUB_OWNER_PATTERN)).toBeNull();
    expect(parseRepositoryPath("my_org/web", GITEA_OWNER_PATTERN)).toEqual({
      owner: "my_org",
      name: "web",
    });
  });
});
