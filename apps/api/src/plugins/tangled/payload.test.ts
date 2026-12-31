import { describe, expect, it } from "vite-plus/test";
import { validateTangledPayload } from "./payload";

const repository = { full_name: "did:plc:owner/record" };

describe("validateTangledPayload", () => {
  it("distinguishes tag pushes from branch pushes", () => {
    const ref = "refs/tags/v1.0.0";
    expect(validateTangledPayload("push", { ref, repository })).toEqual({
      type: "push",
      ref,
      refType: "tag",
      repositoryFullName: repository.full_name,
    });
  });

  it("accepts a matching pull request resubmission", () => {
    expect(
      validateTangledPayload("pull_request:resubmitted", {
        action: "resubmitted",
        pull_request: {},
        repository,
      }),
    ).toEqual({
      type: "pull_request",
      action: "resubmitted",
      repositoryFullName: repository.full_name,
    });
  });

  it("does not treat the untrusted event header as the body action", () => {
    expect(
      validateTangledPayload("pull_request:created", {
        action: "closed",
        pull_request: {},
        repository,
      }),
    ).toBeNull();
  });

  it("rejects empty branch and tag names", () => {
    for (const ref of ["refs/heads/", "refs/tags/"]) {
      expect(validateTangledPayload("push", { ref, repository })).toBeNull();
    }
  });

  it("rejects whitespace-only repository identifiers", () => {
    expect(
      validateTangledPayload("push", {
        ref: "refs/heads/main",
        repository: { full_name: "   " },
      }),
    ).toBeNull();
  });

  it("rejects malformed pushes and invalid refs", () => {
    expect(
      validateTangledPayload("push", { ref: "main", repository }),
    ).toBeNull();
    expect(
      validateTangledPayload("push", { ref: "refs/heads/main" }),
    ).toBeNull();
    expect(validateTangledPayload("push", null)).toBeNull();
  });
});
