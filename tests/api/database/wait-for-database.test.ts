import { describe, expect, it, vi } from "vite-plus/test";
import { waitForDatabase } from "../../../apps/api/src/database/wait-for-database";

describe("wait-for-database", () => {
  it("retries transient failures until the query succeeds", async () => {
    const query = vi
      .fn()
      .mockRejectedValueOnce(new Error("getaddrinfo EAI_AGAIN postgres"))
      .mockRejectedValueOnce(new Error("getaddrinfo EAI_AGAIN postgres"))
      .mockResolvedValue(undefined);
    const sleep = vi.fn().mockResolvedValue(undefined);

    await waitForDatabase({
      query,
      sleep,
      maxAttempts: 4,
      retryDelayMs: 25,
    });

    expect(query).toHaveBeenCalledTimes(3);
    expect(sleep.mock.calls).toEqual([[25], [25]]);
  });

  it("throws the last error after exhausting all retries", async () => {
    const finalError = new Error("getaddrinfo EAI_AGAIN postgres");
    const query = vi
      .fn()
      .mockRejectedValueOnce(new Error("temporary failure"))
      .mockRejectedValueOnce(finalError);

    await expect(
      waitForDatabase({
        query,
        sleep: async () => undefined,
        maxAttempts: 2,
      }),
    ).rejects.toBe(finalError);

    expect(query).toHaveBeenCalledTimes(2);
  });
});
