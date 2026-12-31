import { afterEach, expect, it, vi } from "vite-plus/test";
import { client, windowId } from "./hono";

afterEach(() => {
  vi.unstubAllGlobals();
});

it("preserves Hono headers and includes credentials and the current window id", async () => {
  const fetch = vi
    .fn<typeof globalThis.fetch>()
    .mockResolvedValue(new Response());
  vi.stubGlobal("fetch", fetch);

  await client.task[":id"].$patch(
    { param: { id: "t1" }, json: { title: "Test" } },
    { headers: { "X-Request-Id": "request-id" } },
  );

  const init = fetch.mock.calls[0]?.[1];
  const headers = new Headers(init?.headers);
  expect(init?.credentials).toBe("include");
  expect(headers.get("X-Kaneo-Window-Id")).toBe(windowId);
  expect(headers.get("X-Request-Id")).toBe("request-id");
  expect(headers.get("Content-Type")).toBe("application/json");
});

it("leaves the content type unset for requests without a body", async () => {
  const fetch = vi
    .fn<typeof globalThis.fetch>()
    .mockResolvedValue(new Response());
  vi.stubGlobal("fetch", fetch);
  await client.project.$get({ query: { workspaceId: "ws_1" } });
  const headers = new Headers(fetch.mock.calls[0]?.[1]?.headers);
  expect(headers.has("Content-Type")).toBe(false);
});
