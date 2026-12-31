import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import { resolveSmtpAddress } from "./resolve-smtp-address";

const dns = vi.hoisted(() => ({ lookup: vi.fn() }));
vi.mock("node:dns/promises", () => dns);

beforeEach(() => {
  vi.stubEnv("KANEO_ALLOW_PRIVATE_WEBHOOK_DESTINATIONS", "");
  dns.lookup.mockReset();
});
afterEach(() => vi.unstubAllEnvs());

const answers = (...addresses: string[]) =>
  dns.lookup.mockResolvedValue(addresses.map((address) => ({ address })));

it("returns the checked address and prefers IPv4", async () => {
  answers("2606:4700::1", "203.0.114.10");
  expect(await resolveSmtpAddress("smtp.example.com")).toBe("203.0.114.10");
});

it.each(["127.0.0.1", "10.0.0.5", "169.254.169.254", "::1"])(
  "refuses the private address %s directly and through DNS",
  async (address) => {
    await expect(resolveSmtpAddress(address)).rejects.toMatchObject({
      reason: "not_public",
    });
    answers("203.0.114.10", address);
    await expect(resolveSmtpAddress("smtp.example.com")).rejects.toMatchObject({
      reason: "not_public",
    });
  },
);

it("reports an unknown host", async () => {
  dns.lookup.mockRejectedValue(new Error("ENOTFOUND"));
  await expect(resolveSmtpAddress("nope.example.com")).rejects.toMatchObject({
    reason: "not_found",
    code: "EDNS",
  });
});

it("allows private hosts only with the server override", async () => {
  vi.stubEnv("KANEO_ALLOW_PRIVATE_WEBHOOK_DESTINATIONS", "true");
  expect(await resolveSmtpAddress("mail.internal")).toBe("mail.internal");
});
