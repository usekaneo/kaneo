import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import verifyGitlabAccess from "../../../apps/api/src/gitlab-integration/controllers/verify-gitlab-access";
import { GitlabApiError } from "../../../apps/api/src/plugins/gitlab/utils/gitlab-api";

const m = vi.hoisted(() => ({ verify: vi.fn(), project: vi.fn() }));
vi.mock(
  "../../../apps/api/src/plugins/gitlab/utils/gitlab-api",
  async (importOriginal) => ({
    ...(await importOriginal<
      typeof import("../../../apps/api/src/plugins/gitlab/utils/gitlab-api")
    >()),
    verifyGitlabToken: m.verify,
    createGitlabClient: () => ({ getProject: m.project }),
  }),
);

const input = {
  baseUrl: "https://gitlab.com/",
  accessToken: "token",
  tokenType: "private" as const,
  projectPath: "/acme/web/",
};

beforeEach(() => {
  vi.resetAllMocks();
});

describe("verifyGitlabAccess", () => {
  it.each([
    { baseUrl: "https://gitlab.example.com/?next=/admin" },
    { projectPath: "web" },
  ])("rejects %j before sending credentials", async (change) => {
    await expect(
      verifyGitlabAccess({ ...input, ...change }),
    ).rejects.toMatchObject({
      status: 400,
    });
    expect(m.verify).not.toHaveBeenCalled();
    expect(m.project).not.toHaveBeenCalled();
  });

  it("uses the normalized project and checks group access", async () => {
    m.project.mockResolvedValue({
      visibility: "private",
      permissions: {
        project_access: { access_level: 20 },
        group_access: { access_level: 30 },
      },
    });
    expect(await verifyGitlabAccess(input)).toMatchObject({
      projectExists: true,
      hasRequiredPermissions: true,
    });
    expect(m.project).toHaveBeenCalledWith("acme/web");
  });

  it("requires Developer access when a project reports a lower role", async () => {
    m.project.mockResolvedValue({
      permissions: { project_access: { access_level: 20 } },
    });
    expect(await verifyGitlabAccess(input)).toMatchObject({
      hasRequiredPermissions: false,
      missingPermissions: ["Developer"],
    });
  });

  it.each([401, 403])(
    "reports HTTP %i as an integration auth failure",
    async (status) => {
      m.verify.mockRejectedValue(
        new GitlabApiError("Rejected", status, "HTTP_ERROR"),
      );
      await expect(verifyGitlabAccess(input)).rejects.toMatchObject({
        status: 401,
        code: "INTEGRATION_AUTH_FAILED",
      });
    },
  );
});
