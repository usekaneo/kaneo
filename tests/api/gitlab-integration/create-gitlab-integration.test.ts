import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

const mocks = vi.hoisted(() => ({
  existingIntegration: vi.fn(),
  updateSet: vi.fn(),
  verifyToken: vi.fn(),
}));

vi.mock("../../../apps/api/src/database", () => ({
  default: {
    query: {
      projectTable: {
        findFirst: async () => ({ id: "project-1" }),
      },
      integrationTable: {
        findMany: async () =>
          [await mocks.existingIntegration()].filter(Boolean),
      },
    },
    update: () => ({
      set: (values: Record<string, unknown>) => {
        mocks.updateSet(values);
        return {
          where: () => ({
            returning: async () => [
              {
                id: "integration-1",
                projectId: "project-1",
                isActive: true,
                createdAt: new Date(),
                updatedAt: new Date(),
              },
            ],
          }),
        };
      },
    }),
  },
}));

vi.mock("../../../apps/api/src/plugins/gitlab/utils/gitlab-api", () => ({
  GitlabApiError: class GitlabApiError extends Error {},
  verifyGitlabToken: mocks.verifyToken,
  createGitlabClient: () => ({ getProject: async () => ({ id: 1 }) }),
}));

const { default: createGitlabIntegration } =
  await import("../../../apps/api/src/gitlab-integration/controllers/create-gitlab-integration");

function savedConfig() {
  const values = mocks.updateSet.mock.calls[0]?.[0] as { config: string };
  return JSON.parse(values.config);
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.verifyToken.mockResolvedValue({ id: 1 });
});

describe("createGitlabIntegration on an existing integration", () => {
  it("keeps stored settings when the repository is connected with a new token", async () => {
    mocks.existingIntegration.mockResolvedValue({
      id: "integration-1",
      projectId: "project-1",
      config: JSON.stringify({
        baseUrl: "https://other.example/",
        accessToken: "old-token",
        tokenType: "private",
        projectPath: "Acme/Web",
        webhookSecret: "existing-secret",
        branchPattern: "custom",
        customBranchRegex: "^feature/(\\d+)",
        commentTaskLinkOnGitlabIssue: false,
        statusTransitions: { onPROpen: "review", onPRMerge: "shipped" },
      }),
    });

    await createGitlabIntegration({
      projectId: "project-1",
      baseUrl: "https://other.example",
      accessToken: "new-token",
      tokenType: "private",
      projectPath: "acme/web",
    });

    expect(mocks.verifyToken).toHaveBeenCalledExactlyOnceWith(
      "https://other.example",
      "new-token",
      "private",
    );
    expect(savedConfig()).toMatchObject({
      accessToken: "new-token",
      webhookSecret: "existing-secret",
      branchPattern: "custom",
      customBranchRegex: "^feature/(\\d+)",
      commentTaskLinkOnGitlabIssue: false,
      statusTransitions: { onPROpen: "review", onPRMerge: "shipped" },
    });
  });
});

describe("createGitlabIntegration input", () => {
  it("rejects a malformed project path with a 400", async () => {
    mocks.existingIntegration.mockResolvedValue(undefined);

    await expect(
      createGitlabIntegration({
        projectId: "project-1",
        baseUrl: "https://gitlab.com",
        accessToken: "token",
        tokenType: "private",
        projectPath: "acme/../web",
      }),
    ).rejects.toMatchObject({ status: 400 });
    expect(mocks.updateSet).not.toHaveBeenCalled();
  });
});

describe("saved GitLab credential destination", () => {
  const input = {
    projectId: "project-1",
    baseUrl: "https://gitlab.example/forge",
    accessToken: undefined,
    tokenType: "private" as const,
    projectPath: "acme/web",
  };

  beforeEach(() => {
    mocks.existingIntegration.mockResolvedValue({
      id: "integration-1",
      projectId: "project-1",
      config: JSON.stringify({
        baseUrl: input.baseUrl,
        accessToken: "saved-secret",
        projectPath: input.projectPath,
      }),
    });
  });

  it.each([
    "https://attacker.example/forge",
    "https://gitlab.example/other",
    "https://gitlab.example:8443/forge",
  ])(
    "rejects changed destination %s before sending the saved credential",
    async (baseUrl) => {
      await expect(
        createGitlabIntegration({ ...input, baseUrl }),
      ).rejects.toMatchObject({
        status: 400,
      });
      expect(mocks.verifyToken).not.toHaveBeenCalled();
      expect(mocks.updateSet).not.toHaveBeenCalled();
    },
  );

  it("reuses the normalized destination and fills missing settings", async () => {
    await createGitlabIntegration({ ...input, baseUrl: `${input.baseUrl}/` });
    expect(mocks.verifyToken).toHaveBeenCalledWith(
      input.baseUrl,
      "saved-secret",
      "private",
    );
    expect(savedConfig()).toMatchObject({
      accessToken: "saved-secret",
      branchPattern: "{slug}-{number}",
      commentTaskLinkOnGitlabIssue: true,
      statusTransitions: { onPROpen: "in-review" },
    });
  });
});
