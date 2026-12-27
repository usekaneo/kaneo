import {
  QueryClient,
  QueryObserver,
  queryOptions,
} from "@tanstack/react-query";
import { afterEach, expect, it, vi } from "vite-plus/test";
import { loadFullBoard } from "./board";
import { onSessionExpired } from "./client";

vi.mock("../i18n", () => ({ i18n: { t: (key: string) => key } }));
vi.mock("../session", () => ({
  sessionStore: {
    get: () => ({
      session: { serverUrl: "https://kaneo.example", token: "test" },
    }),
  },
}));

const board = {
  id: "p",
  name: "Project",
  slug: "project",
  workspaceId: "w",
  columns: [],
  archivedTasks: [],
  plannedTasks: [],
};
const load = vi.fn(loadFullBoard);
const options = queryOptions({
  queryKey: ["board", board.id],
  queryFn: ({ signal }) => load(board.id, signal),
  retry: 1,
  retryDelay: 0,
});

afterEach(() => {
  load.mockClear();
  vi.unstubAllGlobals();
});

it("keeps a shared load alive for a second observer and retries a real failure", async () => {
  const client = new QueryClient();
  const first = new QueryObserver(client, options);
  const peer = new QueryObserver(client, options);
  const fetch = vi
    .fn<typeof globalThis.fetch>()
    .mockRejectedValueOnce(new Error("connection lost"))
    .mockResolvedValueOnce(Response.json({ data: board }));
  vi.stubGlobal("fetch", fetch);
  const leave = first.subscribe(() => {});
  const stop = peer.subscribe(() => {});
  try {
    leave();
    expect(fetch.mock.calls[0][1]?.signal?.aborted).toBe(false);
    await expect(peer.getCurrentQuery().promise).resolves.toEqual(board);
    expect(fetch).toHaveBeenCalledTimes(2);
  } finally {
    stop();
    client.clear();
  }
});

it("aborts a refresh on the last unsubscribe and ignores a late 401 body", async () => {
  const client = new QueryClient();
  client.setQueryData(options.queryKey, board);
  const expired = vi.fn();
  const remove = onSessionExpired(expired);
  const response = new Response("{}", { status: 401 });
  vi.spyOn(response, "text").mockImplementation(async () => {
    stop();
    return "{}";
  });
  const fetch = vi
    .fn<typeof globalThis.fetch>()
    .mockResolvedValueOnce(response)
    .mockResolvedValueOnce(new Response("{}", { status: 401 }));
  vi.stubGlobal("fetch", fetch);
  const stop = new QueryObserver(client, options).subscribe(() => {});
  try {
    await expect(load.mock.results[0].value).rejects.toMatchObject({
      name: "AbortError",
    });
    expect(client.getQueryState(options.queryKey)).toMatchObject({
      data: board,
      error: null,
      fetchStatus: "idle",
    });
    expect(fetch.mock.calls[0][1]?.signal?.aborted).toBe(true);
    expect(expired).not.toHaveBeenCalled();

    await expect(
      loadFullBoard(board.id, new AbortController().signal),
    ).rejects.toMatchObject({ status: 401 });
    expect(expired).toHaveBeenCalledOnce();
  } finally {
    remove();
    client.clear();
  }
});

it("preserves cancellation when the transport rejects the request", async () => {
  const controller = new AbortController();
  vi.stubGlobal("fetch", async () => {
    controller.abort();
    throw new TypeError("fetch failed");
  });
  await expect(loadFullBoard(board.id, controller.signal)).rejects.toBe(
    controller.signal.reason,
  );
});
