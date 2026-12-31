import { describe, expect, it } from "vite-plus/test";
import {
  getExpirationSeconds,
  isApiKeyExpiration,
} from "./api-key-expirations";

describe("API key expirations", () => {
  it("converts 1, 7 and 90 days to seconds", () => {
    expect(getExpirationSeconds("1d")).toBe(86_400);
    expect(getExpirationSeconds("7d")).toBe(604_800);
    expect(getExpirationSeconds("90d")).toBe(7_776_000);
  });

  it("rejects unknown and cleared choices", () => {
    expect(isApiKeyExpiration("365d")).toBe(false);
    expect(isApiKeyExpiration(undefined)).toBe(false);
  });
});
