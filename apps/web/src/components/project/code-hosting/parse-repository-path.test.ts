import { describe, expect, it } from "vite-plus/test";
import {
  GITEA_OWNER_PATTERN,
  GITHUB_OWNER_PATTERN,
  parseRepositoryPath,
} from "./parse-repository-path";

describe("parseRepositoryPath", () => {
  it.each(["acme/web/extra", "acme/we b"])("rejects %j", (value) => {
    expect(parseRepositoryPath(value, GITHUB_OWNER_PATTERN)).toBeNull();
  });

  it("applies the provider's owner rules", () => {
    expect(parseRepositoryPath("my_org/web", GITHUB_OWNER_PATTERN)).toBeNull();
    expect(
      parseRepositoryPath(" /my_org/web.site/ ", GITEA_OWNER_PATTERN),
    ).toEqual({
      owner: "my_org",
      name: "web.site",
    });
  });
});
