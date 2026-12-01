import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vite-plus/test";

const putStateMock = vi.fn();
const getStateMock = vi.fn();
const consumeStateMock = vi.fn();

vi.mock("../database", () => ({
  default: {
    transaction: vi.fn(),
  },
}));

vi.mock("./oauth-store", () => ({
  putState: (...args: unknown[]) => putStateMock(...args),
  getState: (...args: unknown[]) => getStateMock(...args),
  consumeState: (...args: unknown[]) => consumeStateMock(...args),
}));

import {
  ACCESS_TOKEN_TTL_SECONDS,
  AUTHORIZED_CLIENT_TTL_MS,
  CLIENT_TTL_MS,
  registerClient,
} from "./oauth";

describe("MCP OAuth client registration TTL", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-01T00:00:00.000Z"));
    putStateMock.mockReset().mockResolvedValue(undefined);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("keeps client registrations valid longer than access tokens and extends authorized clients further", () => {
    expect(CLIENT_TTL_MS).toBeGreaterThan(ACCESS_TOKEN_TTL_SECONDS * 1000);
    expect(AUTHORIZED_CLIENT_TTL_MS).toBeGreaterThan(CLIENT_TTL_MS);
  });

  it("stores newly registered clients with CLIENT_TTL_MS expiry", async () => {
    const client = await registerClient({
      redirectUris: ["http://127.0.0.1:8765/callback"],
      clientName: "Claude Code",
    });

    expect(putStateMock).toHaveBeenCalledTimes(1);
    const [kind, key, payload, expiresAt] = putStateMock.mock.calls[0] as [
      string,
      string,
      unknown,
      Date,
    ];
    expect(kind).toBe("client");
    expect(key).toBe(client.clientId);
    expect(payload).toEqual(client);
    expect(expiresAt.getTime()).toBe(Date.now() + CLIENT_TTL_MS);
  });
});
