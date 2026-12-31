import { mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Effect, Result } from "effect";
import { describe, expect, it, onTestFinished } from "vite-plus/test";
import { configPath } from "./config-path.js";
import { makeConfigStore } from "./config-store.js";
import { emptyConfig, withProfile } from "./format.js";

async function tempPath() {
  const directory = await mkdtemp(join(tmpdir(), "kaneo-cli-"));
  onTestFinished(() => rm(directory, { recursive: true, force: true }));
  return join(directory, "kaneo", "config.json");
}

describe("configPath", () => {
  it("honors KANEO_CONFIG, then XDG_CONFIG_HOME, then ~/.config", () => {
    expect(configPath({ KANEO_CONFIG: "/x/c.json" }, "/home/a")).toBe(
      "/x/c.json",
    );
    expect(configPath({ XDG_CONFIG_HOME: "/xdg" }, "/home/a")).toBe(
      "/xdg/kaneo/config.json",
    );
    expect(configPath({}, "/home/a")).toBe("/home/a/.config/kaneo/config.json");
  });
});

describe("makeConfigStore", () => {
  it("writes a private file in a private directory", async () => {
    const path = await tempPath();
    const store = makeConfigStore(path);
    expect(await Effect.runPromise(store.load)).toEqual(emptyConfig);
    const config = withProfile(emptyConfig, "work", () => ({
      apiUrl: "https://cloud.kaneo.app",
      token: "secret",
    }));
    await Effect.runPromise(store.save(config));
    expect((await stat(path)).mode & 0o777).toBe(0o600);
    expect((await stat(join(path, ".."))).mode & 0o777).toBe(0o700);
    expect(await Effect.runPromise(store.load)).toEqual(config);
  });

  it.each([
    { reason: "foreign", text: "api_key = legacy" },
    { reason: "foreign", text: '{"apiKey":"community"}' },
    {
      reason: "invalid",
      text: '{"kind":"kaneo-cli","version":1,"profiles":{}}',
    },
  ])("refuses to overwrite $text as $reason", async ({ reason, text }) => {
    const path = await tempPath();
    const store = makeConfigStore(path);
    await Effect.runPromise(store.save(emptyConfig));
    await writeFile(path, text);
    const result = await Effect.runPromise(
      Effect.result(store.save(emptyConfig)),
    );
    expect(Result.isFailure(result) && result.failure.reason).toBe(reason);
    expect(await readFile(path, "utf8")).toBe(text);
  });
});
