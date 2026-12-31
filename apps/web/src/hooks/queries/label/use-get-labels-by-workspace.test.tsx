import { QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, expect, it, vi } from "vite-plus/test";
import { useWorkspacesFilterOptions } from "@/components/workspace-tasks/use-workspaces-filter-options";
import useCreateLabel from "@/hooks/mutations/label/use-create-label";
import useDeleteLabel from "@/hooks/mutations/label/use-delete-label";
import useUpdateLabel from "@/hooks/mutations/label/use-update-label";
import client from "@/query-client";
import useGetLabelsByWorkspace from "./use-get-labels-by-workspace";

vi.mock("@sentry/react", () => ({ captureException: vi.fn() }));
vi.mock("@/lib/i18n", () => ({ i18n: { language: "en-US" } }));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ i18n: { language: "en-US" } }),
}));

const fullKey = ["labels", "workspace"];
const definitionsKey = [...fullKey, "definitions"];
const bug = {
  id: "bug",
  name: "Bug",
  color: "red",
  workspaceId: "workspace",
  taskId: null,
};
const copy = { ...bug, id: "copy", taskId: "task" };
const docs = { ...bug, id: "docs", name: "Docs" };
const createDocs = {
  workspaceId: docs.workspaceId,
  name: docs.name,
  color: docs.color,
};

function wrapper({ children }: { children: ReactNode }) {
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

afterEach(() => {
  cleanup();
  client.clear();
  vi.restoreAllMocks();
});

it("keeps the full list separate when an older server returns assignments", async () => {
  const pending = { ...docs, deletionStartedAt: "2026-01-01" };
  const request = vi
    .spyOn(globalThis, "fetch")
    .mockImplementation(async () => Response.json([bug, copy, pending]));
  const settings = renderHook(
    () => useGetLabelsByWorkspace("workspace", { definitionsOnly: true }),
    { wrapper },
  );
  await waitFor(() =>
    expect(settings.result.current.data).toEqual([bug, pending]),
  );
  expect(client.getQueryData(definitionsKey)).toEqual([bug, pending]);
  expect(client.getQueryData(fullKey)).toBeUndefined();
  const full = renderHook(() => useGetLabelsByWorkspace("workspace"), {
    wrapper,
  });
  await waitFor(() =>
    expect(full.result.current.data).toEqual([bug, copy, pending]),
  );
  full.unmount();
  const cached = renderHook(() => useGetLabelsByWorkspace("workspace"), {
    wrapper,
  });
  expect(cached.result.current.data).toEqual([bug, copy, pending]);
  expect(
    request.mock.calls.map(([url]) => new URL(String(url)).search),
  ).toEqual(["?definitionsOnly=true", ""]);
});

it("refreshes settings after writes without seeding a partial full list", async () => {
  const edited = { ...docs, name: "Guide" };
  vi.spyOn(globalThis, "fetch")
    .mockResolvedValueOnce(Response.json([bug]))
    .mockResolvedValueOnce(Response.json(docs))
    .mockResolvedValueOnce(Response.json([bug, docs]))
    .mockResolvedValueOnce(Response.json(edited))
    .mockResolvedValueOnce(Response.json([bug, edited]))
    .mockResolvedValueOnce(Response.json(edited))
    .mockResolvedValueOnce(Response.json([bug]))
    .mockResolvedValueOnce(Response.json([bug, copy]));
  const { result, unmount } = renderHook(
    () => ({
      list: useGetLabelsByWorkspace("workspace", { definitionsOnly: true }),
      create: useCreateLabel(),
      update: useUpdateLabel(),
      remove: useDeleteLabel(),
    }),
    { wrapper },
  );
  await waitFor(() => expect(result.current.list.data).toEqual([bug]));
  await act(async () => {
    await result.current.create.mutateAsync(createDocs);
  });
  await waitFor(() => expect(result.current.list.data).toEqual([bug, docs]));
  expect(client.getQueryData(fullKey)).toBeUndefined();
  await act(async () => {
    await result.current.update.mutateAsync(edited);
  });
  await waitFor(() => expect(result.current.list.data).toEqual([bug, edited]));
  await act(async () => {
    await result.current.remove.mutateAsync({ id: edited.id });
  });
  await waitFor(() => expect(result.current.list.data).toEqual([bug]));
  expect(client.getQueryData(fullKey)).toBeUndefined();
  unmount();
  const board = renderHook(() => useGetLabelsByWorkspace("workspace"), {
    wrapper,
  });
  await waitFor(() => expect(board.result.current.data).toEqual([bug, copy]));
});

it("refreshes both inactive lists on their next mount after an edit", async () => {
  const renamed = { ...bug, name: "Defect" };
  const assigned = { ...copy, name: renamed.name };
  client.setQueryData(definitionsKey, [bug]);
  client.setQueryData(fullKey, [bug, copy]);
  client.setQueryData(["active-workspace-users", "workspace"], { members: [] });
  vi.spyOn(globalThis, "fetch")
    .mockResolvedValueOnce(Response.json(renamed))
    .mockResolvedValueOnce(Response.json([renamed]))
    .mockResolvedValueOnce(Response.json([renamed, assigned]));
  const edit = renderHook(useUpdateLabel, { wrapper });
  await act(async () => {
    await edit.result.current.mutateAsync(renamed);
  });
  const { result } = renderHook(
    () => ({
      settings: useGetLabelsByWorkspace("workspace", { definitionsOnly: true }),
      full: useWorkspacesFilterOptions(["workspace"]),
    }),
    { wrapper },
  );
  await waitFor(() => expect(result.current.settings.data).toEqual([renamed]));
  await waitFor(() =>
    expect(result.current.full.labels).toEqual([renamed, assigned]),
  );
});

it("discards a first load that predates a new definition", async () => {
  let finish!: (response: Response) => void;
  const first = new Promise<Response>((resolve) => {
    finish = resolve;
  });
  vi.spyOn(globalThis, "fetch")
    .mockReturnValueOnce(first)
    .mockResolvedValueOnce(Response.json(docs))
    .mockResolvedValueOnce(Response.json([bug, docs]));
  const { result } = renderHook(
    () => ({
      list: useGetLabelsByWorkspace("workspace", { definitionsOnly: true }),
      create: useCreateLabel(),
    }),
    { wrapper },
  );
  await act(async () => {
    await result.current.create.mutateAsync(createDocs);
    finish(Response.json([bug]));
  });
  await waitFor(() => expect(result.current.list.data).toEqual([bug, docs]));
});

it("reports a denied definition read without requesting the full list", async () => {
  const request = vi
    .spyOn(globalThis, "fetch")
    .mockResolvedValueOnce(
      Response.json({ message: "Forbidden" }, { status: 403 }),
    );
  const { result } = renderHook(
    () => useGetLabelsByWorkspace("workspace", { definitionsOnly: true }),
    { wrapper },
  );
  await waitFor(() =>
    expect(result.current.error).toMatchObject({ status: 403 }),
  );
  expect(result.current.data).toBeUndefined();
  expect(request).toHaveBeenCalledOnce();
});
