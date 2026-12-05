import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vite-plus/test";

import { uploadTaskImageAsset } from "./upload";

const mocks = vi.hoisted(() => ({
  launchImageLibraryAsync: vi.fn(),
  createImageUpload: vi.fn(),
  finalizeImageUpload: vi.fn(),
}));

vi.mock("expo-image-picker", () => ({
  launchImageLibraryAsync: mocks.launchImageLibraryAsync,
}));
vi.mock("./i18n", () => ({ i18n: { t: (key: string) => key } }));
vi.mock("./session", () => ({
  sessionStore: {
    get: () => ({ session: { serverUrl: "https://kaneo.example" } }),
  },
}));
vi.mock("./api/endpoints", () => ({
  api: {
    createImageUpload: mocks.createImageUpload,
    finalizeImageUpload: mocks.finalizeImageUpload,
  },
}));

describe("uploadTaskImageAsset", () => {
  beforeEach(() => {
    mocks.launchImageLibraryAsync.mockResolvedValue({
      canceled: false,
      assets: [
        {
          uri: "file:///photo.png",
          mimeType: "image/png",
          fileName: "photo.png",
          fileSize: 5,
        },
      ],
    });
    mocks.createImageUpload.mockResolvedValue({
      key: "task/photo.png",
      uploadUrl:
        "https://kaneo.example/bucket/task/photo.png?X-Amz-Signature=abc",
      headers: { "x-amz-meta-surface": "comment" },
    });
    mocks.finalizeImageUpload.mockResolvedValue({
      url: "https://kaneo.example/asset/photo.png",
    });
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce({ blob: async () => new Blob(["image"]) })
        .mockResolvedValueOnce({ ok: true }),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it("sends the presigned PUT without credentials", async () => {
    const image = await uploadTaskImageAsset("task-1", "comment");

    expect(fetch).toHaveBeenLastCalledWith(
      "https://kaneo.example/bucket/task/photo.png?X-Amz-Signature=abc",
      expect.objectContaining({
        method: "PUT",
        credentials: "omit",
        headers: {
          "Content-Type": "image/png",
          "x-amz-meta-surface": "comment",
        },
      }),
    );
    expect(image).toEqual({
      url: "https://kaneo.example/asset/photo.png",
      alt: "photo",
    });
  });
});
