import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vite-plus/test";
import useGetTaskRelations from "@/hooks/queries/task-relation/use-get-task-relations";
import { reconcileProjectTaskDetails } from "./reconcile-project-task-details";

const { load } = vi.hoisted(() => ({ load: vi.fn() }));
vi.mock("@/fetchers/task-relation/get-task-relations", () => ({
  default: load,
}));

const client = new QueryClient({
  defaultOptions: { queries: { retry: false, refetchOnMount: false } },
});
const key = ["task-relations", "parent"];
const old = [{ id: "edge", targetTask: { projectId: "p", status: "todo" } }];
const fresh = [{ id: "edge", targetTask: { projectId: "p", status: "done" } }];

function delayedList() {
  let release!: () => void;
  const pending = new Promise<typeof old>((resolve) => {
    release = () => resolve(old);
  });
  return { pending, release };
}

function open() {
  return renderHook(() => useGetTaskRelations("parent"), {
    wrapper: ({ children }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  });
}

afterEach(() => {
  cleanup();
  client.clear();
  load.mockReset();
});

it("reloads a closed relation list only when reopened after reconnect", async () => {
  load.mockResolvedValueOnce(old).mockResolvedValue(fresh);
  const first = open();
  await waitFor(() => expect(first.result.current.data).toEqual(old));
  first.unmount();
  const detail = ["task", "parent"];
  const peer = ["task-relations", "other"];
  const hierarchy = ["task-relations", "project", "p"];
  const alsoLinked = ["task-relations", "child"];
  const fetchChild = vi.fn(async () => [{ sourceTask: { projectId: "p" } }]);
  await client.fetchQuery({ queryKey: alsoLinked, queryFn: fetchChild });
  client.setQueryData(detail, { id: "parent", projectId: "p" });
  client.setQueryData(peer, [{ sourceTask: { projectId: "q" } }]);
  client.setQueryData(hierarchy, [{ sourceTaskId: "parent" }]);
  const untouched = [detail, peer, hierarchy].map((queryKey) => ({
    queryKey,
    state: client.getQueryState(queryKey),
  }));
  for (let i = 0; i < 3; i++) reconcileProjectTaskDetails(client, "p");
  expect(load).toHaveBeenCalledOnce();
  expect(fetchChild).toHaveBeenCalledOnce();
  expect(client.getQueryData(alsoLinked)).toBeUndefined();
  for (const { queryKey, state } of untouched)
    expect(client.getQueryState(queryKey)).toBe(state);
  const next = open();
  expect(next.result.current.data).toBeUndefined();
  await waitFor(() => expect(next.result.current.data).toEqual(fresh));
  next.unmount();
  expect(open().result.current.data).toEqual(fresh);
  expect(load).toHaveBeenCalledTimes(2);
  expect(fetchChild).toHaveBeenCalledOnce();
});

it.each([
  "closed before reconnect",
  "closed after reconnect",
  "reopened while loading",
])("handles a delayed first list when it is %s", async (timing) => {
  const { pending, release } = delayedList();
  load.mockReturnValueOnce(pending).mockResolvedValue(fresh);
  const first = open();
  if (timing !== "closed after reconnect") first.unmount();
  reconcileProjectTaskDetails(client, "p");
  if (timing === "closed after reconnect") first.unmount();
  const reopened = timing === "reopened while loading" ? open() : undefined;
  await act(async () => release());
  if (!reopened) {
    expect(load).toHaveBeenCalledOnce();
    expect(client.getQueryData(key)).toBeUndefined();
  }
  const visible = reopened ?? open();
  await waitFor(() => expect(visible.result.current.data).toEqual(fresh));
  expect(load).toHaveBeenCalledTimes(2);
});

it("discards a late background response without clearing a reopened list", async () => {
  client.setQueryData(key, old);
  const { pending, release } = delayedList();
  const loading = client.prefetchQuery({
    queryKey: key,
    queryFn: () => pending,
  });
  reconcileProjectTaskDetails(client, "p");
  load.mockResolvedValue(fresh);
  const reopened = open();
  await act(async () => {
    release();
    await loading;
  });
  await waitFor(() => expect(reopened.result.current.data).toEqual(fresh));
  expect(load).toHaveBeenCalledOnce();
});

it("keeps a late list from an unrelated project without another request", async () => {
  const { pending, release } = delayedList();
  load.mockReturnValueOnce(pending);
  open().unmount();
  reconcileProjectTaskDetails(client, "other");
  await act(async () => release());
  expect(open().result.current.data).toEqual(old);
  expect(load).toHaveBeenCalledOnce();
});
