import { describe, expect, it } from "vite-plus/test";
import { buildTangledApiUrl } from "./api-url";

const repositoryDid = "did:plc:sjazesp3pinxlmgju2va46jd";

describe("buildTangledApiUrl", () => {
  it.each([
    "http://api.tangled.org",
    "https://user:secret@api.tangled.org",
    "https://api.tangled.org/path",
    "https://api.tangled.org?query=1",
    "https://api.tangled.org#fragment",
    "https://api.tangled.org:8443",
    "https://127.0.0.1",
    "https://[::1]",
  ])("rejects unsafe or ambiguous API origins: %s", (origin) => {
    expect(() =>
      buildTangledApiUrl(origin, { method: "listBranches", repositoryDid }),
    ).toThrow();
  });

  it("rejects legacy webhook identity as the repository DID", () => {
    expect(() =>
      buildTangledApiUrl("https://api.tangled.org", {
        method: "listBranches",
        repositoryDid: "did:plc:owner/bagend",
      }),
    ).toThrow();
  });

  it("rejects a tag in a branch request", () => {
    expect(() =>
      buildTangledApiUrl("https://api.tangled.org", {
        method: "getRef",
        repositoryDid,
        ref: "refs/tags/v1",
      }),
    ).toThrow();
  });

  it.each([0, 101, 1.5])("rejects invalid page size %s", (limit) => {
    expect(() =>
      buildTangledApiUrl("https://api.tangled.org", {
        method: "listBranches",
        repositoryDid,
        limit,
      }),
    ).toThrow();
  });
});
