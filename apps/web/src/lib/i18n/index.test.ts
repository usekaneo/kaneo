import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vite-plus/test";

const { loadLocaleMock, defaultResources } = vi.hoisted(() => {
  const resources = {
    common: { testCommon: "common-value" },
    auth: { testAuth: "auth-value" },
  };
  return {
    loadLocaleMock: vi.fn(
      async (
        _locale: Parameters<
          (typeof import("@i18n/resources"))["loadLocale"]
        >[0],
      ) => resources,
    ),
    defaultResources: resources,
  };
});

vi.mock("@i18n/resources", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@i18n/resources")>();
  return {
    ...actual,
    loadLocale: loadLocaleMock,
  };
});

const { i18n, preloadNamespaces } = await import("./index");

function staleChunkError() {
  return new TypeError(
    "Failed to fetch dynamically imported module: https://cdn.example.com/assets/en-US-BUxfZu3b.js",
  );
}

function flushMicrotasks() {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

describe("preloadNamespaces", () => {
  it("loads every namespace so non-default keys resolve after async init", async () => {
    loadLocaleMock.mockImplementation(async () => defaultResources);

    await preloadNamespaces("en-US");

    expect(i18n.t("auth:testAuth")).toBe("auth-value");
    expect(i18n.t("common:testCommon")).toBe("common-value");

    const callsBefore = loadLocaleMock.mock.calls.length;
    await preloadNamespaces("en-US");
    expect(loadLocaleMock.mock.calls.length).toBe(callsBefore);
  });
});

describe("stale-chunk reload recovery", () => {
  beforeEach(() => sessionStorage.clear());

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("scopes the reload guard per locale so a succeeding locale cannot clear another locale's failing guard", async () => {
    loadLocaleMock.mockImplementation(async (locale: string) => {
      if (locale === "fr-FR") throw staleChunkError();
      return defaultResources;
    });

    // First "page load": the default locale succeeds while fr-FR persistently
    // fails with a stale-chunk error.
    const firstLoad = await import("./index");
    await firstLoad.preloadNamespaces("en-US");

    void firstLoad.preloadNamespaces("fr-FR");
    await flushMicrotasks();

    // The stale-chunk failure set the fr-FR guard right before reloading.
    expect(sessionStorage.getItem("locale-chunk-reload:fr-FR")).toBe("1");

    // Simulate the reload: a fresh module instance, but the same sessionStorage
    // still holds the fr-FR guard.
    vi.resetModules();
    const secondLoad = await import("./index");
    await secondLoad.preloadNamespaces("en-US");

    // The successful default locale must only clear its own guard, leaving the
    // failing locale's guard untouched.
    expect(sessionStorage.getItem("locale-chunk-reload:fr-FR")).toBe("1");

    // fr-FR fails again. The guard must still be set, so the page must NOT
    // reload a second time and the error must propagate instead.
    await expect(secondLoad.preloadNamespaces("fr-FR")).rejects.toThrow(
      "Failed to fetch dynamically imported module",
    );
  });

  it("does not reload for transient failures that are not stale-chunk errors", async () => {
    vi.resetModules();
    loadLocaleMock.mockImplementation(async (locale: string) => {
      if (locale === "fr-FR") throw new Error("network offline");
      if (locale === "de-DE")
        throw new TypeError("NetworkError when attempting to fetch resource.");
      return defaultResources;
    });

    const mod = await import("./index");

    await expect(mod.preloadNamespaces("fr-FR")).rejects.toThrow(
      "network offline",
    );
    await expect(mod.preloadNamespaces("de-DE")).rejects.toThrow(
      "NetworkError",
    );
    expect(sessionStorage.getItem("locale-chunk-reload:de-DE")).toBeNull();
  });

  it("does not break locale loading when sessionStorage is unavailable", async () => {
    vi.resetModules();
    const blocked = () => {
      throw new Error("session storage is blocked");
    };
    vi.stubGlobal("sessionStorage", {
      getItem: blocked,
      setItem: blocked,
      removeItem: blocked,
    });
    loadLocaleMock.mockImplementation(async (locale: string) => {
      if (locale === "de-DE") throw staleChunkError();
      return defaultResources;
    });
    const mod = await import("./index");
    await mod.preloadNamespaces("en-US");
    expect(mod.i18n.t("common:testCommon")).toBe("common-value");

    const failing = mod.preloadNamespaces("de-DE");
    // The page is reloading, so the pending promise stays pending rather than
    // rejecting with a storage error.
    const settled = vi.fn();
    void failing.then(settled, settled);
    await flushMicrotasks();
    expect(settled).not.toHaveBeenCalled();
  });
});
