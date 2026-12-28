import { shareAsync } from "expo-sharing";
import { fetch } from "expo/fetch";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { shareAttachment } from "./share-attachment";

const { createFile, write } = vi.hoisted(() => ({
  createFile: vi.fn(),
  write: vi.fn(),
}));

vi.mock("expo/fetch", () => ({ fetch: vi.fn() }));
vi.mock("expo-sharing", () => ({ shareAsync: vi.fn() }));
vi.mock("expo-file-system", () => ({
  Directory: class {
    create() {}
    createFile = createFile;
  },
  Paths: { cache: "file:///cache" },
}));
vi.mock("./session", () => ({ sessionStore: {} }));

const session = {
  serverUrl: "https://kaneo.example.test",
  credentialType: "bearer" as const,
  token: "test-token",
};

describe("shareAttachment", () => {
  beforeEach(() => vi.clearAllMocks());

  it("downloads with the app session and shares the saved bytes", async () => {
    const body = new TextEncoder().encode("Private content");
    const fileUri = "file:///cache/notes.md";
    createFile.mockReturnValue({
      uri: fileUri,
      writableStream: () =>
        new WritableStream({ write: (chunk) => write(chunk) }),
    });
    vi.mocked(fetch).mockResolvedValue(
      new Response(body, {
        headers: {
          "Content-Disposition":
            "attachment; filename=\"notes.md\"; filename*=UTF-8''..%2Fnotes.md",
          "Content-Type": "text/markdown; charset=utf-8",
        },
      }) as Awaited<ReturnType<typeof fetch>>,
    );
    const url = session.serverUrl + "/api/asset/example";

    await shareAttachment(url, session);

    expect(fetch).toHaveBeenCalledWith(url, {
      headers: {
        Authorization: "Bearer test-token",
        "Cache-Control": "no-cache, no-store",
      },
      credentials: "omit",
      redirect: "error",
    });
    expect(createFile).toHaveBeenCalledWith(".._notes.md", null);
    expect(write).toHaveBeenCalledWith(body);
    expect(shareAsync).toHaveBeenCalledWith(fileUri, {
      mimeType: "text/markdown",
    });
  });

  it("keeps credentials on the signed-in server", async () => {
    await expect(
      shareAttachment("https://other.example.test/api/asset/example", session),
    ).rejects.toThrow();
    expect(fetch).not.toHaveBeenCalled();
  });

  it("does not share an unauthorized response", async () => {
    vi.mocked(fetch).mockResolvedValue(
      new Response("Unauthorized", { status: 401 }) as Awaited<
        ReturnType<typeof fetch>
      >,
    );
    await expect(
      shareAttachment(session.serverUrl + "/api/asset/example", session),
    ).rejects.toMatchObject({ status: 401 });
    expect(createFile).not.toHaveBeenCalled();
    expect(shareAsync).not.toHaveBeenCalled();
  });
});
