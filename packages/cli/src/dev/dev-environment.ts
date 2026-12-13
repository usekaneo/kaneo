import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { normalizeBaseUrl } from "@kaneo/mcp/normalize-base-url";
import { parse } from "dotenv";
import { expand } from "dotenv-expand";
import { REPO_CONFIG_FILE } from "../config/repo-config.js";
import type { Environment } from "../render/capabilities.js";

/** The API's own default when the root `.env` doesn't set `KANEO_API_URL`. */
export const DEFAULT_DEV_API_URL = "http://localhost:1337";

/** The address the dev API reports for itself, from the root `.env` text. */
export function devApiUrl(dotenv: string | undefined): string {
  const parsed = parse(dotenv ?? "");
  if (!parsed.KANEO_API_URL?.trim()) return DEFAULT_DEV_API_URL;
  const { parsed: expanded } = expand({ parsed, processEnv: { ...parsed } });
  const value = expanded?.KANEO_API_URL?.trim();
  if (!value || !/^https?:\/\//i.test(value) || !URL.canParse(value))
    throw new Error(
      "Set KANEO_API_URL to an HTTP or HTTPS address in the root .env.",
    );
  return normalizeBaseUrl(value);
}

export function devSettings(moduleUrl: string) {
  const cli = new URL("../../", moduleUrl);
  const rootEnv = new URL("../../.env", cli);
  let dotenv: string | undefined;
  try {
    dotenv = readFileSync(rootEnv, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
  const apiUrl = devApiUrl(dotenv);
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
