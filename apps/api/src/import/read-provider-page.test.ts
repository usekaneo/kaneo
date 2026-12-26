import { expect, it, vi } from "vite-plus/test";
import { readProviderPage } from "./read-provider-page";

it.each([403, 429])(
  "retries a provider %i after a short advertised delay",
  async (status) => {
    const read = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce({
        status,
        response: { headers: { "retry-after": "0" } },
      })
      .mockResolvedValue("next page");

    await expect(readProviderPage(read)).resolves.toBe("next page");
    expect(read).toHaveBeenCalledTimes(2);
  },
);

it("reports when to retry rather than waiting through a long rate limit", async () => {
  const read = vi.fn<() => Promise<string>>().mockRejectedValue({
    status: 429,
    response: { headers: { "retry-after": "120" } },
  });

  await expect(readProviderPage(read)).rejects.toThrow("Retry in 120 seconds");
  expect(read).toHaveBeenCalledOnce();
});

it("does not treat a permission denial as a rate limit", async () => {
  const denied = { status: 403 };
  const read = vi.fn<() => Promise<string>>().mockRejectedValue(denied);

  await expect(readProviderPage(read)).rejects.toBe(denied);
  expect(read).toHaveBeenCalledOnce();
});
