import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import {
  assertPublicDestination,
  isDisallowedAddress,
} from "../../../apps/api/src/utils/assert-public-destination";

describe("isDisallowedAddress", () => {
  it("blocks the ranges a webhook must never reach", () => {
    expect(isDisallowedAddress("localhost")).toBe(true);
    expect(isDisallowedAddress("127.0.0.1")).toBe(true);
    expect(isDisallowedAddress("10.0.0.1")).toBe(true);
    expect(isDisallowedAddress("172.16.0.1")).toBe(true);
    expect(isDisallowedAddress("192.168.1.1")).toBe(true);
    expect(isDisallowedAddress("169.254.169.254")).toBe(true);
    expect(isDisallowedAddress("[::1]")).toBe(true);
    expect(isDisallowedAddress("[::ffff:7f00:1]")).toBe(true);
  });

  // RFC 6598. Several hosted Kubernetes offerings put pod and service
  // networks in here, so on those clusters it reaches the same neighbours
  // 10/8 does on a plain VPC.
  it("blocks the shared address space", () => {
    expect(isDisallowedAddress("100.64.0.0")).toBe(true);
    expect(isDisallowedAddress("100.100.100.100")).toBe(true);
    expect(isDisallowedAddress("100.127.255.255")).toBe(true);
  });

  it.each([
    "192.0.0.1",
    "192.0.2.1",
    "192.88.99.1",
    "198.18.0.1",
    "198.19.255.255",
    "198.51.100.1",
    "203.0.113.1",
    "224.0.0.1",
    "240.0.0.1",
    "255.255.255.255",
    "::ffff:198.18.0.1",
    "2002:c612:1::1",
    "ff02::1",
    "fec0::1",
    "2001:db8::1",
    "2001:2::1",
    "2001:20::1",
    "3fff::1",
    "3fff:fff::1",
    "4000::1",
  ])("blocks the reserved address %s", (address) => {
    expect(isDisallowedAddress(address)).toBe(true);
  });

  it.each([
    "192.0.1.1",
    "192.88.98.1",
    "198.17.255.255",
    "198.20.0.1",
    "198.51.99.1",
    "203.0.112.1",
    "223.255.255.255",
    "2001:200::1",
    "2001:4860:4860::8888",
    "3fff:1000::1",
    "2a00:1450:4001::1",
  ])("leaves the public neighbor %s alone", (address) => {
    expect(isDisallowedAddress(address)).toBe(false);
  });

  it("leaves the rest of 100.0.0.0/8 alone", () => {
    expect(isDisallowedAddress("100.63.255.255")).toBe(false);
    expect(isDisallowedAddress("100.128.0.0")).toBe(false);
  });

  it.each([
    "0:0:0:0:0:0:0:1",
    "0:0:0:0:0:ffff:7f00:1",
    "2002:c0a8:0101::1",
    "64:ff9b::c0a8:101",
    "64:ff9b::192.168.1.1",
    "::c0a8:101",
    "::ffff:0:c0a8:101",
    "2001:0000:4136:e378:8000:63bf:f5ff:fffe",
    "64:ff9b:1::808:808",
  ])("blocks non-public IPv6 transition destinations: %s", (address) => {
    expect(isDisallowedAddress(address)).toBe(true);
  });

  it.each([
    "2002:0808:0808::1",
    "64:ff9b::808:808",
    "::ffff:808:808",
    "::808:808",
    "2001:0:808:808:0:0:f7f7:f7f7",
  ])("preserves public IPv6 and transition destinations: %s", (address) => {
    expect(isDisallowedAddress(address)).toBe(false);
  });
});

const lookup = vi.hoisted(() => vi.fn());
vi.mock("node:dns/promises", () => ({ lookup }));
afterEach(() => vi.unstubAllEnvs());

describe("destination lookups", () => {
  it("accepts a public IPv6 literal without DNS", async () => {
    vi.stubEnv("KANEO_ALLOW_PRIVATE_WEBHOOK_DESTINATIONS", "");
    lookup.mockClear();
    await expect(
      assertPublicDestination("https://[2606:4700:4700::1111]", "Test"),
    ).resolves.toBeUndefined();
    expect(lookup).not.toHaveBeenCalled();
  });

  it("keeps the source label and an unreachable code without DNS details", async () => {
    vi.stubEnv("KANEO_ALLOW_PRIVATE_WEBHOOK_DESTINATIONS", "");
    lookup.mockRejectedValueOnce(new Error("private DNS details"));
    await expect(
      assertPublicDestination("https://missing.example.test", "Gitea"),
    ).rejects.toMatchObject({
      message: "Gitea destination could not be resolved",
      code: "ENOTFOUND",
    });
    lookup.mockResolvedValueOnce([]);
    await expect(
      assertPublicDestination(
        "https://missing.example.test",
        "Generic webhook",
      ),
    ).rejects.toMatchObject({
      message: "Generic webhook destination could not be resolved",
      code: "ENOTFOUND",
    });
  });
});
