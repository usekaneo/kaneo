import { describe, expect, it } from "vite-plus/test";
import { gitlabAccessKey, isValidProjectPath } from "./gitlab-access";

describe("GitLab project paths", () => {
  it("rejects a missing group or spaces in a project path", () => {
    expect(isValidProjectPath("project")).toBe(false);
    expect(isValidProjectPath("group/pro ject")).toBe(false);
  });
});

describe("gitlabAccessKey", () => {
  it("changes with the token without containing it", () => {
    const access = {
      baseUrl: "https://gitlab.com",
      tokenType: "private" as const,
      projectPath: "group/project",
    };
    const first = gitlabAccessKey({ ...access, accessToken: "secret-one" });
    const second = gitlabAccessKey({ ...access, accessToken: "secret-two" });
    expect(first).not.toBe(second);
    expect(first).not.toContain("secret-one");
  });
});
