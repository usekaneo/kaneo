const MAX_PARALLEL_UPLOADS = 4;
const UPLOAD_TIMEOUT_MS = 5 * 60 * 1000;

type Job<T> = {
  upload: (signal: AbortSignal) => Promise<T>;
  finish: (result: PromiseSettledResult<T>) => void;
  result?: PromiseSettledResult<T>;
  controller?: AbortController;
};

// Reuse slots immediately, but only insert a contiguous prefix of completed
// uploads. Later selections share the same slots and insertion order.
export function createAttachmentUploadQueue<T>() {
  const waiting: Job<T>[] = [];
  const started: Job<T>[] = [];
  let active = 0;

  function advance() {
    while (started[0]?.result) {
      const { result, finish } = started[0];
      started.shift();
      finish(result);
    }
    while (active < MAX_PARALLEL_UPLOADS && waiting.length) {
      const job = waiting.shift()!;
      started.push(job);
      active++;
      void run(job);
    }
  }

  async function run(job: Job<T>) {
    const controller = new AbortController();
    job.controller = controller;
    const timeout = setTimeout(() => controller.abort(), UPLOAD_TIMEOUT_MS);
    // A draft provider may still be preparing a task and not yet have a
    // fetch to abort. It must not block other files or the next draft.
    const { signal } = controller;
    const aborted = new Promise<never>((_, reject) => {
      signal.addEventListener("abort", () => reject(signal.reason), {
        once: true,
      });
    });
    try {
      const value = await Promise.race([job.upload(signal), aborted]);
      job.result = { status: "fulfilled", value };
    } catch (reason) {
      job.result = { status: "rejected", reason };
    } finally {
      clearTimeout(timeout);
      active--;
      advance();
    }
  }

  return {
    enqueue(job: Job<T>) {
      waiting.push(job);
      advance();
    },
    clear() {
      waiting.length = 0;
      for (const job of started) job.controller?.abort();
      started.length = 0;
    },
  };
}
