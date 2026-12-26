import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { normalizeBaseUrl } from "@kaneo/mcp/normalize-base-url";
import { parse } from "dotenv";
import { expand } from "dotenv-expand";
import { Dotenv } from "dotenv-mono";
import { REPO_CONFIG_FILE } from "../config/repo-config.js";
import type { Environment } from "../render/capabilities.js";

/** The API's own default when the environment doesn't set `KANEO_API_URL`. */
export const DEFAULT_DEV_API_URL = "http://localhost:1337";

export function devApiUrl(
  dotenv: string | undefined,
  defaults?: string,
  env: Environment = {},
): string {
  const parsed = parse(dotenv ?? "");
  const fallback = parse(defaults ?? "");
  if (!(parsed.KANEO_API_URL ?? fallback.KANEO_API_URL)?.trim())
    return DEFAULT_DEV_API_URL;

  // Match the API's interpolation precedence on a copy. Source runs must
  // never select an installed CLI endpoint, credential or profile.
  let processEnv: Record<string, string> = { ...parsed };
  const protectedSettings = devEnvironment({}, "", "");
  for (const [key, value] of Object.entries(env)) {
    if (value !== undefined && !Object.hasOwn(protectedSettings, key))
      processEnv[key] = value;
  }
  expand({ parsed, processEnv });
  if (processEnv.KANEO_API_URL === undefined) {
    processEnv = { ...fallback, ...processEnv };
    expand({ parsed: fallback, processEnv });
  }
  const value = processEnv.KANEO_API_URL?.trim();
  if (!value || !/^https?:\/\//i.test(value) || !URL.canParse(value))
    throw new Error(
      "Set KANEO_API_URL to an HTTP or HTTPS address in the API's dotenv file.",
    );
  return normalizeBaseUrl(value);
}

export function devSettings(moduleUrl: string) {
  const cli = new URL("../../", moduleUrl);
  const dotenv = new Dotenv({
    cwd: fileURLToPath(new URL("../../apps/api/", cli)),
  });
  const file = dotenv.find();
  const defaults = dotenv.find((_, directory) => {
    const path = join(directory, dotenv.defaults);
    return existsSync(path)
      ? { foundPath: directory, foundDotenv: path }
      : { foundPath: null, foundDotenv: null };
  });
  const apiUrl = devApiUrl(
    file ? readFileSync(file, "utf8") : undefined,
    defaults ? readFileSync(defaults, "utf8") : undefined,
    process.env,
  );
  const key = createHash("sha256").update(apiUrl).digest("hex");
  const directory = join(fileURLToPath(cli), ".kaneo-dev", key);
  return {
    apiUrl,
    configPath: join(directory, "config.json"),
    repoConfigPath: join(directory, REPO_CONFIG_FILE),
  };
}

// Source runs keep their own login and talk to the dev API, whatever the
// shell exports for the CLI.
export function devEnvironment(
  env: Environment,
  configPath: string,
  apiUrl: string,
): Environment {
  return {
    ...env,
    KANEO_CONFIG: configPath,
    KANEO_API_URL: apiUrl,
    KANEO_API_KEY: "",
    KANEO_WEB_URL: "",
    KANEO_PROFILE: "",
    KANEO_WORKSPACE: "",
    KANEO_PROJECT: "",
  };
}
