import { describe, expect, it } from "vite-plus/test";
import { readBoundedBytes } from "./read-bounded-bytes";

describe("readBoundedBytes", () => {
  it("returns an empty body without allocating space for unread bytes", async () => {
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new Uint8Array(0));
        controller.close();
      },
    });

    const bytes = await readBoundedBytes(stream.getReader(), 1024);
    expect(bytes?.buffer.byteLength).toBe(0);
  });

  it("copies a small view without keeping its backing store or reserving the limit", async () => {
    const limit = 1024 * 1024;
    const source = new Uint8Array(limit * 2);
    source.set([7, 8, 9], 12);
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(source.subarray(12, 15));
        controller.close();
      },
    });

    const bytes = await readBoundedBytes(stream.getReader(), limit);
    source.fill(0);
    expect(bytes).toEqual(Uint8Array.of(7, 8, 9));
    expect(bytes?.buffer.byteLength).toBeLessThan(limit);
  });

  it("preserves reused one-byte chunks through growth up to an uneven limit", async () => {
    const limit = 4097;
    const byte = new Uint8Array(1);
    let index = 0;
    const stream = new ReadableStream<Uint8Array>(
      {
        pull(controller) {
          if (index === limit) return controller.close();
          byte[0] = index++;
          controller.enqueue(byte);
        },
      },
      { highWaterMark: 0 },
    );

    const bytes = await readBoundedBytes(stream.getReader(), limit);
    expect(bytes).toEqual(Uint8Array.from({ length: limit }, (_, i) => i));
    expect(bytes?.buffer.byteLength).toBe(limit);
  });
});
