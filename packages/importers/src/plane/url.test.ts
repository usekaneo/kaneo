import { describe, expect, it } from "vite-plus/test";
import { MISSING_WORKSPACE_MESSAGE, parsePlaneUrl } from "./url.js";

describe("parsePlaneUrl", () => {
  it.each(["  APP.PLANE.SO/acme?tab=all#top  ", "https://plane.so/acme"])(
    "maps the cloud URL %s to api.plane.so",
    (url) => {
      expect(parsePlaneUrl(url)).toEqual({
        apiBaseUrl: "https://api.plane.so",
        workspaceSlug: "acme",
      });
    },
  );

  it.each([
    ["http://localhost:8080/my-team/", "http://localhost:8080", "my-team"],
    [
      "https://plane.example.com/api/v1/workspaces/ops/projects/",
      "https://plane.example.com",
      "ops",
    ],
    [
      "https://plane.example.com/caf%C3%A9",
      "https://plane.example.com",
      "café",
    ],
  ])("keeps the self-hosted origin for %s", (url, apiBaseUrl, slug) => {
    expect(parsePlaneUrl(url)).toEqual({ apiBaseUrl, workspaceSlug: slug });
  });

  it("prefers an explicit workspace slug", () => {
    expect(
      parsePlaneUrl("https://plane.example.com/other/projects", " /acme/ "),
    ).toEqual({
      apiBaseUrl: "https://plane.example.com",
      workspaceSlug: "acme",
    });
  });

  it("assumes Plane Cloud when only a slug is given", () => {
    expect(parsePlaneUrl("", "acme")).toEqual({
      apiBaseUrl: "https://api.plane.so",
      workspaceSlug: "acme",
    });
  });

  it.each([
    "https://api.plane.so",
    "https://plane.example.com/god-mode/general",
    "https://app.plane.so/sign-in",
    "https://plane.example.com/api/v1/users/me/",
    "   ",
    "ftp://plane.example.com/acme",
    "https://",
  ])("asks for a workspace URL when %j has no slug", (url) => {
    expect(() => parsePlaneUrl(url)).toThrow(MISSING_WORKSPACE_MESSAGE);
  });
});
