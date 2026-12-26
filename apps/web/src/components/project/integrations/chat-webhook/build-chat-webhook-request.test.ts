import { describe, expect, it } from "vite-plus/test";
import { buildChatWebhookRequest } from "./build-chat-webhook-request";
import { toChatEvents } from "./chat-events";
import { slackChatProvider as slack } from "./chat-webhook-providers";

const events = toChatEvents();

describe("buildChatWebhookRequest", () => {
  it("requires a webhook URL before connecting", () => {
    expect(
      buildChatWebhookRequest(
        { webhookUrl: "", channelName: "", events },
        false,
        slack,
      ),
    ).toEqual({ kind: "invalid" });
  });

  it("rejects a replacement URL that does not match the provider", () => {
    expect(
      buildChatWebhookRequest(
        { webhookUrl: "https://example.com/hook", channelName: "", events },
        true,
        slack,
      ),
    ).toEqual({ kind: "invalid" });
  });
});
