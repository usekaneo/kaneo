import {
  normalizeBodyInitAsync,
  normalizeHeadersInit,
  overrideHeaders,
} from "expo/src/winter/fetch/RequestUtils";
import { launchImageLibraryAsync } from "expo-image-picker";
import { afterEach, expect, it, vi } from "vite-plus/test";

import { uploadTaskImageAsset } from "./upload";

vi.mock("expo/fetch", () => ({
  fetch: (...args: Parameters<typeof fetch>) => fetch(...args),
}));
vi.mock("expo-image-picker", () => ({ launchImageLibraryAsync: vi.fn() }));
const pickedFile = vi.hoisted(() => ({ bytes: [1, 2, 3], type: "" }));
vi.mock("expo-file-system", () => ({
  File: class {
    type = pickedFile.type;
    async arrayBuffer() {
      return new Uint8Array(pickedFile.bytes).buffer;
    }
  },
}));
vi.mock("./i18n", () => ({ i18n: { t: (key: string) => key } }));
vi.mock("./session", () => ({
  sessionStore: {
    get: () => ({
      session: {
        serverUrl: "https://kaneo.example",
        credentialType: "apiKey",
        token: "secret",
      },
    }),
  },
}));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  pickedFile.bytes = [1, 2, 3];
  pickedFile.type = "";
});

const storage = "https://storage.example/presigned";
const create = "https://kaneo.example/api/task/image-upload/task-1";

function mockUpload(mimeType?: string, status = 200) {
  vi.mocked(launchImageLibraryAsync).mockResolvedValue({
    canceled: false,
    assets: [
      {
        uri: "file:///picked/photo",
        mimeType,
        fileSize: 99,
        width: 1,
        height: 1,
      },
    ],
  });
  const send = vi.fn(async (url: string, init?: RequestInit) => {
    if (url.startsWith("file://"))
      return new Response(new Uint8Array([1, 2, 3]));
    if (url === create)
      return Response.json({
        key: "photos/1",
        uploadUrl: storage,
        headers: { "Content-Type": JSON.parse(String(init?.body)).contentType },
      });
    if (url === storage) return new Response(null, { status });
    return Response.json({ url: "/api/asset/1" });
  });
  vi.stubGlobal("fetch", send);
  return send;
}

it.each([
  ["image/png", "image/png"],
  [" IMAGE/JPEG ", "image/jpeg"],
])(
  "preserves the signed MIME type and byte length for %s",
  async (picked, contentType) => {
    const send = mockUpload(picked);
    await expect(
      uploadTaskImageAsset("task-1", "comment"),
    ).resolves.toMatchObject({ url: "/api/asset/1" });
    const [start, put, finish] = send.mock.calls.filter(
      ([url]) => !url.startsWith("file:"),
    );
    // Expo replaces the signed Content-Type when the body is a typeless Blob.
    const { body, overriddenHeaders } = await normalizeBodyInitAsync(
      put[1]?.body,
    );
    const headers = overrideHeaders(
      normalizeHeadersInit(put[1]?.headers),
      overriddenHeaders ?? [],
    );
    expect(headers).toEqual([["Content-Type", contentType]]);
    expect(body).toEqual(new Uint8Array([1, 2, 3]));
    expect(put).toEqual([
      storage,
      expect.objectContaining({
        method: "PUT",
        credentials: "omit",
        redirect: "error",
      }),
    ]);
    expect(start[0]).toBe(create);
    expect(finish[0]).toBe(create + "/finalize");
    for (const [, init] of [start, finish]) {
      expect(JSON.parse(String(init?.body))).toMatchObject({
        size: 3,
        contentType,
        surface: "comment",
      });
      expect(init?.headers).toMatchObject({ "x-api-key": "secret" });
    }
  },
);

it("does not finalize a rejected storage PUT", async () => {
  const send = mockUpload("image/jpeg", 403);
  await expect(uploadTaskImageAsset("task-1", "description")).rejects.toThrow(
    "mobile:errors.uploadFailed",
  );
  expect(send.mock.calls.map(([url]) => url)).not.toContain(
    create + "/finalize",
  );
});

it.each([
  [undefined, "", [255, 216, 255, 225], "image/jpeg"],
  [
    "",
    "application/octet-stream",
    [137, 80, 78, 71, 13, 10, 26, 10],
    "image/png",
  ],
  ["application/octet-stream", "image/heic", [1, 2, 3], "image/heic"],
] as const)(
  "identifies a name-less photo before signing it (%s, %s)",
  async (mime, fileType, bytes, type) => {
    pickedFile.bytes = [...bytes];
    pickedFile.type = fileType;
    const send = mockUpload(mime);
    const image = await uploadTaskImageAsset("task-1", "description");
    expect(image).toEqual({ url: "/api/asset/1", alt: "image" });
    expect(send).toHaveBeenCalledTimes(3);
    const [start, put, finish] = send.mock.calls;
    for (const [, init] of [start, finish]) {
      expect(JSON.parse(String(init?.body))).toMatchObject({
        contentType: type,
        size: bytes.length,
        filename: "image." + type.slice(6),
      });
    }
    expect(put[1]?.headers).toMatchObject({ "Content-Type": type });
    expect(new Uint8Array(put[1]?.body as ArrayBuffer)).toEqual(
      new Uint8Array(bytes),
    );
  },
);

it.each([undefined, "image/svg+xml", "application/octet-stream"])(
  "rejects unidentified bytes before signing as %s",
  async (type) => {
    const send = mockUpload(type);
    await expect(uploadTaskImageAsset("task-1", "comment")).rejects.toThrow(
      "mobile:errors.unsupportedImage",
    );
    expect(send).not.toHaveBeenCalled();
  },
);
