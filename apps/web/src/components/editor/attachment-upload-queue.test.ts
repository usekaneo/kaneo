import { expect, it, vi } from "vite-plus/test";
import { createAttachmentUploadQueue } from "./attachment-upload-queue";

it("aborts stalled uploads and releases later results in order", async () => {
  vi.useFakeTimers();
  try {
    const queue = createAttachmentUploadQueue<string>();
    const finish = vi.fn();
    const stalled = vi.fn(
      (_signal: AbortSignal) => new Promise<string>(() => {}),
    );
    queue.enqueue({ upload: stalled, finish });
    queue.enqueue({ upload: async () => "second", finish });
    await vi.advanceTimersByTimeAsync(1);
    expect(finish).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(5 * 60 * 1000);
    expect(stalled.mock.calls[0][0].aborted).toBe(true);
    expect(finish).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({ status: "rejected" }),
    );
    expect(finish).toHaveBeenNthCalledWith(2, {
      status: "fulfilled",
      value: "second",
    });
    expect(vi.getTimerCount()).toBe(0);
  } finally {
    vi.useRealTimers();
  }
});

it("cancels the old draft without making the next one wait for it", async () => {
  const queue = createAttachmentUploadQueue<string>();
  const upload = vi.fn((_signal: AbortSignal) => new Promise<string>(() => {}));
  const finish = vi.fn();
  for (let i = 0; i < 6; i++) queue.enqueue({ upload, finish });
  queue.clear();
  await new Promise<void>((resolve) => {
    queue.enqueue({ upload: async () => "new", finish: () => resolve() });
  });
  expect(upload).toHaveBeenCalledTimes(4);
  for (const [signal] of upload.mock.calls) expect(signal.aborted).toBe(true);
  expect(finish).not.toHaveBeenCalled();
});
