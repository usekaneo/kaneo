import { afterEach, expect, it, vi } from "vite-plus/test";
import { getAdminAccess } from "./get-admin-access";

afterEach(() => {
  vi.restoreAllMocks();
});

it("distinguishes a failed access lookup from the permissions returned on retry", async () => {
  vi.spyOn(globalThis, "fetch")
    .mockResolvedValueOnce(
      Response.json({ message: "Bad gateway" }, { status: 502 }),
    )
    .mockResolvedValueOnce(Response.json({ permissions: ["users:read"] }));

  await expect(getAdminAccess()).rejects.toMatchObject({
    name: "HttpError",
    status: 502,
    message: "Bad gateway",
  });
  await expect(getAdminAccess()).resolves.toEqual(["users:read"]);
});
