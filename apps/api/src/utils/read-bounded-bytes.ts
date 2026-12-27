/** Return null on overflow. The caller owns cancellation and the deadline. */
export async function readBoundedBytes(
  reader: ReadableStreamDefaultReader<Uint8Array>,
  maxBytes: number,
) {
  let bytes = new Uint8Array(0);
  let size = 0;
  for (;;) {
    let chunk: ReadableStreamReadResult<Uint8Array> | undefined =
      await reader.read();
    if (chunk.done) return bytes.subarray(0, size);
    const end = size + chunk.value.byteLength;
    if (end > maxBytes) return null;

    // Eightfold growth reaches 2 and 16 MiB with less than 15% extra
    // copying at either limit, even with one-byte chunks.
    if (end > bytes.byteLength) {
      let capacity = bytes.byteLength || 512;
      while (capacity < end) capacity *= 8;
      const next = new Uint8Array(Math.min(capacity, maxBytes));
      if (size) next.set(bytes.subarray(0, size));
      bytes = next;
    }
    bytes.set(chunk.value, size);
    size = end;
    // V8 can keep the previous view's entire backing store across the next await.
    chunk = undefined;
  }
}
