import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, expect, it, vi } from "vite-plus/test";
import getPublicProject from "@/fetchers/project/get-public-project";
import useGetPublicProject from "./use-get-public-project";

vi.mock("@/fetchers/project/get-public-project", () => ({ default: vi.fn() }));
type Board = Awaited<ReturnType<typeof getPublicProject>>;

afterEach(cleanup);

it("does not flash another project's progress or clear the new board when an old load finishes", async () => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  let finishFirst!: (board: Board) => void;
  let publishSecond!: (board: Board) => void;
  const first = { id: "first" } as Board;
  const second = { id: "second" } as Board;
  vi.mocked(getPublicProject)
    .mockImplementationOnce((_input, _signal, progress) => {
      progress?.(first);
      return new Promise((resolve) => {
        finishFirst = resolve;
      });
    })
    .mockImplementationOnce((_input, _signal, progress) => {
      publishSecond = (board) => progress?.(board);
      return new Promise(() => {});
    });
  const seen: (string | undefined)[] = [];
  const { result, rerender, unmount } = renderHook(
    (id) => {
      const query = useGetPublicProject(id);
      if (id === "second") seen.push(query.data?.id);
      return query;
    },
    {
      initialProps: "first",
      wrapper: ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      ),
    },
  );
  expect(result.current.data).toBe(first);
  rerender("second");
  act(() => publishSecond(second));
  expect(result.current.data).toBe(second);
  await act(async () => finishFirst(first));
  expect(result.current.data).toBe(second);
  expect(seen).not.toContain("first");
  unmount();
  client.clear();
});
