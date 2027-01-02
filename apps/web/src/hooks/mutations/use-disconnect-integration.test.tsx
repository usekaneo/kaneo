import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { expect, it, vi } from "vite-plus/test";
import { useDisconnectIntegration } from "./use-disconnect-integration";

const m = vi.hoisted(() => ({ list: vi.fn(), remove: vi.fn() }));
vi.mock("@/fetchers/gitea-integration/list-gitea-integrations", () => ({
  default: m.list,
}));
vi.mock("@/fetchers/gitea-integration/delete-gitea-integration", () => ({
  default: m.remove,
}));

it("disconnects every repository of a provider", async () => {
  m.list.mockResolvedValue([{ id: "first" }, { id: "second" }]);
  const client = new QueryClient();
  const { result } = renderHook(() => useDisconnectIntegration("gitea"), {
    wrapper: ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  });
  await act(() => result.current.mutateAsync("project"));
  expect(m.remove.mock.calls).toEqual([
    ["project", "first"],
    ["project", "second"],
  ]);
});
