import { expect, it, vi } from "vite-plus/test";
import { getAdminAuditLog } from "./get-admin-audit-log";

const { get } = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock("@kaneo/libs", () => ({
  client: { admin: { "audit-log": { $get: get } } },
}));

it("filters the audit log by category and maps the zero-based page", async () => {
  get.mockResolvedValueOnce(Response.json({ entries: [], total: 0 }));

  await getAdminAuditLog("workspace", 2);

  expect(get).toHaveBeenLastCalledWith({
    query: { action: "workspace", page: "3", limit: "25" },
  });
});

it("omits an empty action and surfaces a forbidden first page", async () => {
  get.mockResolvedValueOnce(
    Response.json({ message: "Forbidden" }, { status: 403 }),
  );

  await expect(getAdminAuditLog("", 0)).rejects.toMatchObject({
    name: "HttpError",
    status: 403,
    message: "Forbidden",
  });
  expect(get).toHaveBeenLastCalledWith({ query: { page: "1", limit: "25" } });
});
