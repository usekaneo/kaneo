import {
  normalizeBodyInitAsync,
  normalizeHeadersInit,
  overrideHeaders,
} from "expo/src/winter/fetch/RequestUtils";
import { launchImageLibraryAsync } from "expo-image-picker";
import { afterEach, expect, it, vi } from "vite-plus/test";

import { api } from "./api/endpoints";
import { uploadTaskImageAsset } from "./upload";

vi.mock("expo-image-picker", () => ({ launchImageLibraryAsync: vi.fn() }));
vi.mock("./i18n", () => ({ i18n: { t: (key: string) => key } }));
vi.mock("./api/client", () => ({
  ApiError: Error,
  resolveUrl: (_server: string, url: string) => url,
}));
vi.mock("./api/endpoints", () => ({
  api: {
    createImageUpload: vi.fn(
      async (_taskId: string, body: { contentType: string }) => ({
        key: "uploads/photo",
        uploadUrl: "https://storage.example/presigned",
        headers: { "Content-Type": body.contentType },
      }),
    ),
    finalizeImageUpload: vi.fn(async () => ({ url: "/asset/photo" })),
  },
}));
vi.mock("./session", () => ({
  sessionStore: { get: () => ({ session: { serverUrl: "" } }) },
}));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

it.each([
  ["image/png", "image/png"],
  [undefined, "image/jpeg"],
])(
  "sends the requested content type on the presigned PUT (picked %s)",
  async (mimeType, expected) => {
    vi.mocked(launchImageLibraryAsync).mockResolvedValue({
      canceled: false,
      assets: [{ uri: "file:///picked/photo", mimeType, width: 1, height: 1 }],
    });
    let sentContentType: string | undefined;
    vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
      // A picked file reads back without a Content-Type, like expo/fetch's file:// reads.
      if (url.startsWith("file://"))
        return new Response(new Uint8Array([1, 2, 3]));
      // Build the headers the way expo/fetch (the app's global fetch) sends them.
      const { overriddenHeaders } = await normalizeBodyInitAsync(init?.body);
      const headers = overrideHeaders(
        normalizeHeadersInit(init?.headers),
        overriddenHeaders ?? [],
      );
      sentContentType = headers.find(
        ([name]) => name.toLowerCase() === "content-type",
      )?.[1];
      return new Response(null, { status: 200 });
    });

    await uploadTaskImageAsset("task-1", "comment");

    expect(
      vi.mocked(api.createImageUpload).mock.calls[0]?.[1].contentType,
    ).toBe(expected);
    expect(sentContentType).toBe(expected);
  },
);
