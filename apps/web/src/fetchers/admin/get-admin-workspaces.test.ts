import { expect, it, vi } from "vite-plus/test";
import { getAdminWorkspaces } from "./get-admin-workspaces";

const { get } = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock("@kaneo/libs", () => ({
  client: { admin: { workspaces: { $get: get } } },
}));

it("trims and caps the workspaces search before requesting a later page", async () => {
  get.mockResolvedValueOnce(Response.json({ workspaces: [], total: 0 }));

  await getAdminWorkspaces("  " + "a".repeat(250), 3);

  expect(get).toHaveBeenLastCalledWith({
    query: { search: "a".repeat(200), page: "4", limit: "20" },
  });
});

it("omits a blank workspaces search and surfaces a forbidden first page", async () => {
  get.mockResolvedValueOnce(
    Response.json({ message: "Forbidden", code: "FORBIDDEN" }, { status: 403 }),
  );

  await expect(getAdminWorkspaces("  ", 0)).rejects.toMatchObject({
    name: "HttpError",
    status: 403,
    message: "Forbidden",
    code: "FORBIDDEN",
  });
  expect(get).toHaveBeenLastCalledWith({ query: { page: "1", limit: "20" } });
});
