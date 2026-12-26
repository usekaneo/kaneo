import {
  existsSync,
  mkdtempSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { Effect, Layer } from "effect";
import { Command } from "effect/cli";
import { FetchHttpClient } from "effect/http";
import { expect, it, vi } from "vite-plus/test";
import { globalFlags } from "../cli/global-flags.js";
import { ConfigStoreLive } from "../config/config-store.js";
import { repoConfigAt } from "../config/repo-config.js";
import { devEnvironment, devSettings } from "../dev/dev-environment.js";
import {
  CliEnvironment,
  processEnvironment,
} from "../services/cli-environment.js";
import { captureOutput, json } from "../testing/test-layers.js";
import { linkCommand } from "./link.js";

it("links a fresh development checkout with --token and no saved login", async ({
  onTestFinished,
}) => {
  const cwd = mkdtempSync(join(tmpdir(), "kaneo-cli-"));
  onTestFinished(() => rmSync(cwd, { recursive: true, force: true }));
  writeFileSync(
    join(cwd, ".env.local"),
    "KANEO_API_URL=https://dev.example/api",
  );
  const { apiUrl, configPath, repoConfigPath } = devSettings(
    pathToFileURL(join(cwd, "packages/cli/src/dev/run.ts")).href,
  );
  const environment = Layer.succeed(CliEnvironment, {
    ...processEnvironment(),
    env: devEnvironment({}, configPath, apiUrl),
    cwd,
    home: cwd,
    repoConfigPath,
  });
  const fetchMock = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(
      json([
        {
          id: "ws_1",
          slug: "acme",
          name: "Acme",
          logo: null,
          description: null,
          createdAt: "2026-01-01",
          role: null,
        },
      ]),
    )
    .mockResolvedValueOnce(
      json([
        {
          id: "p1",
          workspaceId: "ws_1",
          slug: "kan",
          name: "Kaneo",
          icon: null,
          description: null,
          archivedAt: null,
          position: 0,
          lastTaskNumber: 0,
        },
      ]),
    );

  const command = linkCommand.pipe(Command.withGlobalFlags(globalFlags));
  const link = Command.runWith(command, { version: "test" });
  await Effect.runPromise(
    link(["--token", "test-token", "-w", "acme", "-p", " KAN "]).pipe(
      Effect.provide(
        Layer.mergeAll(
          ConfigStoreLive,
          captureOutput().layer,
          NodeServices.layer,
        ),
      ),
      Effect.provide(environment),
      Effect.provideService(FetchHttpClient.Fetch, fetchMock),
    ),
  );

  expect(fetchMock).toHaveBeenCalledTimes(2);
  for (const [url, init] of fetchMock.mock.calls) {
    expect(String(url)).toMatch(/^https:\/\/dev\.example\/api\//);
    expect(new Headers(init?.headers).get("Authorization")).toBe(
      "Bearer test-token",
    );
  }
  expect(repoConfigAt(repoConfigPath)).toMatchObject({
    workspace: "ws_1",
    project: "KAN",
  });
  expect(statSync(dirname(repoConfigPath)).mode & 0o777).toBe(0o700);
  expect(existsSync(configPath)).toBe(false);
  expect(existsSync(join(cwd, ".kaneo.json"))).toBe(false);
});
