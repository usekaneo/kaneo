import { expect, it, vi } from "vite-plus/test";
import type { ImageOwner } from "./image-owner";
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
  let current: typeof session | null = session;
  const load = vi.fn(async () => "image");
  const cache = createTaskImageCache(
    "task",
    session,
    load,
    () => current,
    2,
    10,
  );
  await cache.load(asset);
  await cache.load(asset + "b");
  await cache.load(asset);
  await cache.load(asset + "c");
  await cache.load(asset);
  expect(load).toHaveBeenCalledTimes(3);
  await cache.load(asset + "b");
  expect(load).toHaveBeenCalledTimes(4);
  current = { ...session, token: "new" };
  expect(await cache.load(asset)).toBeNull();
  current = null;
  expect(await cache.load(asset)).toBeNull();
  current = session;
  const next = createTaskImageCache("other", session, load, () => session);
  await next.load(asset);
  expect(next.key).not.toBe(cache.key);
  expect(next.key).not.toContain(session.token);
  expect(load).toHaveBeenCalledTimes(5);
  cache.clear();
  await cache.load(asset);
  expect(load).toHaveBeenCalledTimes(6);
});

it("bounds encoded size and drops cancelled or failed loads", async () => {
  const load = vi
    .fn(async (): Promise<string | null> => "large")
    .mockResolvedValueOnce(null);
  const cache = createTaskImageCache(
    "task",
    session,
    load,
    () => session,
    8,
    4,
  );
  expect(await cache.load(asset)).toBeNull();
  expect(await cache.load(asset)).toBe("large");
  expect(await cache.load(asset)).toBe("large");
  expect(load).toHaveBeenCalledTimes(3);
  const pending = cache.load(asset);
  cache.clear();
  expect(await pending).toBeNull();
});

it("retains cached and pending images across a profile edit", async () => {
  let current = session;
  const load = vi.fn(async () => "image");
  const cache = createTaskImageCache("task", session, load, () => current);
  const pending = cache.load(asset);
  current = { ...session, userName: "Renamed", userEmail: "new@example.com" };
  expect(await pending).toBe("image");
  expect(await cache.load(asset)).toBe("image");
  expect(load).toHaveBeenCalledOnce();
});

it.each([
  { userId: "another" },
  { token: "rotated" },
  { serverUrl: "https://other.example" },
  { credentialType: "apiKey" as const },
  null,
])(
  "rejects cached, queued and unfinished images after an ownership change %o",
  async (change) => {
    let current: ImageOwner | null = session;
    const load = vi.fn(async () => "image");
    const cache = createTaskImageCache("task", session, load, () => current);
    await cache.load(asset);
    const pending = ["a", "b", "c"].map((id) => cache.load(asset + id));
    current = change && { ...session, ...change };
    expect(await cache.load(asset)).toBeNull();
    expect(await Promise.all(pending)).toEqual([null, null, null]);
    expect(load).toHaveBeenCalledTimes(3);
  },
);

it("clears the queue before aborting active requests and discards late results", async () => {
  let finish!: (data: string) => void;
  const slow = new Promise<string>((resolve) => {
    finish = resolve;
  });
  const load = vi
    .fn(async () => "fresh")
    .mockReturnValueOnce(slow)
    .mockReturnValueOnce(slow);
  const cache = createTaskImageCache("task", session, load, () => session);
  const pending = ["a", "b", "c"].map((id) => cache.load(asset + id));
  cache.clear();
  expect(await Promise.all(pending)).toEqual([null, null, null]);
  expect(load).toHaveBeenCalledTimes(2);
  finish("stale");
  await slow;
  expect(await cache.load(asset + "a")).toBe("fresh");
});

it("skips queued images cancelled in the same viewport update", async () => {
  const load = vi.fn((uri: string) =>
    uri === "visible" ? Promise.resolve(uri) : new Promise<string>(() => {}),
  );
  const cache = createTaskImageCache("task", session, load, () => session);
  const controllers = Array.from({ length: 4 }, () => new AbortController());
  const pending = controllers.map((controller, i) =>
    cache.load(String(i), controller.signal),
  );
  const visible = cache.load("visible");
  for (const controller of controllers) controller.abort();

  expect(await Promise.all(pending)).toEqual([null, null, null, null]);
  expect(await visible).toBe("visible");
  expect(load.mock.calls.map(([uri]) => uri)).toEqual(["0", "1", "visible"]);
});
