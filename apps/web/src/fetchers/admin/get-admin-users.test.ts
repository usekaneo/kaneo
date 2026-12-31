import { expect, it, vi } from "vite-plus/test";
import { getAdminUsers } from "./get-admin-users";

const { get } = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock("@kaneo/libs", () => ({
  client: { admin: { users: { $get: get } } },
}));

it("trims and caps the users search before requesting a later page", async () => {
  get.mockResolvedValueOnce(Response.json({ users: [], total: 0 }));

  await getAdminUsers("  " + "a".repeat(250), 3);

  expect(get).toHaveBeenLastCalledWith({
    query: { search: "a".repeat(200), page: "4", limit: "20" },
  });
});

it("omits a blank users search and surfaces a forbidden first page", async () => {
  get.mockResolvedValueOnce(
    Response.json({ message: "Forbidden", code: "FORBIDDEN" }, { status: 403 }),
  );

  await expect(getAdminUsers("  ", 0)).rejects.toMatchObject({
    name: "HttpError",
    status: 403,
    message: "Forbidden",
    code: "FORBIDDEN",
  });
  expect(get).toHaveBeenLastCalledWith({ query: { page: "1", limit: "20" } });
});
