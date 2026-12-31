import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import { expect, it, vi } from "vite-plus/test";
import useUpdateLabel from "./use-update-label";

vi.mock("@/fetchers/label/update-label", () => ({
  default: async () => ({ id: "label", workspaceId: "workspace" }),
}));

it("invalidates label lists, boards and task details after a label edit", async () => {
  const client = new QueryClient();
  const keys = [
    ["labels", "workspace"],
    ["labels", "task"],
    ["tasks", "project"],
    ["task", "task"],
  ];
  const members = ["active-workspace-users", "workspace"];
  for (const key of [...keys, members]) client.setQueryData(key, {});
  const { result, unmount } = renderHook(useUpdateLabel, {
    wrapper: ({ children }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  });

  try {
    await act(async () => {
      await result.current.mutateAsync({
        id: "label",
        name: "Updated Label",
        color: "purple",
      });
    });
    for (const key of keys)
      expect(client.getQueryState(key)?.isInvalidated, key.join("/")).toBe(
        true,
      );
    expect(client.getQueryState(members)?.isInvalidated).toBe(false);
  } finally {
    unmount();
    client.clear();
  }
});
