import { afterEach, describe, expect, it, vi } from "vite-plus/test";

vi.mock("../../../apps/api/src/database", () => ({ default: {} }));

import {
  assertTelegramServerChange,
  buildNextTelegramConfigFromPatch,
} from "../../../apps/api/src/telegram-integration/controllers/telegram-controller";

const current = {
  botToken: `12345678:${"x".repeat(35)}`,
  chatId: "chat",
  serverUrl: "https://tg.example.com",
};

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("Telegram server URL patch", () => {
  it("allows unrelated edits to keep using the saved server and token", () => {
    const next = buildNextTelegramConfigFromPatch({ chatId: "other" }, current);
    expect(next.serverUrl).toBe(current.serverUrl);
    expect(() =>
      assertTelegramServerChange(next, current, false),
    ).not.toThrow();
  });

  it("requires the token again when resetting to the official server", () => {
    const next = buildNextTelegramConfigFromPatch({ serverUrl: null }, current);
    expect(next.serverUrl).toBeUndefined();
    expect(() => assertTelegramServerChange(next, current, false)).toThrow(
      "Enter the bot token again",
    );
  });

  it("allows a different server only with a fresh token", () => {
    const next = buildNextTelegramConfigFromPatch(
      { serverUrl: "https://tg2.example.com" },
      current,
    );
    expect(() => assertTelegramServerChange(next, current, false)).toThrow(
      "Enter the bot token again",
    );
    expect(() => assertTelegramServerChange(next, current, true)).not.toThrow();
  });

  it("refuses plain http unless private destinations are allowed", () => {
    const next = { ...current, serverUrl: "http://127.0.0.1:8081" };
    vi.stubEnv("KANEO_ALLOW_PRIVATE_WEBHOOK_DESTINATIONS", "false");
    expect(() => assertTelegramServerChange(next, null, true)).toThrow(
      "must use https",
    );
    vi.stubEnv("KANEO_ALLOW_PRIVATE_WEBHOOK_DESTINATIONS", "true");
    expect(() => assertTelegramServerChange(next, null, true)).not.toThrow();
  });
});
