import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";

beforeEach(() => vi.resetModules());
afterEach(() => window.history.replaceState(null, "", "/"));

it("takes GitHub's code out of the address as soon as it loads", async () => {
  const path = "/dashboard/settings/admin/github-app";
  window.history.replaceState(null, "", `${path}?code=one-time&state=abc`);
  const { setupReturn } = await import("./setup-return");
  expect(setupReturn).toEqual({ code: "one-time", state: "abc" });
  expect(window.location.href).not.toContain("one-time");
  expect(window.location.pathname).toBe(path);
});

it("leaves other pages alone", async () => {
  window.history.replaceState(null, "", "/auth/sign-in?code=keep");
  const { setupReturn } = await import("./setup-return");
  expect(setupReturn).toEqual({});
  expect(window.location.search).toBe("?code=keep");
});
