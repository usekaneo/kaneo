import { mkdtempSync, rmSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vite-plus/test";
import { resolveFileSecret } from "../../apps/api/src/utils/file-secret";
import getSettings from "../../apps/api/src/utils/get-settings";

describe("file-backed secrets", () => {
  let directory: string;
  let file: string;

  beforeEach(() => {
    directory = mkdtempSync(path.join(tmpdir(), "kaneo-file-secret-"));
    file = path.join(directory, "oauth-secret");
    vi.stubEnv("CUSTOM_OAUTH_CLIENT_ID", "client");
    vi.stubEnv("CUSTOM_OAUTH_CLIENT_SECRET", undefined);
    vi.stubEnv("CUSTOM_OAUTH_CLIENT_SECRET_FILE", file);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    rmSync(directory, { recursive: true, force: true });
  });

  it("reads a file-backed OAuth secret and exposes OAuth availability", () => {
    writeFileSync(file, " secret with spaces \r\n");
    expect(resolveFileSecret("CUSTOM_OAUTH_CLIENT_SECRET")).toBe(
      " secret with spaces ",
    );
    expect(getSettings().hasCustomOAuth).toBe(true);

    unlinkSync(file);
    expect(getSettings().hasCustomOAuth).toBe(true);
  });

  it("rejects missing and empty files instead of silently disabling OAuth", () => {
    expect(() => getSettings()).toThrow(
      "CUSTOM_OAUTH_CLIENT_SECRET_FILE could not be read",
    );

    writeFileSync(file, "\n");
    expect(() => getSettings()).toThrow(
      "CUSTOM_OAUTH_CLIENT_SECRET_FILE points to an empty file",
    );
  });
});
