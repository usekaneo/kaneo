import { describe, expect, it, vi } from "vite-plus/test";

import { imageSource } from "./authed-image";

vi.mock("./session", () => ({ sessionStore: {} }));
vi.mock("./i18n", () => ({ i18n: {} }));

const bearer = {
  serverUrl: "https://kaneo.example.com/",
  credentialType: "bearer" as const,
  token: "abc123",
};

describe("imageSource", () => {
  it("sends the bearer token with an image from the instance", () => {
    expect(
      imageSource("https://kaneo.example.com/api/asset/img_1", bearer),
    ).toEqual({
      uri: "https://kaneo.example.com/api/asset/img_1",
      headers: { Authorization: "Bearer abc123" },
    });
  });

  it("sends the API key header for an API key session", () => {
    expect(
      imageSource("https://kaneo.example.com/api/asset/img_1", {
        ...bearer,
        credentialType: "apiKey",
      }).headers,
    ).toEqual({ "x-api-key": "abc123" });
  });

  it("sends no credentials to an image hosted elsewhere", () => {
    expect(imageSource("https://cdn.example.org/cat.png", bearer)).toEqual({
      uri: "https://cdn.example.org/cat.png",
    });
  });

  it("sends no credentials to other routes on the instance", () => {
    expect(
      imageSource("https://kaneo.example.com/api/device/page", bearer),
    ).toEqual({ uri: "https://kaneo.example.com/api/device/page" });
  });

  it("sends no credentials to a host that only starts with the instance name", () => {
    expect(
      imageSource("https://kaneo.example.com.evil.test/a.png", bearer),
    ).toEqual({ uri: "https://kaneo.example.com.evil.test/a.png" });
  });

  it("sends no credentials without a session", () => {
    expect(
      imageSource("https://kaneo.example.com/api/asset/img_1", null),
    ).toEqual({ uri: "https://kaneo.example.com/api/asset/img_1" });
  });
});
