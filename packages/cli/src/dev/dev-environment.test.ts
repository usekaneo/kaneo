import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import { Cause, Option } from "effect";
import { repoConfigAt } from "../config/repo-config.js";
import { NotSignedIn, SessionExpired } from "../errors/errors.js";
import { classifyFailure } from "../output/report-failure.js";
import { describe, expect, it, vi } from "vite-plus/test";
import { emptyConfig, withProfile } from "../config/format.js";
import { resolveSession } from "../services/session.js";
import {
  DEFAULT_DEV_API_URL,
  devApiUrl,
  devEnvironment,
  devSettings,
} from "./dev-environment.js";

const installedLogin = withProfile(emptyConfig, "default", () => ({
  apiUrl: "https://kaneo.example.com",
  webUrl: "https://app.example.com",
  token: "real-token",
  workspaceId: "ws_real",
}));

const shell = {
  KANEO_API_URL: "https://kaneo.example.com",
  KANEO_API_KEY: "real-key",
  KANEO_WEB_URL: "https://app.example.com",
  KANEO_CONFIG: "/home/me/.config/kaneo/config.json",
  KANEO_JSON: "true",
  KANEO_WORKSPACE: "other-workspace",
  KANEO_PROJECT: "other-project",
  KANEO_PROFILE: "other-profile",
};

const noFlags = {
  token: Option.none(),
  apiUrl: Option.none(),
  workspace: Option.none(),
  profile: Option.none(),
};

describe("devApiUrl", () => {
  it("reads KANEO_API_URL from the root .env", () => {
    expect(
      devApiUrl('AUTH_SECRET=x\nKANEO_API_URL="http://localhost:4000"\n'),
    ).toBe("http://localhost:4000");
  });

  it("falls back to the API's default", () => {
    expect(devApiUrl(undefined)).toBe(DEFAULT_DEV_API_URL);
    expect(devApiUrl("AUTH_SECRET=x\n")).toBe(DEFAULT_DEV_API_URL);
    expect(devApiUrl("KANEO_API_URL=\n")).toBe(DEFAULT_DEV_API_URL);
  });

  it("preserves empty shell paths while excluding installed CLI settings", () => {
    const file = [
      "DEV_PATH=/old",
      "KANEO_WEB_URL=http://localhost:4110",
      "KANEO_API_URL=$KANEO_WEB_URL$DEV_PATH$KANEO_API_KEY/api",
    ].join("\n");
    const env = { ...shell, DEV_PATH: "" };
    expect(devApiUrl(file, undefined, env)).toBe("http://localhost:4110");
    expect(devApiUrl(undefined, file, env)).toBe("http://localhost:4110");
  });
});

describe("devEnvironment", () => {
  it("uses its own config file and the dev API", () => {
    const env = devEnvironment(
      shell,
      "/repo/packages/cli/.kaneo-dev/config.json",
      "http://localhost:4000",
    );
    expect(env.KANEO_CONFIG).toBe("/repo/packages/cli/.kaneo-dev/config.json");
    expect(env.KANEO_API_URL).toBe("http://localhost:4000");
    expect(env.KANEO_JSON).toBe("true");
  });

  it("never sends a real login or API key to the dev API", () => {
    const session = resolveSession({
      flags: noFlags,
      env: devEnvironment(shell, "/dev/config.json", DEFAULT_DEV_API_URL),
      config: installedLogin,
      configProblem: Option.none(),
      repo: undefined,
    });
    expect(session.apiUrl).toBe(DEFAULT_DEV_API_URL);
    expect(session.webUrl).toBe(DEFAULT_DEV_API_URL);
    expect(Option.isNone(session.credentials)).toBe(true);
    expect(session.profileName).toBe("default");
    expect(Option.isNone(session.workspace)).toBe(true);
    expect(Option.isNone(session.project)).toBe(true);
  });
});

describe("devSettings", () => {
  function checkout(onTestFinished: (cleanup: () => void) => void) {
    const root = mkdtempSync(join(tmpdir(), "kaneo-cli-"));
    onTestFinished(() => rmSync(root, { recursive: true, force: true }));
    const cli = join(root, "packages/cli");
    mkdirSync(join(cli, "src/dev"), { recursive: true });
    return {
      root,
      cli,
      moduleUrl: pathToFileURL(join(cli, "src/dev/run.ts")).href,
    };
  }

  it("expands the checkout root dotenv without using shell or packages defaults", ({
    onTestFinished,
  }) => {
    const { root, cli, moduleUrl } = checkout(onTestFinished);
    writeFileSync(
      join(root, "packages/.env"),
      "KANEO_API_URL=https://unrelated.example",
    );
    expect(devSettings(moduleUrl).apiUrl).toBe(DEFAULT_DEV_API_URL);
    writeFileSync(
      join(root, ".env"),
      `LOCAL_PORT=4101\nKANEO_API_URL="http://localhost:\${LOCAL_PORT}/api"\n`,
    );
    const first = devSettings(moduleUrl);
    expect(first.apiUrl).toBe("http://localhost:4101");
    expect(first.configPath.startsWith(join(cli, ".kaneo-dev"))).toBe(true);
    expect(dirname(first.repoConfigPath)).toBe(dirname(first.configPath));
    writeFileSync(join(root, ".kaneo.json"), '{"workspace":"installed"}');
    expect(repoConfigAt(first.repoConfigPath)).toBeUndefined();
    mkdirSync(dirname(first.repoConfigPath), { recursive: true });
    writeFileSync(first.repoConfigPath, '{"workspace":"local"}');
    writeFileSync(join(root, ".env"), "KANEO_API_URL=http://localhost:4102");
    const other = devSettings(moduleUrl);
    expect(other.configPath).not.toBe(first.configPath);
    expect(repoConfigAt(other.repoConfigPath)).toBeUndefined();
    writeFileSync(join(root, ".env"), "KANEO_API_URL=http://localhost:4101/");
    expect(devSettings(moduleUrl)).toEqual(first);
    expect(repoConfigAt(first.repoConfigPath)?.workspace).toBe("local");
  });

  it("selects the API's nearest, highest-priority dotenv file in isolation", ({
    onTestFinished,
  }) => {
    const { root, moduleUrl } = checkout(onTestFinished);
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("KANEO_API_URL", "https://shell.example");
    vi.stubEnv("LOCAL_PORT", "9999");
    onTestFinished(() => {
      vi.unstubAllEnvs();
    });
    writeFileSync(join(root, ".env"), "KANEO_API_URL=http://localhost:4100");
    writeFileSync(
      join(root, ".env.development"),
      "KANEO_API_URL=http://localhost:4101",
    );
    expect(devSettings(moduleUrl).apiUrl).toBe("http://localhost:4101");
    writeFileSync(
      join(root, ".env.local"),
      "KANEO_API_URL=http://localhost:4102",
    );
    expect(devSettings(moduleUrl).apiUrl).toBe("http://localhost:4102");
    writeFileSync(
      join(root, ".env.development.local"),
      "LOCAL_PORT=4103\nKANEO_API_URL=http://localhost:$LOCAL_PORT/api",
    );
    expect(devSettings(moduleUrl).apiUrl).toBe("http://localhost:9999");
    expect(process.env.LOCAL_PORT).toBe("9999");
    mkdirSync(join(root, "apps/api"), { recursive: true });
    writeFileSync(
      join(root, "apps/api/.env"),
      "KANEO_API_URL=http://localhost:4104",
    );
    expect(devSettings(moduleUrl).apiUrl).toBe("http://localhost:4104");
    expect(process.env.KANEO_API_URL).toBe("https://shell.example");
  });

  it("allows shell port interpolation but isolates installed CLI overrides", ({
    onTestFinished,
  }) => {
    const { root, moduleUrl } = checkout(onTestFinished);
    vi.stubEnv("KANEO_API_URL", "https://installed.example");
    vi.stubEnv("KANEO_API_KEY", "1234");
    vi.stubEnv("DEV_PORT", "4108");
    onTestFinished(() => {
      vi.unstubAllEnvs();
    });
    writeFileSync(
      join(root, ".env"),
      "KANEO_API_URL=http://localhost:$DEV_PORT",
    );
    const fromShell = devSettings(moduleUrl);
    expect(fromShell.apiUrl).toBe("http://localhost:4108");
    writeFileSync(
      join(root, ".env"),
      `KANEO_API_URL=http://localhost:\${KANEO_API_KEY:-4108}`,
    );
    expect(devSettings(moduleUrl)).toEqual(fromShell);
    expect(process.env.KANEO_API_URL).toBe("https://installed.example");
  });

  it("uses API defaults for missing values without merging lower-priority files", ({
    onTestFinished,
  }) => {
    const { root, moduleUrl } = checkout(onTestFinished);
    writeFileSync(join(root, ".env"), "KANEO_API_URL=http://localhost:4100");
    writeFileSync(join(root, ".env.local"), "LOCAL_PORT=4200");
    expect(devSettings(moduleUrl).apiUrl).toBe(DEFAULT_DEV_API_URL);
    writeFileSync(
      join(root, ".env.defaults"),
      "KANEO_API_URL=http://$LOCAL_HOST:$LOCAL_PORT\nLOCAL_HOST=localhost\nLOCAL_PORT=9999",
    );
    expect(devSettings(moduleUrl).apiUrl).toBe("http://localhost:4200");
    writeFileSync(
      join(root, ".env.local"),
      "KANEO_API_URL=http://localhost:4300",
    );
    expect(devSettings(moduleUrl).apiUrl).toBe("http://localhost:4300");
  });

  it("reports read errors and invalid addresses without falling back", ({
    onTestFinished,
  }) => {
    const { root, moduleUrl } = checkout(onTestFinished);
    mkdirSync(join(root, ".env"));
    expect(() => devSettings(moduleUrl)).toThrow();
    expect(() => devApiUrl(`KANEO_API_URL=\${MISSING}`)).toThrow(
      /KANEO_API_URL/,
    );
  });

  it.each([NotSignedIn, SessionExpired])(
    "keeps sign-in hints scoped to dev",
    (ErrorType) => {
      const login = "pnpm --filter @kaneo/cli dev login";
      const outcome = classifyFailure(
        Cause.fail(new ErrorType({ apiUrl: DEFAULT_DEV_API_URL })),
        "",
        login,
      );
      expect(outcome.kind === "failure" && outcome.failure.hint).toContain(
        login,
      );
    },
  );
});
