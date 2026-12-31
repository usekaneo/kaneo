import { describe, expect, it } from "vite-plus/test";
import { sanitizeAuditMetadata } from "./sanitize-audit-metadata";

describe("sanitizeAuditMetadata", () => {
  it("drops credential-like keys at any depth", () => {
    expect(
      sanitizeAuditMetadata({
        expiresAt: new Date("2026-11-01T00:00:00Z"),
        password: "hunter2",
        newPassword: "hunter3",
        sessionToken: "abc",
        nested: { apiKey: "kn_1", api_key: "kn_2", key: "k", secret: "s" },
        list: [{ token: "t", role: "admin" }],
      }),
    ).toEqual({
      expiresAt: "2026-11-01T00:00:00.000Z",
      nested: {},
      list: [{ role: "admin" }],
    });
  });
});
