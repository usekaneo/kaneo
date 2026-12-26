import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vite-plus/test";
import { KaneoClient } from "./client.js";

describe("KaneoClient", () => {
  const auth = { getAccessToken: vi.fn(), clearToken: vi.fn() };
  const fetchMock = vi.fn<typeof fetch>();
  const client = new KaneoClient({
    baseUrl: "https://api.example.com",
    auth: auth as never,
  });

  beforeEach(() => {
    auth.getAccessToken.mockResolvedValue("token-123");
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetAllMocks();
  });

  it("retries a JSON write with fresh credentials after a 401", async () => {
    auth.getAccessToken.mockResolvedValueOnce("expired-token");
    fetchMock
      .mockResolvedValueOnce(new Response(null, { status: 401 }))
      .mockResolvedValueOnce(Response.json({ id: "project-1" }));
    const body = JSON.stringify({ name: "Inbox" });

    await expect(
      client.json("/api/project", { method: "POST", body }),
    ).resolves.toEqual({
      id: "project-1",
    });
    expect(auth.clearToken).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const [first, retry] = fetchMock.mock.calls;
    expect(new Headers(first?.[1]?.headers).get("Authorization")).toBe(
      "Bearer expired-token",
    );
    expect(retry?.[1]).toMatchObject({ method: "POST", body });
    const headers = new Headers(retry?.[1]?.headers);
    expect(headers.get("Authorization")).toBe("Bearer token-123");
    expect(headers.get("Content-Type")).toBe("application/json");
  });

  it("includes the API scope error code and request path", async () => {
    fetchMock.mockResolvedValue(
      Response.json(
        { message: "Insufficient API key scope", code: "API_KEY_SCOPE" },
        { status: 403 },
      ),
    );
    await expect(client.json("/api/task/task-1")).rejects.toThrow(
      "/api/task/task-1: Insufficient API key scope (API_KEY_SCOPE)",
    );
  });

  it("falls back to a text body from an older API", async () => {
    fetchMock.mockResolvedValue(
      new Response("Task not found", { status: 404 }),
    );
    await expect(client.json("/api/task/missing")).rejects.toThrow(
      /^\/api\/task\/missing: Task not found$/,
    );
  });
});
