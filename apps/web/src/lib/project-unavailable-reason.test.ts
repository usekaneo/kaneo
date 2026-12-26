import { describe, expect, it } from "vite-plus/test";
import { HttpError } from "./http-error";
import { getProjectUnavailableReason } from "./project-unavailable-reason";

describe("getProjectUnavailableReason", () => {
  it("ignores other failures so they keep their own handling", () => {
    expect(getProjectUnavailableReason(new HttpError(500, "boom"))).toBeNull();
    expect(getProjectUnavailableReason(new Error("offline"))).toBeNull();
    expect(getProjectUnavailableReason(null)).toBeNull();
  });
});
