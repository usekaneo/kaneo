import { afterEach, expect, it, vi } from "vite-plus/test";
import { postToDiscord } from "../../../apps/api/src/plugins/discord/client";
import { postToSlack } from "../../../apps/api/src/plugins/slack/client";
import { isSensitiveOutboundRequest } from "../../../apps/api/src/utils/sensitive-outbound";

afterEach(() => vi.unstubAllGlobals());

const clients = [
  {
    name: "Discord",
    send: (url: string) => postToDiscord(url, { content: "message" }),
    payload: { content: "message" },
  },
  {
    name: "Slack",
    send: (url: string) => postToSlack(url, { text: "message" }),
    payload: { text: "message" },
  },
];

it.each(clients)(
  "sends $name JSON with telemetry excluded and redirects disabled",
  async ({ send, payload }) => {
    const response = new Response("{}", { status: 200 });
    const cancel = vi.spyOn(response.body!, "cancel");
    const fetch = vi.fn(async (_url: unknown, init?: RequestInit) => {
      expect(isSensitiveOutboundRequest()).toBe(true);
      expect(init).toMatchObject({
        method: "POST",
        redirect: "manual",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      return response;
    });
    vi.stubGlobal("fetch", fetch);
    await send("https://service.example/webhooks/SECRET");
    expect(fetch).toHaveBeenCalledOnce();
    expect(cancel).toHaveBeenCalledOnce();
    expect(isSensitiveOutboundRequest()).toBe(false);
  },
);
