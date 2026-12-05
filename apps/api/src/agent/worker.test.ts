import { beforeEach, expect, it, vi } from "vite-plus/test";
import { reconcileAiCredit } from "../billing/ai/reconcile";
import { failExpiredRuns } from "./runner";
import {
  initializeAgentWorker,
  processAgentQueue,
  shutdownAgentWorker,
} from "./worker";

vi.mock("../billing/ai/reconcile", () => ({
  reconcileAiCredit: vi.fn(async () => {}),
}));
vi.mock("../database", () => ({ default: {}, schema: {} }));
vi.mock("./automation/complete-runs", () => ({
  completeAutomationRuns: async () => {},
}));
vi.mock("./code/process-code-jobs", () => ({
  processCodeJobs: async () => {},
}));
vi.mock("./effective-config", () => ({
  getEffectiveAgentConfig: async () => null,
}));
vi.mock("./effects", () => ({ deliverAgentEffects: async () => {} }));
vi.mock("./runner", () => ({
  failExpiredRuns: vi.fn(async () => {}),
  executeAgentRun: vi.fn(),
}));

beforeEach(() => vi.clearAllMocks());

it("continues normal queue work while one credit poll is in progress", async () => {
  let complete!: () => void;
  const completion = new Promise<void>((resolve) => {
    complete = resolve;
  });
  vi.mocked(reconcileAiCredit).mockReturnValue(completion);

  const poll = processAgentQueue();
  try {
    await vi.waitFor(() => expect(failExpiredRuns).toHaveBeenCalledOnce());
    await poll;
    await processAgentQueue();
    expect(failExpiredRuns).toHaveBeenCalledTimes(2);
    expect(reconcileAiCredit).toHaveBeenCalledOnce();
  } finally {
    complete();
    await poll;
  }
});

it("aborts and waits for an in-flight credit poll during shutdown", async () => {
  const handledAbort = vi.fn();
  vi.mocked(reconcileAiCredit).mockImplementation(
    async (_now, signal) =>
      await new Promise<void>((resolve) => {
        signal?.addEventListener(
          "abort",
          () => {
            handledAbort();
            resolve();
          },
          { once: true },
        );
      }),
  );
  const poll = processAgentQueue();
  await vi.waitFor(() => expect(reconcileAiCredit).toHaveBeenCalledOnce());
  await shutdownAgentWorker();
  await poll;
  expect(handledAbort).toHaveBeenCalledOnce();
});

it("drains previously accepted work at a slower cadence when disabled", async () => {
  vi.useFakeTimers();
  vi.stubEnv("KANEO_AGENT_ENABLED", "false");
  vi.mocked(reconcileAiCredit).mockResolvedValue(undefined);
  try {
    initializeAgentWorker();
    await vi.advanceTimersByTimeAsync(14999);
    expect(failExpiredRuns).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(failExpiredRuns).toHaveBeenCalledOnce();
  } finally {
    await shutdownAgentWorker();
    vi.unstubAllEnvs();
    vi.useRealTimers();
  }
});
