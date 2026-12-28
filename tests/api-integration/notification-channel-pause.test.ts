import { beforeEach, expect, it, vi } from "vite-plus/test";
import { createApp } from "../../apps/api/src/index";
import { assertPublicDestination } from "../../apps/api/src/utils/assert-public-destination";
import { mockAuthenticatedSession } from "./helpers/auth";
import { resetTestDatabase } from "./helpers/database";
import { createWorkspaceMember } from "./helpers/fixtures";

vi.mock("../../apps/api/src/utils/assert-public-destination", () => ({
  assertPublicDestination: vi.fn(),
}));

beforeEach(async () => {
  vi.stubEnv("NOTIFICATION_SECRET_ENCRYPTION_KEY", "test-key");
  await resetTestDatabase();
  vi.mocked(assertPublicDestination).mockReset();
});

const url = "https://notify.example.test";
const other = "https://other.example.test";

it.each([
  ["ntfyEnabled", "ntfyServerUrl", { ntfyTopic: "kaneo" }],
  ["gotifyEnabled", "gotifyServerUrl", { gotifyToken: "token" }],
  ["webhookEnabled", "webhookUrl", {}],
])(
  "turns off %s after its address is refused, but won't turn it back on",
  async (enabled, address, extra) => {
    const { user } = await createWorkspaceMember();
    mockAuthenticatedSession(user);
    const { app } = createApp();
    const save = async (body: object) => {
      const response = await app.request("/api/notification-preferences", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      return response.status;
    };
    expect(await save({ [enabled]: true, [address]: url, ...extra })).toBe(200);
    vi.mocked(assertPublicDestination).mockRejectedValue(new Error("refused"));
    // The mobile app sends the unchanged address along with the switch.
    expect(await save({ [enabled]: false, [address]: url })).toBe(200);
    expect(await save({ [enabled]: true })).toBe(400);
    expect(await save({ [enabled]: false, [address]: other })).toBe(400);
    const saved = await app.request("/api/notification-preferences");
    expect(await saved.json()).toMatchObject({
      [enabled]: false,
      [address]: url,
    });
  },
);
