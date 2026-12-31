import { describe, expect, it } from "vite-plus/test";
import { getApiKeyExpiry } from "./get-api-key-expiry";

const now = new Date("2026-10-12T12:00:00Z").getTime();

describe("getApiKeyExpiry", () => {
  it("marks future dates as active", () => {
    expect(getApiKeyExpiry("2026-11-01T00:00:00Z", now)).toEqual({
      status: "active",
      date: new Date("2026-11-01T00:00:00Z"),
    });
  });

  it("expires at the exact current instant", () => {
    expect(getApiKeyExpiry(new Date(now), now).status).toBe("expired");
  });
});
