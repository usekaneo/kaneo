import { captureCheckIn } from "@sentry/node";
import { expect, it, vi } from "vite-plus/test";
import { withCheckIn } from "./with-check-in";

vi.mock("@sentry/node", () => ({
  captureCheckIn: vi.fn(() => "id"),
  captureException: vi.fn(),
}));

it("reports a failure between heartbeats exactly once while continuing to process every tick", async () => {
  vi.useFakeTimers();
  try {
    const work = vi.fn().mockResolvedValue({ degraded: false });
    const run = withCheckIn("description-notifications", work, 60_000);
    await run();
    vi.advanceTimersByTime(2000);
    work.mockResolvedValueOnce({ degraded: true });
    await run();
    vi.advanceTimersByTime(2000);
    await run();
    expect(captureCheckIn).toHaveBeenCalledTimes(2);
    vi.advanceTimersByTime(56_000);
    await run();
    vi.advanceTimersByTime(60_000);
    await run();
    expect(work).toHaveBeenCalledTimes(5);
    expect(
      vi.mocked(captureCheckIn).mock.calls.map(([event]) => event.status),
    ).toEqual([
      "in_progress",
      "ok",
      "in_progress",
      "error",
      "in_progress",
      "ok",
    ]);
  } finally {
    vi.useRealTimers();
  }
});
