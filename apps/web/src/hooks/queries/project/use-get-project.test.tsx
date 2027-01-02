import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { expect, it, vi } from "vite-plus/test";
import useGetProject from "./use-get-project";

const getProject = vi.hoisted(() => vi.fn());
vi.mock("@/fetchers/project/get-project", () => ({ default: getProject }));

it("refetches on mount only after the project was invalidated", async () => {
  const client = new QueryClient();
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  const open = () =>
    renderHook(() => useGetProject({ id: "p", workspaceId: "w" }), { wrapper });
  client.setQueryData(["projects", "w", "p"], { id: "p", name: "Old" });
  getProject.mockResolvedValue({ id: "p", name: "New" });

  const first = open();
  expect(first.result.current.data?.name).toBe("Old");
  first.unmount();
  expect(getProject).not.toHaveBeenCalled();

  await client.invalidateQueries({ queryKey: ["projects"] });
  const second = open();
  await waitFor(() => expect(second.result.current.data?.name).toBe("New"));
});
