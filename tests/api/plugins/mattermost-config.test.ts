import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { validateMattermostConfig } from "../../../apps/api/src/plugins/mattermost/config";

afterEach(() => vi.unstubAllEnvs());

describe("validateMattermostConfig", () => {
  it("only accepts a private webhook with the self-hosting override", async () => {
    const config = { webhookUrl: "https://127.0.0.1/hooks/example" };
    vi.stubEnv("KANEO_ALLOW_PRIVATE_WEBHOOK_DESTINATIONS", undefined);
    const blocked = await validateMattermostConfig(config);
    expect(blocked.valid).toBe(false);
    expect(blocked.errors?.join(" ")).toContain("non-routable address");

    vi.stubEnv("KANEO_ALLOW_PRIVATE_WEBHOOK_DESTINATIONS", "true");
    expect(await validateMattermostConfig(config)).toEqual({ valid: true });
  });

  it("rejects an explicitly empty webhook URL", async () => {
    const result = await validateMattermostConfig({ webhookUrl: "" });

    expect(result.valid).toBe(false);
  });
});
