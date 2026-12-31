import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { postToTelegram } from "../../../apps/api/src/plugins/telegram/client";
import {
  normalizeTelegramConfig,
  validateTelegramConfig,
} from "../../../apps/api/src/plugins/telegram/config";
import {
  createTelegramBody,
  updateTelegramBody,
} from "../../../apps/api/src/telegram-integration/schema";

const { destinationFetch } = vi.hoisted(() => ({
  destinationFetch: vi.fn<typeof fetch>(),
}));

vi.mock("../../../apps/api/src/import/destination-fetch", () => ({
  destinationFetch,
}));

const token = `12345678:${"x".repeat(35)}`;

function okFetch() {
  const fetchMock = vi
    .fn()
    .mockResolvedValue(new Response(JSON.stringify({ ok: true })));
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

afterEach(() => {
  destinationFetch.mockReset();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("Telegram server URL config", () => {
  it.each([
    "https://tg.example.com/?x=1",
    "https://tg.example.com/#top",
    "https://user:pass@tg.example.com",
    "ftp://tg.example.com",
    "not a url",
  ])("rejects %s", (serverUrl) => {
    expect(
      validateTelegramConfig({ botToken: token, chatId: "chat", serverUrl })
        .valid,
    ).toBe(false);
  });

  it("rejects credentials on both server settings routes", () => {
    const serverUrl = "https://user:pass@tg.example.com";
    expect(
      createTelegramBody.safeParse({ botToken: token, chatId: "c", serverUrl })
        .success,
    ).toBe(false);
    expect(updateTelegramBody.safeParse({ serverUrl }).success).toBe(false);
  });

  it("lets the api schema accept a server with a path and clear it with null", () => {
    expect(
      createTelegramBody.safeParse({
        botToken: token,
        chatId: "c",
        serverUrl: "https://tg.example.com/proxy",
      }).success,
    ).toBe(true);
    expect(updateTelegramBody.safeParse({ serverUrl: null }).success).toBe(
      true,
    );
  });
});

describe("postToTelegram server URL", () => {
  it("uses api.telegram.org by default", async () => {
    const fetchMock = okFetch();
    const config = normalizeTelegramConfig({
      botToken: token,
      chatId: "chat",
      serverUrl: "  ",
    });
    await postToTelegram(
      token,
      { chat_id: "chat", text: "hi" },
      config.serverUrl,
    );
    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      `https://api.telegram.org/bot${token}/sendMessage`,
    );
  });

  it("sends to the custom server", async () => {
    vi.stubEnv("KANEO_ALLOW_PRIVATE_WEBHOOK_DESTINATIONS", "true");
    destinationFetch.mockResolvedValue(Response.json({ ok: true }));
    const config = normalizeTelegramConfig({
      botToken: token,
      chatId: "chat",
      serverUrl: " https://tg.example.com/proxy/ ",
    });
    expect(validateTelegramConfig(config).valid).toBe(true);
    await postToTelegram(
      token,
      { chat_id: "chat", text: "hi" },
      config.serverUrl,
    );
    expect(destinationFetch).toHaveBeenCalledExactlyOnceWith(
      `https://tg.example.com/proxy/bot${token}/sendMessage`,
      expect.objectContaining({ method: "POST", redirect: "manual" }),
    );
  });

  it.each(["http://tg.example.com", "https://127.0.0.1:8081"])(
    "refuses %s before sending the bot token",
    async (serverUrl) => {
      vi.stubEnv("KANEO_ALLOW_PRIVATE_WEBHOOK_DESTINATIONS", "false");
      const fetchMock = okFetch();
      await expect(
        postToTelegram(token, { chat_id: "chat", text: "hi" }, serverUrl),
      ).rejects.toMatchObject({ reason: "destination" });
      expect(fetchMock).not.toHaveBeenCalled();
      expect(destinationFetch).not.toHaveBeenCalled();
    },
  );
});
