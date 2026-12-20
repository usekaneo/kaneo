import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, expect, it, vi } from "vite-plus/test";
import { useTaskFilterOptions } from "./use-task-filter-options";

vi.mock(
  "@/hooks/queries/workspace-users/use-get-active-workspace-users",
  () => ({
    useGetActiveWorkspaceUsers: () => ({ data: { members: [] } }),
  }),
);

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const field = {
  id: "size",
  type: "dropdown",
  name: "Size",
  options: ["S", "L"],
};
const key = ["custom-fields", "p"];

function renderFilters(fields: unknown, values: unknown) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  let definitions = fields;
  vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
    const path = String(url);
    if (path.endsWith("/filter-values")) return Response.json(values);
    if (path.endsWith("/custom-field/project/p"))
      return Response.json(definitions);
    return Response.json([{ id: "l", name: "Design", color: "red" }]);
  });
  const { result } = renderHook(() => useTaskFilterOptions("p", "w"), {
    wrapper: ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  });
  return {
    client,
    result,
    refresh: async (next: unknown) => {
      definitions = next;
      await act(() => client.invalidateQueries({ queryKey: key }));
    },
  };
}

it("keeps the board filters usable when custom fields return an object", async () => {
  const { client, result, refresh } = renderFilters({}, []);
  await waitFor(() => {
    expect(client.getQueryState(key)?.status).toBe("error");
    expect(result.current.labels[0]?.name).toBe("Design");
  });
  expect(result.current.customFields).toEqual([]);
  expect(client.getQueryData(key)).toBeUndefined();
  await refresh([field]);
  await waitFor(() =>
    expect(result.current.customFields[0]?.name).toBe("Size"),
  );
});

it("keeps the last good fields and defers migration when a refresh is malformed", async () => {
  const { client, result, refresh } = renderFilters(
    [field],
    [{ fieldId: "size", values: {} }],
  );
  await waitFor(() =>
    expect(result.current.customFields[0]?.options).toEqual(["S", "L"]),
  );
  await refresh([null]);
  expect(client.getQueryData(key)).toEqual([field]);
  expect(result.current.customFields[0]?.name).toBe("Size");
  expect(result.current.filterValuesForMigration).toBeNull();
  expect(result.current.usedCustomFieldValues).toEqual({});
});
