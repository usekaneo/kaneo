import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, expect, it, vi } from "vite-plus/test";
import useGetCustomFieldFilterValues from "@/hooks/queries/custom-field/use-get-custom-field-filter-values";
import useGetCustomFieldValuesByProject from "@/hooks/queries/custom-field/use-get-custom-field-values-by-project";
import { useMoveTask } from "./use-move-task";

const mocks = vi.hoisted(() => ({ values: vi.fn(), filters: vi.fn() }));
vi.mock("@/fetchers/custom-field/get-custom-field-values-by-project", () => ({
  default: mocks.values,
}));
vi.mock("@/fetchers/custom-field/get-custom-field-filter-values", () => ({
  default: mocks.filters,
}));
vi.mock("@/fetchers/task/move-task", () => ({
  default: async () => ({
    sourceProjectId: "from",
    destinationProjectId: "to",
  }),
}));
vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn() } }));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

afterEach(() => {
  vi.resetAllMocks();
});

function setup() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, refetchOnMount: false } },
  });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  const move = renderHook(useMoveTask, { wrapper });
  return {
    client,
    move: () =>
      act(async () => {
        await move.result.current.mutateAsync({
          taskId: "task",
          destinationProjectId: "to",
        });
      }),
    open: (id: string) =>
      renderHook(
        () => ({
          values: useGetCustomFieldValuesByProject(id).data,
          filters: useGetCustomFieldFilterValues(id).data,
        }),
        { wrapper },
      ),
    dispose: () => {
      move.unmount();
      client.clear();
    },
  };
}

it("refreshes only the two affected projects when reopening them after a move", async () => {
  const { client, move, open, dispose } = setup();
  for (const id of ["from", "to", "other"]) {
    client.setQueryData(["custom-field-values", id], [{ value: "old" }]);
    client.setQueryData(
      ["custom-field-filter-values", id],
      [{ values: ["old"] }],
    );
  }
  client.setQueryData(["custom-field-values", "task"], []);
  mocks.values.mockResolvedValue([]);
  mocks.filters.mockResolvedValue([]);
  try {
    await move();
    expect(
      client.getQueryState(["custom-field-values", "task"])?.isInvalidated,
    ).toBe(true);
    for (const id of ["from", "to", "other"]) {
      const { result, unmount } = open(id);
      try {
        if (id !== "other") {
          await waitFor(() =>
            expect(result.current).toEqual({ values: [], filters: [] }),
          );
        }
      } finally {
        unmount();
      }
    }
    for (const fetch of [mocks.values, mocks.filters]) {
      expect(fetch.mock.calls).toEqual([
        [{ projectId: "from" }, expect.any(AbortSignal)],
        [{ projectId: "to" }, expect.any(AbortSignal)],
      ]);
    }
  } finally {
    dispose();
  }
});

it("does not keep a pre-move snapshot when a project's first load finishes late", async () => {
  const { move, open, dispose } = setup();
  let finish!: (rows: unknown[]) => void;
  const first = new Promise<unknown[]>((resolve) => {
    finish = resolve;
  });
  mocks.values.mockReturnValueOnce(first).mockResolvedValue([]);
  mocks.filters.mockReturnValueOnce(first).mockResolvedValue([]);
  const { result, unmount } = open("from");
  try {
    await move();
    finish([{ value: "old" }]);
    await waitFor(() =>
      expect(result.current).toEqual({ values: [], filters: [] }),
    );
    expect(mocks.values).toHaveBeenCalledTimes(2);
    expect(mocks.filters).toHaveBeenCalledTimes(2);
  } finally {
    unmount();
    dispose();
  }
});
