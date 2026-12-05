import { describe, expect, it } from "vite-plus/test";

describe("events module", () => {
  it("does not register an eager SIGTERM listener at import time", async () => {
    const before = process.listenerCount("SIGTERM");
    const events = await import("./index");
    const after = process.listenerCount("SIGTERM");

    expect(after).toBe(before);

    let received = false;
    await events.subscribeToEvent("shutdown.drain.test", async () => {
      received = true;
    });
    await events.publishEvent(
      "shutdown.drain.test",
      { ok: true },
      { waitForHandlers: true },
    );
    expect(received).toBe(true);

    await events.shutdownEventBus();
  });
});
