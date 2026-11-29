import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { expect, it, vi } from "vite-plus/test";
import { useDisconnectIntegration } from "@/hooks/mutations/use-disconnect-integration";
import { useTangledIntegration } from "./use-tangled-integration";

vi.mock("@/fetchers/tangled-integration/connection", () => ({
  deleteTangledConnection: vi.fn().mockResolvedValue(undefined),
  getTangledConnection: vi.fn().mockResolvedValue(null),
  saveTangledConnection: vi.fn(),
}));

it.each(["settings", "integrations"] as const)(
  "refreshes external links after disconnecting from %s without a WebSocket",
  async (entry) => {
    const client = new QueryClient();
    const key = ["external-links", "task"];
    client.setQueryData(key, [{ id: "tangled-branch" }]);
    const { result, unmount } = renderHook(
      () => {
        const settings = useTangledIntegration("project");
        const integrations = useDisconnectIntegration("tangled");
        return entry === "settings"
          ? settings.disconnect
          : () => integrations.mutateAsync("project");
      },
      {
        wrapper: ({ children }: { children: ReactNode }) => (
          <QueryClientProvider client={client}>{children}</QueryClientProvider>
        ),
      },
    );
    try {
      await act(async () => {
        await result.current();
      });
      expect(client.getQueryState(key)?.isInvalidated).toBe(true);
    } finally {
      unmount();
      client.clear();
    }
  },
);
