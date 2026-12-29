import { isAvailableAsync, shareAsync } from "expo-sharing";
import { fetch } from "expo/fetch";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";

import { toDisplayMarkdown } from "./markdown";
import type { Session } from "./session";
import { clearAttachmentDownloads, shareAttachment } from "./share-attachment";

const { createFile, remove, write, preview, get } = vi.hoisted(() => ({
  createFile: vi.fn(),
  remove: vi.fn(),
  write: vi.fn(),
  preview: vi.fn(),
  get: vi.fn(),
}));

vi.mock("expo/fetch", () => ({ fetch: vi.fn() }));
vi.mock("expo-sharing", () => ({
  shareAsync: vi.fn(),
  isAvailableAsync: vi.fn(),
}));
vi.mock("expo-file-system", () => ({
  Directory: class {
    exists = true;
    create() {}
    createFile = createFile;
    delete = remove;
  },
  Paths: { cache: "file:///cache" },
}));
vi.mock("./session", () => ({ sessionStore: { get } }));

const session: Session = {
  serverUrl: "https://kaneo.example.test:8443/team",
  credentialType: "bearer",
  token: "test-token",
  userId: "user",
  userName: "Test",
  userEmail: "user@example.test",
};
const url = session.serverUrl + "/api/asset/example";
const body = new Uint8Array([0, 127, 255]);
const file = {
  size: body.length,
  uri: "file:///cache/document.pdf",
  type: "application/pdf",
  writableStream: () => new WritableStream({ write: (chunk) => write(chunk) }),
  preview,
};

function respond(response: Response) {
  vi.mocked(fetch).mockResolvedValueOnce(
    response as Awaited<ReturnType<typeof fetch>>,
  );
}

beforeEach(() => {
  vi.useFakeTimers();
  get.mockReturnValue({ session });
  createFile.mockReturnValue(file);
  vi.mocked(isAvailableAsync).mockResolvedValue(true);
});

afterEach(() => {
  vi.clearAllTimers();
  vi.useRealTimers();
  vi.resetAllMocks();
});

it.each([
  ["bearer", { Authorization: "Bearer test-token" }],
  ["apiKey", { "x-api-key": "test-token" }],
] as const)(
  "streams an instance attachment with %s and keeps it available during handoff",
  async (credentialType, headers) => {
    const owner = { ...session, credentialType };
    get.mockReturnValue({ session: owner });
    respond(
      new Response(body, {
        headers: {
          "Content-Disposition":
            "attachment; filename=\"file.pdf\"; filename*=UTF-8''%E6%9B%B8%E9%A1%9E.pdf",
          "Content-Type": "application/octet-stream",
          "Content-Length": String(body.length),
        },
      }),
    );

    await shareAttachment(url, owner);

    expect(fetch).toHaveBeenCalledWith(url, {
      headers: { ...headers, "Cache-Control": "no-cache, no-store" },
      credentials: "omit",
      redirect: "error",
      signal: expect.any(AbortSignal),
    });
    expect(createFile).toHaveBeenCalledWith("書類.pdf", null);
    expect(write).toHaveBeenCalledWith(body);
    expect(shareAsync).toHaveBeenCalledWith(file.uri, {
      mimeType: "application/pdf",
    });
    expect(remove).not.toHaveBeenCalled();
    vi.runAllTimers();
    expect(remove).toHaveBeenCalledOnce();
  },
);

it.each([
  ['filename=".."', "attachment"],
  ["filename=\"notes.md\"; filename*=UTF-8''%ZZ", "notes.md"],
  ["filename*=UTF-8''..%2Fdir%5Cfile%00.txt", ".._dir_file_.txt"],
  ["filename=" + "a".repeat(260) + ".md", "attachment.md"],
])("uses a safe local name for %s", async (param, expected) => {
  respond(
    new Response(body, {
      headers: {
        "content-disposition": "attachment; " + param,
        "content-type": "text/plain; charset=utf-8",
      },
    }),
  );
  await shareAttachment(url, session);
  expect(createFile).toHaveBeenCalledWith(expected, null);
  expect(shareAsync).toHaveBeenCalledWith(file.uri, { mimeType: "text/plain" });
});

it.each([
  ["Quarterly report.PDF", "", "application/pdf"],
  ["議事録.md", "application/octet-stream", "text/markdown"],
  ["data.unknown", "", "application/octet-stream"],
])(
  "handles generic binary downloads of %s",
  async (filename, type, expected) => {
    createFile.mockReturnValue({ ...file, type });
    respond(
      new Response(body, {
        headers: {
          "content-type": "application/octet-stream",
          "content-disposition":
            "attachment; filename*=UTF-8''" + encodeURIComponent(filename),
        },
      }),
    );
    await shareAttachment(url, session);
    expect(shareAsync).toHaveBeenCalledWith(file.uri, { mimeType: expected });
  },
);

it("offers the native viewer when sharing is unavailable", async () => {
  vi.mocked(isAvailableAsync).mockResolvedValue(false);
  respond(new Response(body));
  await shareAttachment(url, session);
  expect(preview).toHaveBeenCalledWith({ mimeType: "application/pdf" });
  expect(shareAsync).not.toHaveBeenCalled();
});

it.each([
  "https://other.example.test/api/asset/example",
  "https://kaneo.example.test:8443/api/asset/example",
  url + "?redirect=1",
  url + "%2fother",
])("keeps credentials away from %s", async (uri) => {
  await expect(shareAttachment(uri, session)).rejects.toThrow();
  expect(fetch).not.toHaveBeenCalled();
});

it.each([401, 403, 404, 429, 500])(
  "rejects HTTP %i before creating a file",
  async (status) => {
    respond(new Response("error", { status }));
    await expect(shareAttachment(url, session)).rejects.toMatchObject({
      status,
    });
    expect(createFile).not.toHaveBeenCalled();
    expect(shareAsync).not.toHaveBeenCalled();
  },
);

it.each([
  new Response(null, { status: 204 }),
  new Response(body, { status: 206 }),
  new Response("Login", { headers: { "content-type": "text/html" } }),
  Response.json({ message: "error" }),
  Object.defineProperty(new Response(body), "redirected", { value: true }),
])("rejects an unexpected response before saving", async (response) => {
  respond(response);
  await expect(shareAttachment(url, session)).rejects.toThrow();
  expect(createFile).not.toHaveBeenCalled();
  expect(shareAsync).not.toHaveBeenCalled();
});

it("removes a truncated download and permits a retry", async () => {
  respond(new Response(body, { headers: { "content-length": "123" } }));
  await expect(shareAttachment(url, session)).rejects.toThrow();
  expect(shareAsync).not.toHaveBeenCalled();
  expect(remove).toHaveBeenCalledOnce();
  respond(new Response(body));
  await shareAttachment(url, session);
  expect(shareAsync).toHaveBeenCalledOnce();
});

it("removes partial files on write failure", async () => {
  write.mockRejectedValueOnce(new Error("out of disk space"));
  respond(new Response(body));
  await expect(shareAttachment(url, session)).rejects.toThrow();
  expect(remove).toHaveBeenCalledOnce();
  expect(shareAsync).not.toHaveBeenCalled();
});

it("stops delivery when the account changes during a write", async () => {
  write.mockImplementationOnce(() => {
    get.mockReturnValue({ session: { ...session, userId: "other" } });
  });
  respond(new Response(body));
  await shareAttachment(url, session);
  expect(shareAsync).not.toHaveBeenCalled();
  expect(remove).toHaveBeenCalledOnce();
});

it("ignores duplicate taps and aborts a pending download on sign-out", async () => {
  respond(new Response(body));
  const pending = shareAttachment(url, session);
  await shareAttachment(url, session);
  clearAttachmentDownloads();
  await pending;
  expect(fetch).toHaveBeenCalledOnce();
  expect(vi.mocked(fetch).mock.calls[0][1]?.signal?.aborted).toBe(true);
  expect(shareAsync).not.toHaveBeenCalled();
  expect(remove).toHaveBeenCalled();
});

it("renders relative and absolute attachments with literal filenames", () => {
  for (const href of ["/api/asset/example", url]) {
    const card =
      '<kaneo-attachment filename="Q1 [notes].pdf" url="' + href + '" />';
    expect(toDisplayMarkdown(card, session.serverUrl)).toBe(
      "[Q1 \\[notes\\].pdf](" + url + ")",
    );
  }
});
