import { readBoundedBytes } from "./read-bounded-bytes";

// Import pages have bounded counts, but cap the decoded HTTP body as well.
export const MAX_GITHUB_IMPORT_RESPONSE_BYTES = 16 * 1024 * 1024;
export const GITHUB_IMPORT_REQUEST_TIMEOUT_MS = 10_000;

export const boundedGithubFetch: typeof fetch = async (input, init) => {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new Error("GitHub import request timed out"));
    }, GITHUB_IMPORT_REQUEST_TIMEOUT_MS);
  });
  try {
    return await Promise.race([
      deadline,
      (async () => {
        const response = await fetch(input, {
          ...init,
          redirect: "error",
          signal: init?.signal
            ? AbortSignal.any([init.signal, controller.signal])
            : controller.signal,
        });
        if (controller.signal.aborted) {
          void response.body?.cancel().catch(() => {});
          throw new Error("GitHub import request timed out");
        }
        reader = response.body?.getReader();
        const bytes = reader
          ? await readBoundedBytes(reader, MAX_GITHUB_IMPORT_RESPONSE_BYTES)
          : new Uint8Array();
        if (!bytes) throw new Error("GitHub import response is too large");
        return new Response(
          response.status === 204 || response.status === 304 ? null : bytes,
          {
            status: response.status,
            statusText: response.statusText,
            headers: response.headers,
          },
        );
      })(),
    ]);
  } finally {
    clearTimeout(timer);
    controller.abort();
    if (reader) {
      void reader.cancel().catch(() => {});
    }
  }
};
