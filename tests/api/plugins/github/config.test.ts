import { describe, expect, it } from "vite-plus/test";
import { validateGitHubConfig } from "../../../../apps/api/src/plugins/github/config";

describe("github config", () => {
  it("validates valid config", async () => {
    await expect(
      validateGitHubConfig({
        repositoryOwner: "usekaneo",
        repositoryName: "kaneo",
        installationId: 42,
        branchPattern: "{slug}-{number}",
      }),
    ).resolves.toEqual({ valid: true });
  });

  it("reports validation errors for invalid config", async () => {
    const result = await validateGitHubConfig({
      repositoryOwner: "usekaneo",
      installationId: "bad",
    });

    expect(result.valid).toBe(false);
    expect(result.errors?.length).toBeGreaterThan(0);
  });
});
