import { beforeEach, afterEach, expect, it, vi } from "vite-plus/test";
import { decryptSecret, encryptSecret } from "./secrets";

beforeEach(() => {
  vi.stubEnv("NOTIFICATION_SECRET_ENCRYPTION_KEY", "test-key");
});
afterEach(() => vi.unstubAllEnvs());

it.each(["token", "enc:v1:not-ciphertext"])(
  "returns exactly what was saved for %j",
  (value) => {
    expect(decryptSecret(encryptSecret(value))).toBe(value);
  },
);

it("treats saved ciphertext as plain text", () => {
  const stored = encryptSecret("token");
  const saved = encryptSecret(stored);
  expect(saved).not.toBe(stored);
  expect(decryptSecret(saved)).toBe(stored);
});

it("keeps cleared and untouched values as they are", () => {
  expect(encryptSecret(null)).toBeNull();
  expect(encryptSecret(undefined)).toBeUndefined();
});
