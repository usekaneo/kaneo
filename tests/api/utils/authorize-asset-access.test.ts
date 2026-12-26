import type { Context } from "hono";
import { HTTPException } from "hono/http-exception";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

const { resolve, validate, access } = vi.hoisted(() => ({
  resolve: vi.fn(),
  validate: vi.fn(),
  access: vi.fn(),
}));
vi.mock("../../../apps/api/src/utils/workspace-permission-grants", () => ({
  workspacePermissionGrants: async () => ({ allows: () => true }),
}));
vi.mock("../../../apps/api/src/project-access/assert-project-access", () => ({
  assertProjectAccess: access,
}));
vi.mock("../../../apps/api/src/utils/authenticate-api-request", () => ({
  resolveAssetBearerOrCookie: resolve,
}));
vi.mock("../../../apps/api/src/utils/validate-workspace-access", () => ({
  validateWorkspaceAccess: validate,
}));

import { authorizeAssetAccess } from "../../../apps/api/src/utils/authorize-asset-access";

const context = {} as Context;
const asset = {
  workspaceId: "workspace",
  projectId: "project",
  isPublic: true,
  surface: "description",
  createdBy: "member",
};

describe("authorizeAssetAccess", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    resolve.mockResolvedValue({ userId: "member" });
  });

  it("serves public descriptions without credentials or project membership", async () => {
    resolve.mockRejectedValue(new HTTPException(401));
    access.mockRejectedValue(new HTTPException(403));
    await authorizeAssetAccess(context, asset);
    expect(resolve).not.toHaveBeenCalled();
    expect(access).not.toHaveBeenCalled();
  });

  it("requires credentials for private descriptions", async () => {
    resolve.mockRejectedValue(new HTTPException(401));
    await expect(
      authorizeAssetAccess(context, { ...asset, isPublic: false }),
    ).rejects.toMatchObject({ status: 401 });
  });

  it("conceals an asset with no visibility flag from non-members", async () => {
    resolve.mockResolvedValue({ userId: "outsider" });
    validate.mockRejectedValue(new HTTPException(404));
    await expect(
      authorizeAssetAccess(context, { ...asset, isPublic: null }),
    ).rejects.toMatchObject({ status: 404 });
    expect(validate).toHaveBeenCalledWith("outsider", "workspace", undefined, {
      notFoundMessage: "Asset not found",
    });
  });

  it("treats unknown public-project surfaces as private", async () => {
    const unknown = { ...asset, surface: "unknown" };
    resolve.mockRejectedValueOnce(new HTTPException(401));
    await expect(authorizeAssetAccess(context, unknown)).rejects.toMatchObject({
      status: 401,
    });
    await authorizeAssetAccess(context, unknown);
    expect(access).toHaveBeenCalledWith("member", "project");
  });

  it.each(["draft", "draft-pending"])(
    "keeps %s uploads private to the uploader even in public projects",
    async (surface) => {
      const draft = { ...asset, surface };
      await expect(
        authorizeAssetAccess(context, { ...draft, createdBy: "other" }),
      ).rejects.toMatchObject({ status: 403 });
      await authorizeAssetAccess(context, draft);
      resolve.mockResolvedValueOnce({ userId: "outsider" });
      validate.mockRejectedValueOnce(new HTTPException(404));
      await expect(authorizeAssetAccess(context, draft)).rejects.toMatchObject({
        status: 404,
      });
    },
  );

  it.each(["description", "comment", "draft"])(
    "enforces project restrictions for %s assets",
    async (surface) => {
      access.mockRejectedValue(new HTTPException(403));
      await expect(
        authorizeAssetAccess(context, { ...asset, surface, isPublic: false }),
      ).rejects.toMatchObject({ status: 403 });
      expect(access).toHaveBeenCalledWith("member", "project");
    },
  );
});
