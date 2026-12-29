import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vite-plus/test";
import verifyGithubInstallation from "../../../apps/api/src/github-integration/controllers/verify-github-installation";

const m = vi.hoisted(() => ({
  app: vi.fn(),
  installation: vi.fn(),
  client: vi.fn(),
  repo: vi.fn(),
}));
vi.mock("../../../apps/api/src/instance-github/get-saved-github-app", () => ({
  getSavedGithubApp: async () => null,
}));
vi.mock("../../../apps/api/src/plugins/github/utils/github-app", () => ({
  getGithubApp: m.app,
}));

const input = { repositoryOwner: "usekaneo", repositoryName: "kaneo" };
const missing = { status: 404 };

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("GITHUB_APP_NAME", "kaneo-app");
  m.app.mockReturnValue({
    octokit: { rest: { apps: { getRepoInstallation: m.installation } } },
    getInstallationOctokit: m.client,
  });
  m.installation.mockResolvedValue({
    data: { id: 4242, permissions: { issues: "write" } },
  });
  m.client.mockResolvedValue({ rest: { repos: { get: m.repo } } });
  m.repo.mockResolvedValue({
    data: { id: 99, private: true, owner: { id: 555, login: "usekaneo" } },
  });
});
afterEach(() => vi.unstubAllEnvs());

describe("verifyGithubInstallation", () => {
  it("fails before provider lookup when the app is unavailable", async () => {
    m.app.mockReturnValue(null);
    await expect(verifyGithubInstallation(input)).rejects.toMatchObject({
      status: 500,
    });
    expect(m.installation).not.toHaveBeenCalled();
  });

  it("verifies write access with the repository's installation client", async () => {
    expect(await verifyGithubInstallation(input)).toMatchObject({
      isInstalled: true,
      installationId: 4242,
      repositoryExists: true,
      repositoryPrivate: true,
      permissions: { issues: "write" },
      hasRequiredPermissions: true,
      missingPermissions: [],
      settingsUrl: "https://github.com/settings/installations/4242",
      installationUrl:
        "https://github.com/apps/kaneo-app/installations/new/permissions?target_id=555",
    });
    expect(m.client).toHaveBeenCalledWith(4242);
    expect(m.repo).toHaveBeenCalledWith({ owner: "usekaneo", repo: "kaneo" });
  });

  it.each([{ issues: "read" }, undefined])(
    "denies issue writes for insufficient permissions %j",
    async (permissions) => {
      m.installation.mockResolvedValue({ data: { id: 4242, permissions } });
      expect(await verifyGithubInstallation(input)).toMatchObject({
        isInstalled: true,
        permissions: permissions ?? null,
        hasRequiredPermissions: false,
        missingPermissions: ["issues"],
        installationUrl: expect.stringContaining("target_id=555"),
      });
    },
  );

  it("offers installation when GitHub has no matching app", async () => {
    m.installation.mockRejectedValue(missing);
    expect(await verifyGithubInstallation(input)).toMatchObject({
      isInstalled: false,
      installationId: null,
      repositoryExists: null,
      repositoryPrivate: null,
      hasRequiredPermissions: false,
      installationUrl:
        "https://github.com/apps/kaneo-app/installations/new/permissions",
      settingsUrl: "https://github.com/apps/kaneo-app",
    });
    expect(m.client).not.toHaveBeenCalled();
  });

  it("keeps the installation when the repository is inaccessible", async () => {
    vi.stubEnv("GITHUB_APP_NAME", undefined);
    m.repo.mockRejectedValue(missing);
    expect(await verifyGithubInstallation(input)).toMatchObject({
      isInstalled: true,
      installationId: 4242,
      repositoryExists: false,
      repositoryPrivate: null,
      hasRequiredPermissions: false,
      settingsUrl: "https://github.com/settings/installations/4242",
      installationUrl: undefined,
    });
  });

  it("distinguishes an upstream outage from a missing installation", async () => {
    m.installation.mockRejectedValue({ status: 503 });
    await expect(verifyGithubInstallation(input)).rejects.toMatchObject({
      status: 500,
    });
  });

  it("stops before repository lookup if token exchange fails", async () => {
    m.client.mockRejectedValue(new Error("token exchange failed"));
    await expect(verifyGithubInstallation(input)).rejects.toMatchObject({
      status: 500,
    });
    expect(m.repo).not.toHaveBeenCalled();
  });
});
