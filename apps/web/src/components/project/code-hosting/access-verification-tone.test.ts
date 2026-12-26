import { expect, it } from "vite-plus/test";
import { isAccessVerified } from "./access-verification-tone";

it("denies access when an installed integration lacks required permissions", () => {
  expect(
    isAccessVerified({
      isInstalled: true,
      hasRequiredPermissions: false,
      message: "Missing permissions",
    }),
  ).toBe(false);
});
