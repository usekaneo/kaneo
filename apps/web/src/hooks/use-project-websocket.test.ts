import { windowId } from "@kaneo/libs";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { getWsUrl } from "./use-project-websocket";

describe("getWsUrl", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("uses wss for HTTPS without repeating an existing /api suffix", () => {
    vi.stubEnv("VITE_API_URL", "https://example.com/api");
    expect(getWsUrl("p1")).toBe(
      `wss://example.com/api/ws/p1?windowId=${windowId}`,
    );
  });

  it("uses ws for HTTP, trims trailing slashes and encodes the project ID", () => {
    vi.stubEnv("VITE_API_URL", "http://localhost:1337///");
    expect(getWsUrl("a b/c?d")).toBe(
      `ws://localhost:1337/api/ws/a%20b%2Fc%3Fd?windowId=${windowId}`,
    );
  });
});
