import { expect, it } from "vite-plus/test";
import { createUniqueWorkspaceSlug } from "./create-workspace-slug";

it("avoids a reserved route on HTTP origins without crypto.randomUUID", () => {
  const original = Object.getOwnPropertyDescriptor(crypto, "randomUUID");
  Object.defineProperty(crypto, "randomUUID", {
    value: undefined,
    configurable: true,
  });
  try {
    expect(createUniqueWorkspaceSlug("api", [])).toMatch(/^api-[0-9a-f]{12}$/);
  } finally {
    if (original) Object.defineProperty(crypto, "randomUUID", original);
    else delete (crypto as { randomUUID?: unknown }).randomUUID;
  }
});
