import * as NodeServices from "@effect/platform-node/NodeServices";
import { Effect, Layer } from "effect";
import { Command } from "effect/cli";
import { FetchHttpClient } from "effect/http";
import { root } from "../cli/root.js";
import {
  CliEnvironment,
  processEnvironment,
} from "../services/cli-environment.js";
import { Desktop } from "../services/desktop.js";
import { DeviceAuth } from "../services/device-auth.js";
import { captureOutput, memoryConfigStore } from "./test-layers.js";

type RequestLog = { method: string; path: string; body: unknown };

export async function runCommand(
  args: string[],
  respond: (path: string, query: URLSearchParams, method: string) => Response,
) {
  const output = captureOutput();
  const requests: RequestLog[] = [];
  const fetch: typeof globalThis.fetch = async (input, init) => {
    const request = new Request(input, init);
    const { pathname, searchParams } = new URL(request.url);
    const body = request.body ? await request.json() : undefined;
    requests.push({ method: request.method, path: pathname, body });
    return respond(pathname, searchParams, request.method);
  };
  const command = Command.runWith(root, {
    version: "test",
    renderErrors: false,
  });
  const result = await Effect.runPromise(
    Effect.result(
      command([
        "--api-url",
        "https://kaneo.test",
        "--token",
        "test-token",
        "-w",
        "ws_1",
        ...args,
      ]).pipe(
        Effect.provide(
          Layer.mergeAll(
            NodeServices.layer,
            memoryConfigStore().layer,
            output.layer,
            Layer.succeed(CliEnvironment, {
              ...processEnvironment(),
              env: {},
              repoConfigPath: "/missing/.kaneo.json",
            }),
            Layer.succeed(Desktop, {
              openUrl: () => Effect.succeed(false),
              copy: () => Effect.succeed(false),
            }),
            Layer.succeed(DeviceAuth, {
              requestCode: () => Effect.die("Unexpected login"),
              poll: () => Effect.die("Unexpected login"),
            }),
          ),
        ),
        Effect.provideService(FetchHttpClient.Fetch, fetch),
      ),
    ),
  );
  return { result, requests, stdout: output.stdout.join("") };
}
