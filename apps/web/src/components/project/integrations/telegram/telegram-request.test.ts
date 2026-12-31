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
    disableLinkPreview: false,
    events: toChatEvents(),
    ...overrides,
  };
}

describe("buildTelegramRequest", () => {
  it("rejects an empty chat ID", () => {
    expect(buildTelegramRequest(values({ chatId: " " }), false)).toMatchObject({
      kind: "invalid",
      field: "chatId",
    });
  });

  it("rejects a zero or non-decimal topic ID", () => {
    expect(
      buildTelegramRequest(values({ threadId: "0" }), false),
    ).toMatchObject({ kind: "invalid", field: "threadId" });
    expect(
      buildTelegramRequest(values({ threadId: "1e2" }), true),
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
        disableLinkPreview: false,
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

it("sends the link-preview choice", () => {
  expect(
    buildTelegramRequest(values({ disableLinkPreview: true }), false),
  ).toMatchObject({ kind: "create", json: { disableLinkPreview: true } });
});

it("rejects a thread ID too large to send exactly", () => {
  expect(
    buildTelegramRequest(values({ threadId: "9007199254740993" }), false),
  ).toMatchObject({ kind: "invalid", field: "threadId" });
});
