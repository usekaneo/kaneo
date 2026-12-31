import { describe, expect, it } from "vite-plus/test";
import {
  discordChatProvider,
  mattermostChatProvider,
} from "./chat-webhook-providers";
import { isValidChatWebhookUrl } from "./is-valid-chat-webhook-url";

describe("chat webhook providers", () => {
  it.each([
    {
      provider: discordChatProvider,
      valid: "https://discord.com/api/webhooks/123/abc-DEF",
      invalid: "https://hooks.slack.com/services/T000/B000/XXXX",
    },
    {
      provider: mattermostChatProvider,
      valid: "https://chat.example.com/hooks/abc",
      invalid: "http://chat.example.com/hooks/abc",
    },
  ])(
    "validates $provider.name webhook URLs",
    ({ provider, valid, invalid }) => {
      expect(isValidChatWebhookUrl(valid, provider.webhookUrlPattern)).toBe(
        true,
      );
      expect(isValidChatWebhookUrl(invalid, provider.webhookUrlPattern)).toBe(
        false,
      );
    },
  );

  it("accepts the legacy discordapp.com host", () => {
    expect(
      isValidChatWebhookUrl(
        "https://discordapp.com/api/webhooks/123/abc",
        discordChatProvider.webhookUrlPattern,
      ),
    ).toBe(true);
  });
});
