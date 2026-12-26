import { describe, expect, it } from "vite-plus/test";
import { withJsonNotFound } from "./not-found-response";

describe("withJsonNotFound", () => {
  it("keeps a 404 that already has a body", async () => {
    const original = Response.json(
      { message: "Invitation not found", code: "INVITATION_NOT_FOUND" },
      { status: 404 },
    );

    expect(await withJsonNotFound(original)).toBe(original);
  });

  it("keeps other responses", async () => {
    const original = new Response(null, { status: 204 });

    expect(await withJsonNotFound(original)).toBe(original);
  });
});
