import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vite-plus/test";
import { AuthService } from "./auth-service.js";

const {
  loadCredentialsMock,
  clearCredentialsMock,
  saveCredentialsMock,
  requestDeviceCodeMock,
  pollDeviceAccessTokenMock,
} = vi.hoisted(() => ({
  loadCredentialsMock: vi.fn(),
  clearCredentialsMock: vi.fn(),
  saveCredentialsMock: vi.fn(),
  requestDeviceCodeMock: vi.fn(),
  pollDeviceAccessTokenMock: vi.fn(),
}));

vi.mock("./token-store.js", () => ({
  loadCredentials: loadCredentialsMock,
  clearCredentials: clearCredentialsMock,
  saveCredentials: saveCredentialsMock,
}));

vi.mock("./device-flow.js", () => ({
  requestDeviceCode: requestDeviceCodeMock,
  pollDeviceAccessToken: pollDeviceAccessTokenMock,
}));

vi.mock("open", () => ({
  default: vi.fn(),
}));

describe("AuthService", () => {
  const options = { baseUrl: "https://api.example.com", clientId: "kaneo-mcp" };
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    vi.resetAllMocks();
    vi.stubGlobal("fetch", fetchMock);
    loadCredentialsMock.mockResolvedValue({
      ...options,
      version: 1,
      accessToken: "cached-token",
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("reuses the cached token when validation succeeds", async () => {
    const timeoutSpy = vi.spyOn(AbortSignal, "timeout");
    fetchMock.mockResolvedValue(Response.json({ user: { id: "user-1" } }));
    const service = new AuthService(options);

    await expect(service.getAccessToken()).resolves.toBe("cached-token");
    expect(timeoutSpy).toHaveBeenCalledWith(10_000);
    expect(fetchMock).toHaveBeenCalledExactlyOnceWith(
      "https://api.example.com/api/auth/get-session",
      {
        headers: { Authorization: "Bearer cached-token" },
        signal: expect.any(AbortSignal),
      },
    );
    expect(clearCredentialsMock).not.toHaveBeenCalled();
    expect(requestDeviceCodeMock).not.toHaveBeenCalled();
  });

  it("keeps the cached token when validation cannot confirm validity", async () => {
    fetchMock.mockRejectedValue(new Error("temporary network failure"));
    const service = new AuthService(options);

    await expect(service.getAccessToken()).resolves.toBe("cached-token");
    expect(clearCredentialsMock).not.toHaveBeenCalled();
    expect(requestDeviceCodeMock).not.toHaveBeenCalled();
  });

  it("clears the cached token and starts device auth after a 401", async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 401 }));
    requestDeviceCodeMock.mockResolvedValue({
      device_code: "device-code",
      user_code: "ABCD-EFGH",
      verification_uri: "https://verify.example.com",
      interval: 5,
    });
    pollDeviceAccessTokenMock.mockResolvedValue("fresh-token");

    const service = new AuthService(options);

    await expect(service.getAccessToken()).resolves.toBe("fresh-token");
    expect(clearCredentialsMock).toHaveBeenCalledTimes(1);
    expect(requestDeviceCodeMock).toHaveBeenCalledWith(
      "https://api.example.com",
      "kaneo-mcp",
    );
    expect(saveCredentialsMock).toHaveBeenCalledWith({
      version: 1,
      ...options,
      accessToken: "fresh-token",
    });
  });
});
