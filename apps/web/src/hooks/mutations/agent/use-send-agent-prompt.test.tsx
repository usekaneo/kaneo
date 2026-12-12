import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { expect, it, vi } from "vite-plus/test";
import createAgentConversation from "@/fetchers/agent/create-agent-conversation";
import createAgentRun from "@/fetchers/agent/create-agent-run";
import useSendAgentPrompt from "./use-send-agent-prompt";

vi.mock("@/fetchers/agent/create-agent-conversation", () => ({
  default: vi.fn(),
}));
vi.mock("@/fetchers/agent/create-agent-run", () => ({ default: vi.fn() }));
vi.mock("@/hooks/use-agent-model", () => ({
  useAgentModel: () => ({ model: "test-model" }),
}));

it("retries a lost run response with the same conversation and request ID", async () => {
  const createConversation = vi.mocked(createAgentConversation);
  const createRun = vi.mocked(createAgentRun);
  createConversation.mockResolvedValue({
    id: "conversation",
  } as Awaited<ReturnType<typeof createAgentConversation>>);
  createRun
    .mockRejectedValueOnce(new TypeError("Network connection lost"))
    .mockResolvedValue({ id: "run", status: "queued" });
  const queryClient = new QueryClient();
  const { result } = renderHook(() => useSendAgentPrompt("workspace"), {
    wrapper: ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    ),
  });
  const input = {
    prompt: "Read the task",
    attachments: [{ id: "attachment" }],
  };

  await act(async () => {
    await expect(result.current.mutateAsync(input)).rejects.toThrow(
      "Network connection lost",
    );
  });
  await act(async () => {
    await expect(result.current.mutateAsync(input)).resolves.toEqual({
      conversationId: "conversation",
      runId: "run",
    });
  });
  expect(createConversation).toHaveBeenCalledOnce();
  expect(createRun).toHaveBeenCalledTimes(2);
  expect(createRun.mock.calls[1]).toEqual(createRun.mock.calls[0]);
});
