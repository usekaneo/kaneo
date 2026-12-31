import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vite-plus/test";
import {
  DeviceCodeRequestError,
  pollDeviceAccessToken,
  pollDeviceTokenOnce,
  requestDeviceCode,
} from "./device-flow.js";

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  fetchMock.mockReset();
});

describe("requestDeviceCode", () => {
  it("posts the client id and returns the parsed device code response", async () => {
    fetchMock.mockResolvedValue(
      Response.json({
        device_code: "device-code",
        user_code: "user-code",
        verification_uri: "https://verify.example.com",
        interval: "5",
        expires_in: 1800,
      }),
    );

    const result = await requestDeviceCode(
      "https://api.example.com",
      "kaneo-mcp",
    );

    expect(result).toMatchObject({ device_code: "device-code", interval: 5 });
    expect(fetchMock).toHaveBeenCalledWith(
      "https://api.example.com/api/auth/device/code",
      expect.objectContaining({
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ client_id: "kaneo-mcp" }),
        signal: expect.any(AbortSignal),
      }),
    );
  });

  it("throws a typed error with the OAuth error code when the client is rejected", async () => {
    fetchMock.mockResolvedValue(
      Response.json({ error: "invalid_client" }, { status: 400 }),
    );

    const failure = await requestDeviceCode(
      "https://api.example.com",
      "kaneo-cli",
    ).catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(DeviceCodeRequestError);
    expect(failure).toMatchObject({ status: 400, error: "invalid_client" });
  });

  it("throws when the response body is missing the device code", async () => {
    fetchMock.mockResolvedValue(
      Response.json({ user_code: "missing-device-code" }),
    );

    await expect(
      requestDeviceCode("https://api.example.com", "kaneo-mcp"),
    ).rejects.toThrow(/unexpected response/);
  });
});

describe("pollDeviceTokenOnce", () => {
  it("returns the access token once approved", async () => {
    fetchMock.mockResolvedValue(Response.json({ access_token: "token-123" }));

    await expect(
      pollDeviceTokenOnce("https://api.example.com", "kaneo-cli", "device"),
    ).resolves.toEqual({ status: "approved", accessToken: "token-123" });
  });

  it.each([
    ["authorization_pending", "pending"],
    ["slow_down", "slow_down"],
    ["access_denied", "denied"],
    ["expired_token", "expired"],
  ])("maps %s to %s", async (error, status) => {
    fetchMock.mockResolvedValue(Response.json({ error }, { status: 400 }));

    await expect(
      pollDeviceTokenOnce("https://api.example.com", "kaneo-cli", "device"),
    ).resolves.toEqual({ status });
  });

  it("throws on an unknown error", async () => {
    fetchMock.mockResolvedValue(
      Response.json({ error: "invalid_grant" }, { status: 400 }),
    );

    await expect(
      pollDeviceTokenOnce("https://api.example.com", "kaneo-cli", "device"),
    ).rejects.toThrow(/device\/token failed \(400\)/);
  });
});

describe("pollDeviceAccessToken", () => {
  it("polls again after the interval and waits five seconds longer after slow_down", async () => {
    vi.useFakeTimers();
    fetchMock
      .mockResolvedValueOnce(
        Response.json({ error: "authorization_pending" }, { status: 400 }),
      )
      .mockResolvedValueOnce(
        Response.json({ error: "slow_down" }, { status: 400 }),
      )
      .mockResolvedValueOnce(Response.json({ access_token: "token-123" }));

    const promise = pollDeviceAccessToken(
      "https://api.example.com",
      "kaneo-mcp",
      "device-code",
      1,
    );
    await vi.advanceTimersByTimeAsync(999);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(5999);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1);
    await expect(promise).resolves.toBe("token-123");
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("throws a helpful error when authorization is denied", async () => {
    fetchMock.mockResolvedValue(
      Response.json({ error: "access_denied" }, { status: 400 }),
    );

    await expect(
      pollDeviceAccessToken(
        "https://api.example.com",
        "kaneo-mcp",
        "device-code",
        1,
      ),
    ).rejects.toThrow("Device authorization was denied.");
  });
});
