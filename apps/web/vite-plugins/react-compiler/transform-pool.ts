import { availableParallelism } from "node:os";
import { Worker } from "node:worker_threads";
import type { TransformReply, TransformRequest } from "./transform-messages.ts";

// Each worker loads its own Babel, so cap memory use on many-core machines.
const MAX_WORKERS = 4;

type Pending = {
  resolve: (reply: TransformReply) => void;
  reject: (error: Error) => void;
};
type PoolWorker = {
  thread: Worker;
  pending: Map<number, Pending>;
  failure?: Error;
};

export type TransformPool = {
  run: (request: Omit<TransformRequest, "key">) => Promise<TransformReply>;
  close: () => Promise<void>;
};

function startWorker(): PoolWorker {
  const thread = new Worker(new URL("./transform-worker.ts", import.meta.url));
  // Only work in progress may keep the process alive, or a failed build hangs.
  thread.unref();
  const pending: PoolWorker["pending"] = new Map();
  const worker: PoolWorker = { thread, pending };
  const fail = (error: Error) => {
    worker.failure ??= error;
    for (const { reject } of pending.values()) reject(error);
    pending.clear();
  };
  thread.on("message", (reply: TransformReply) => {
    pending.get(reply.key)?.resolve(reply);
    pending.delete(reply.key);
    if (pending.size === 0) thread.unref();
  });
  thread.on("error", fail);
  thread.on("exit", (code) =>
    fail(new Error(`React Compiler worker exited with code ${code}`)),
  );
  return worker;
}

export function createTransformPool(
  size = Math.min(availableParallelism(), MAX_WORKERS),
): TransformPool {
  const workers = Array.from({ length: size }, startWorker);
  let nextKey = 0;

  return {
    run(request) {
      const worker = workers.reduce((least, candidate) =>
        candidate.pending.size < least.pending.size ? candidate : least,
      );
      const key = nextKey++;
      return new Promise((resolve, reject) => {
        // An exited worker never answers.
        if (worker.failure) throw worker.failure;
        worker.pending.set(key, { resolve, reject });
        worker.thread.ref();
        worker.thread.postMessage({ ...request, key });
      });
    },
    async close() {
      await Promise.all(workers.map(({ thread }) => thread.terminate()));
    },
  };
}
