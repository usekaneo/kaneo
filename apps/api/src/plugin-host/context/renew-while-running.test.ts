import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vite-plus/test";
import { renewWhileRunning } from "./renew-while-running";

describe("renewWhileRunning", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("stops renewing when the run rejects", async () => {
    let rejectRun!: (error: Error) => void;
    const run = new Promise<void>((_, reject) => {
      rejectRun = reject;
    });
    const renew = vi.fn();
    const result = renewWhileRunning(() => run, renew, 1000);

    await vi.advanceTimersByTimeAsync(1000);
    rejectRun(new Error("boom"));
    await expect(result).rejects.toThrow("boom");
    await vi.advanceTimersByTimeAsync(5000);
    expect(renew).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
  });
});
