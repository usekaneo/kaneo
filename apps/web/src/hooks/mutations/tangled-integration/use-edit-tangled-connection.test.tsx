import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { expect, it, vi } from "vite-plus/test";
import { useDisconnectIntegration } from "@/hooks/mutations/use-disconnect-integration";
import useExternalLinks from "@/hooks/queries/external-link/use-external-links";
import { useEditTangledConnection } from "./use-edit-tangled-connection";

const getLinks = vi.hoisted(() => vi.fn().mockResolvedValue([]));
vi.mock("@/fetchers/external-link/get-external-links", () => ({
  default: getLinks,
}));
vi.mock("@/fetchers/tangled-integration/connection", () => ({
  deleteTangledConnection: vi.fn().mockResolvedValue(undefined),
  listTangledConnections: vi.fn().mockResolvedValue([]),
  saveTangledConnection: vi.fn(),
}));

it.each(["settings", "integrations"] as const)(
  "refreshes external links after disconnecting from %s without a WebSocket",
  async (entry) => {
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false, refetchOnMount: false } },
    });
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    );
    const key = ["external-links", "task"];
    client.setQueryData(key, [{ id: "tangled-branch" }]);
    const { result, unmount } = renderHook(
      () => {
        const settings = useEditTangledConnection("project", "integration");
        const integrations = useDisconnectIntegration("tangled");
        return entry === "settings"
          ? settings.disconnect
          : () => integrations.mutateAsync("project");
      },
      { wrapper },
    );
    try {
      await act(async () => {
        await result.current();
      });
      expect(client.getQueryState(key)?.isInvalidated).toBe(true);
      if (entry === "settings") {
        const reopened = renderHook(() => useExternalLinks("task"), {
          wrapper,
        });
        await waitFor(() => expect(reopened.result.current.data).toEqual([]));
        expect(getLinks).toHaveBeenCalledExactlyOnceWith("task");
        reopened.unmount();
      }
    } finally {
      unmount();
      client.clear();
    }
  },
);
