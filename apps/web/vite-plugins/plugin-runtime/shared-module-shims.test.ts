import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { describe, expect, it, vi } from "vite-plus/test";
import {
  createImportMap,
  createSharedModuleShim,
  exportableNames,
  sharedModuleUrl,
} from "./shared-module-shims";

const GLOBAL = "__KANEO_SHARED_MODULES__";

describe("exportableNames", () => {
  it("keeps sorted identifiers and drops default, __esModule and invalid keys", () => {
    expect(
      exportableNames([
        "useState",
        "default",
        "__esModule",
        "Children",
        "not-valid",
        "1abc",
        "delete",
        "$value",
        "useState",
      ]),
    ).toEqual(["$value", "Children", "useState"]);
  });
});

describe("createSharedModuleShim", () => {
  it("exports the same default and named values the host installed", async () => {
    const host = {
      default: { marker: true },
      useEffect: () => {},
      useState: () => "state",
    };
    const shim = createSharedModuleShim("react", Object.keys(host), GLOBAL);
    vi.stubGlobal(GLOBAL, { react: host });
    try {
      const url = `data:text/javascript,${encodeURIComponent(shim.source)}`;
      const shared = await import(/* @vite-ignore */ url);
      expect(shared.default).toBe(host.default);
      expect(shared.useEffect).toBe(host.useEffect);
      expect(shared.useState).toBe(host.useState);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("is left untouched by the runtime environment renderer", () => {
    const shim = createSharedModuleShim(
      "@tanstack/react-query",
      ["QueryClient", "useQuery"],
      GLOBAL,
    );
    const rendered = execFileSync(
      "awk",
      [
        "-v",
        "mode=bundle",
        "-f",
        resolve(import.meta.dirname, "../../env.awk"),
      ],
      {
        input: shim.source,
        encoding: "utf8",
        env: {
          ...process.env,
          KANEO_API_URL: "https://api.example.test",
          KANEO_CLIENT_URL: "https://app.example.test",
          KANEO_TURNSTILE_SITE_KEY: "key",
        },
      },
    );

    expect(rendered).toBe(shim.source);
  });
});

describe("createImportMap", () => {
  it("maps each specifier to its shim under the base path", () => {
    const shims = ["react", "react/jsx-runtime", "@tanstack/react-query"].map(
      (specifier) => createSharedModuleShim(specifier, [], GLOBAL),
    );
    expect(createImportMap(shims, "/")).toEqual({
      imports: {
        react: "/plugin-runtime/react.js",
        "react/jsx-runtime": "/plugin-runtime/react-jsx-runtime.js",
        "@tanstack/react-query": "/plugin-runtime/tanstack-react-query.js",
      },
    });
  });

  it("respects a nested base with or without a trailing slash", () => {
    expect(sharedModuleUrl("/kaneo/", "react.js")).toBe(
      "/kaneo/plugin-runtime/react.js",
    );
    expect(sharedModuleUrl("/kaneo", "react.js")).toBe(
      "/kaneo/plugin-runtime/react.js",
    );
  });
});
