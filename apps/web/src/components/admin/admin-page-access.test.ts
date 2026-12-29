import { readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vite-plus/test";
import { INSTANCE_PERMISSIONS } from "@kaneo/permissions";
import { getAdminPageRedirect } from "./admin-page-access";

const root = "/dashboard/settings/admin";

describe("admin page redirects", () => {
  it("lands full admins on Overview and support on Users", () => {
    expect(getAdminPageRedirect(root, INSTANCE_PERMISSIONS)).toBe(
      `${root}/overview`,
    );
    expect(getAdminPageRedirect(`${root}/`, ["users:read"])).toBe(
      `${root}/users`,
    );
  });

  it("redirects support away from role management", () => {
    expect(getAdminPageRedirect(`${root}/roles`, ["users:read"])).toBe(
      `${root}/users`,
    );
  });

  it("requires instance settings and audit access for webhooks", () => {
    expect(
      getAdminPageRedirect(`${root}/webhooks`, ["instance:settings"]),
    ).toBe(`${root}/settings`);
    expect(
      getAdminPageRedirect(`${root}/webhooks`, [
        "instance:settings",
        "audit:read",
      ]),
    ).toBeNull();
  });

  it("keeps allowed pages and sends accounts without a page to account settings", () => {
    expect(getAdminPageRedirect(`${root}/users`, ["users:read"])).toBeNull();
    expect(getAdminPageRedirect(`${root}/users`, ["system:read"])).toBe(
      `${root}/system`,
    );
    expect(getAdminPageRedirect(root, ["users:create"])).toBe(
      "/dashboard/settings/account/information",
    );
  });
});

// A page missing from the list silently redirects everyone to Overview.
const pages = readdirSync(
  join(
    import.meta.dirname,
    "../../routes/_layout/_authenticated/dashboard/settings/admin",
  ),
)
  .map((file) => file.replace(/\.tsx$/, ""))
  .filter((page) => page !== "index");

it.each(pages)("lets an administrator open the %s page", (page) => {
  expect(
    getAdminPageRedirect(`${root}/${page}`, INSTANCE_PERMISSIONS),
  ).toBeNull();
});
