import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vite-plus/test";
import verifyGiteaAccess from "../../../apps/api/src/gitea-integration/controllers/verify-gitea-access";

const request = vi.hoisted(() => vi.fn());
vi.mock("../../../apps/api/src/import/destination-fetch", () => ({
  destinationFetch: request,
}));

const input = {
  baseUrl: "https://gitea.example",
  accessToken: "token",
  repositoryOwner: "owner",
  repositoryName: "repo",
};
const user = { id: 1, login: "owner" };

beforeEach(() => {
  vi.stubEnv("KANEO_ALLOW_PRIVATE_WEBHOOK_DESTINATIONS", "true");
  request.mockReset();
});
afterEach(() => vi.unstubAllEnvs());

describe("verifyGiteaAccess", () => {
  it("recognizes push access to a private repository", async () => {
    request
      .mockResolvedValueOnce(Response.json(user))
      .mockResolvedValueOnce(
        Response.json({ private: true, permissions: { push: true } }),
      );
    expect(await verifyGiteaAccess(input)).toMatchObject({
      isInstalled: true,
      hasRequiredPermissions: true,
      repositoryExists: true,
      repositoryPrivate: true,
      missingPermissions: [],
      failureReason: null,
    });
  });

  it("rejects HTML returned by a non-Gitea server", async () => {
    request.mockResolvedValueOnce(new Response("<html>Login</html>"));
    expect(await verifyGiteaAccess(input)).toMatchObject({
      isInstalled: false,
      failureReason: "not_a_gitea_instance",
    });
  });

  it("refuses a redirect after token verification", async () => {
    request
      .mockResolvedValueOnce(Response.json(user))
      .mockResolvedValueOnce(new Response(null, { status: 301 }));
    expect(await verifyGiteaAccess(input)).toMatchObject({
      isInstalled: false,
      failureReason: "redirected",
      message: expect.stringContaining("301"),
    });
    expect(request).toHaveBeenLastCalledWith(
      "https://gitea.example/api/v1/repos/owner/repo",
      expect.objectContaining({ redirect: "manual" }),
    );
  });

  it("identifies a missing repository after a valid token", async () => {
    request
      .mockResolvedValueOnce(Response.json(user))
      .mockResolvedValueOnce(new Response(null, { status: 404 }));
    expect(await verifyGiteaAccess(input)).toMatchObject({
      isInstalled: false,
      failureReason: "repository_not_found",
    });
  });

  it("treats a missing user endpoint as a non-Gitea server", async () => {
    request.mockResolvedValueOnce(new Response(null, { status: 404 }));
    expect(await verifyGiteaAccess(input)).toMatchObject({
      isInstalled: false,
      failureReason: "not_a_gitea_instance",
    });
    expect(request).toHaveBeenCalledOnce();
  });
});
