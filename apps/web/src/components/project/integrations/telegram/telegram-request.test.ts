import { describe, expect, it } from "vite-plus/test";
import { toChatEvents } from "@/components/project/integrations/chat-webhook/chat-events";
import { buildTelegramRequest } from "./build-telegram-request";
import type { TelegramFormValues } from "./telegram-form-values";

const token = "123456789:AAExampleBotTokenValue1234";

function values(overrides: Partial<TelegramFormValues> = {}) {
  return {
    botToken: token,
    serverUrl: "",
    chatId: "-1001234567890",
    threadId: "",
    chatLabel: "",
    events: toChatEvents(),
    ...overrides,
  };
}

describe("buildTelegramRequest", () => {
  it("rejects a topic ID that is not a positive number", () => {
    expect(
      buildTelegramRequest(values({ threadId: "0" }), false),
    ).toMatchObject({ kind: "invalid", field: "threadId" });
    expect(
      buildTelegramRequest(values({ threadId: "abc" }), true),
    ).toMatchObject({ kind: "invalid", field: "threadId" });
  });

  it("requires a valid bot token before connecting", () => {
    expect(buildTelegramRequest(values({ botToken: "" }), false)).toMatchObject(
      { kind: "invalid", field: "botToken" },
    );
    expect(
      buildTelegramRequest(values({ botToken: "not-a-token" }), true),
    ).toMatchObject({ kind: "invalid", field: "botToken" });
  });

  it("creates with optional fields left out", () => {
    expect(buildTelegramRequest(values({ threadId: "42" }), false)).toEqual({
      kind: "create",
      json: {
        botToken: token,
        chatId: "-1001234567890",
        threadId: 42,
        chatLabel: undefined,
        events: toChatEvents(),
      },
    });
  });

  it("keeps the saved token and clears optional fields on update", () => {
    expect(
      buildTelegramRequest(values({ botToken: "", chatLabel: "  " }), true),
    ).toEqual({
      kind: "update",
      json: {
        botToken: undefined,
        chatId: "-1001234567890",
        threadId: null,
        chatLabel: null,
        events: toChatEvents(),
      },
    });
  });

  it("sends a null expected server URL when rotating a token for the official server", () => {
    expect(buildTelegramRequest(values(), true)).toMatchObject({
      kind: "update",
      json: { expectedServerUrl: null },
    });
  });
});

it.each(["username", "password", "search", "hash"] as const)(
  "rejects a Bot API server URL with a nonempty %s",
  (field) => {
    const url = new URL("https://tg.example.test");
    url[field] = "test";
    expect(
      buildTelegramRequest(values({ serverUrl: url.href }), false),
    ).toMatchObject({ kind: "invalid", field: "serverUrl" });
  },
);

it("rejects a thread ID too large to send exactly", () => {
  expect(
    buildTelegramRequest(values({ threadId: "9007199254740993" }), false),
  ).toMatchObject({ kind: "invalid", field: "threadId" });
});
