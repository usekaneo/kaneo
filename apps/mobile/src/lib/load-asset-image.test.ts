import { afterEach, expect, it, vi } from "vite-plus/test";

import { loadAssetImage } from "./load-asset-image";

vi.mock("expo/fetch", () => ({
  fetch: (...args: Parameters<typeof fetch>) => fetch(...args),
}));
vi.mock("./session", () => ({ sessionStore: {} }));
vi.mock("./i18n", () => ({ i18n: {} }));

const session = {
  serverUrl: "https://kaneo.example:8443/team/",
  credentialType: "bearer" as const,
  token: "secret",
};
const uri = session.serverUrl + "api/asset/img-1_2";

afterEach(() => vi.unstubAllGlobals());

it.each([
  ["bearer", { Authorization: "Bearer secret" }],
  ["apiKey", { "x-api-key": "secret" }],
] as const)(
  "returns image data and revalidates the %s session on each request",
  async (credentialType, headers) => {
    const send = vi
      .fn()
      .mockResolvedValueOnce(
        new Response("abc", { headers: { "content-type": "image/png" } }),
      )
      .mockResolvedValueOnce(new Response(null, { status: 403 }));
    vi.stubGlobal("fetch", send);
    vi.stubGlobal(
      "FileReader",
      class {
        result = "";
        onload?: () => void;
        async readAsDataURL(blob: Blob) {
          this.result = `data:${blob.type};base64,${btoa(await blob.text())}`;
          this.onload?.();
        }
      },
    );
    await expect(
      loadAssetImage(uri, { ...session, credentialType }),
    ).resolves.toBe("data:image/png;base64,YWJj");
    expect(send).toHaveBeenCalledWith(
      uri,
      expect.objectContaining({
        credentials: "omit",
        redirect: "error",
        headers: { ...headers, "Cache-Control": "no-cache, no-store" },
      }),
    );
    await expect(
      loadAssetImage(uri, { ...session, token: "other" }),
    ).resolves.toBeNull();
    expect(send).toHaveBeenCalledTimes(2);
  },
);

it.each([
  "https://kaneo.example.evil.test/team/api/asset/img",
  "https://kaneo.example@evil.test/team/api/asset/img",
  "https://kaneo.example:8443/api/asset/img",
  "https://guest@kaneo.example:8443/team/api/asset/img",
  "https://kaneo.example:8443/team/api/asset/abc#private",
  "https://kaneo.example:8443/team/api/asset/abc?",
  session.serverUrl + "api/device/page",
  uri + "/../../device/page",
  uri + "%2f..%2fdevice",
  uri + "?redirect=1",
  uri + "\\..\\device",
  "data:image/png;base64,YWJj",
])("does not fetch untrusted input %s", async (src) => {
  const send = vi.fn();
  vi.stubGlobal("fetch", send);
  expect(await loadAssetImage(src, session)).toBeNull();
  expect(send).not.toHaveBeenCalled();
});

it("requires a signed-in HTTPS instance", async () => {
  const send = vi.fn();
  vi.stubGlobal("fetch", send);
  expect(await loadAssetImage(uri, null)).toBeNull();
  expect(
    await loadAssetImage(uri.replace("https:", "http:"), {
      ...session,
      serverUrl: session.serverUrl.replace("https:", "http:"),
    }),
  ).toBeNull();
  expect(send).not.toHaveBeenCalled();
});

it("does not retry redirects or expose non-image data to the WebView", async () => {
  const send = vi
    .fn()
    .mockRejectedValueOnce(new TypeError("redirect"))
    .mockResolvedValueOnce(
      new Response("text", { headers: { "content-type": "text/html" } }),
    );
  vi.stubGlobal("fetch", send);
  expect(await loadAssetImage(uri, session)).toBeNull();
  expect(await loadAssetImage(uri, session)).toBeNull();
  expect(send).toHaveBeenCalledTimes(2);
});

it("uses the trusted instance origin for an equivalent asset address", async () => {
  const send = vi.fn().mockResolvedValue(new Response(null, { status: 404 }));
  vi.stubGlobal("fetch", send);
  await loadAssetImage("https://kaneo.example/team/api/asset/img", {
    ...session,
    serverUrl: "https://KANEO.example:443/team",
  });
  expect(send).toHaveBeenCalledWith(
    "https://kaneo.example/team/api/asset/img",
    expect.objectContaining({ redirect: "error" }),
  );
});

it("stops a pending data URL conversion when the image leaves view", async () => {
  const controller = new AbortController();
  const abort = vi.fn();
  vi.stubGlobal(
    "fetch",
    async () =>
      new Response("abc", { headers: { "content-type": "image/png" } }),
  );
  vi.stubGlobal(
    "FileReader",
    class {
      onabort?: () => void;
      readAsDataURL() {
        controller.abort();
      }
      abort() {
        abort();
        this.onabort?.();
      }
    },
  );
  expect(await loadAssetImage(uri, session, controller.signal)).toBeNull();
  expect(abort).toHaveBeenCalledOnce();
});
