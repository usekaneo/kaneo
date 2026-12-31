import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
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
import { resolveAuthSecret } from "../../apps/api/src/utils/auth-secret";

const valid = "a".repeat(32);

describe("AUTH_SECRET resolution", () => {
  let directory: string;

  beforeEach(() => {
    vi.stubEnv("AUTH_SECRET", undefined);
    vi.stubEnv("AUTH_SECRET_FILE", undefined);
    directory = mkdtempSync(path.join(tmpdir(), "kaneo-auth-secret-"));
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    rmSync(directory, { recursive: true, force: true });
  });

  it("refuses to start without an authentication secret", () => {
    expect(() => resolveAuthSecret()).toThrow(/AUTH_SECRET is not set/);
  });
  it("rejects a secret shorter than 32 characters", () => {
    expect(() => resolveAuthSecret("a".repeat(31))).toThrow(/less than 32/);
  });

  it("uses the secret file when the direct value is empty", () => {
    const file = path.join(directory, "auth-secret");
    writeFileSync(file, `${valid}\n`);
    vi.stubEnv("AUTH_SECRET_FILE", file);
    vi.stubEnv("AUTH_SECRET", "");
    expect(resolveAuthSecret()).toBe(valid);
  });

  it("prefers a 32-character direct secret over an invalid file path", () => {
    vi.stubEnv("AUTH_SECRET", valid);
    vi.stubEnv("AUTH_SECRET_FILE", path.join(directory, "missing"));

    expect(resolveAuthSecret()).toBe(valid);
  });

  it("rejects a short file-backed AUTH_SECRET", () => {
    const file = path.join(directory, "auth-secret");
    vi.stubEnv("AUTH_SECRET_FILE", file);
    writeFileSync(file, "short\n");
    expect(() => resolveAuthSecret()).toThrow(/less than 32/);
  });
});
