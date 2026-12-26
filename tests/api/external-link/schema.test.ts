import { describe, expect, it } from "vite-plus/test";
import {
  createExternalLinkBody,
  updateExternalLinkBody,
} from "../../../apps/api/src/external-link/schema";

describe("manual resource URL validation", () => {
  it.each([
    "http://example.com",
    "HtTp://example.com",
    "ftp://example.com",
    "obsidian://open?vault=Agents&file=%2B%2F2026-08-23%20Notes",
  ])("accepts %s", (url) => {
    expect(createExternalLinkBody.safeParse({ url }).success).toBe(true);
  });

  it.each([
    "javascript:alert(1)",
    "JavaScript:alert(1)",
    " javascript:alert(1)",
    "java\tscript:alert(1)",
    "data:text/plain,test",
    "vbscript:msgbox(1)",
    "file:///etc/passwd",
    "blob:https://example.com/uuid",
    "not a URL",
  ])("rejects %s", (url) => {
    expect(createExternalLinkBody.safeParse({ url }).success).toBe(false);
  });
});

describe("pull request links", () => {
  it("defaults to a resource link", () => {
    expect(
      createExternalLinkBody.parse({ url: "https://example.com" }).resourceType,
    ).toBe("url");
  });

  it("requires an HTTP or HTTPS URL for pull request links", () => {
    expect(
      createExternalLinkBody.safeParse({
        url: "obsidian://open",
        resourceType: "pull_request",
      }).success,
    ).toBe(false);
  });

  it.each([
    { resourceType: "issue" },
    { resourceType: "pull_request", metadata: { state: "merged" } },
  ])("rejects %j", (extra) => {
    expect(
      createExternalLinkBody.safeParse({ url: "https://example.com", ...extra })
        .success,
    ).toBe(false);
  });

  it("requires something to update", () => {
    expect(updateExternalLinkBody.safeParse({}).success).toBe(false);
    expect(updateExternalLinkBody.safeParse({ title: "PR" }).success).toBe(
      true,
    );
  });
});
