import { afterEach, expect, it, vi } from "vite-plus/test";
import { resolveAvatarSrc } from "./resolve-avatar-src";

afterEach(() => {
  vi.unstubAllEnvs();
});

it("rewrites uploaded avatars only when resolving the API origin", () => {
  vi.stubEnv("VITE_API_URL", "https://api.example.com");
  expect(resolveAvatarSrc("/api/user/avatar/abc123")).toBe(
    "https://api.example.com/api/user/avatar/abc123",
  );
  const external = "https://avatars.githubusercontent.com/u/1";
  expect(resolveAvatarSrc(external)).toBe(external);
});
