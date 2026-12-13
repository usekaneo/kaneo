import { expect, it, vi } from "vite-plus/test";
import { createTaskImageCache } from "./task-image-cache";

const session = {
  userId: "user",
  userName: "User",
  userEmail: "",
  token: "secret",
  credentialType: "bearer" as const,
  serverUrl: "https://kaneo.example",
};
const asset = session.serverUrl + "/api/asset/1";

it("reuses only the most recent images within a task and session", async () => {
  const load = vi.fn(async () => "image");
  const cache = createTaskImageCache("task", session, load, 2, 10);
  await cache.load(asset, session);
  await cache.load(asset + "b", session);
  await cache.load(asset, session);
  await cache.load(asset + "c", session);
  await cache.load(asset, session);
  expect(load).toHaveBeenCalledTimes(3);
  await cache.load(asset + "b", session);
  expect(load).toHaveBeenCalledTimes(4);
  expect(await cache.load(asset, { ...session, token: "new" })).toBeNull();
  expect(await cache.load(asset, null)).toBeNull();
  const next = createTaskImageCache("other", session, load);
  await next.load(asset, session);
  expect(next.key).not.toBe(cache.key);
  expect(next.key).not.toContain(session.token);
  expect(load).toHaveBeenCalledTimes(5);
  cache.clear();
  await cache.load(asset, session);
  expect(load).toHaveBeenCalledTimes(6);
});

it("bounds encoded size and drops cancelled or failed loads", async () => {
  const load = vi
    .fn(async (): Promise<string | null> => "large")
    .mockResolvedValueOnce(null);
  const cache = createTaskImageCache("task", session, load, 8, 4);
  expect(await cache.load(asset, session)).toBeNull();
  expect(await cache.load(asset, session)).toBe("large");
  expect(await cache.load(asset, session)).toBe("large");
  expect(load).toHaveBeenCalledTimes(3);
  const pending = cache.load(asset, session);
  cache.clear();
  expect(await pending).toBeNull();
});
