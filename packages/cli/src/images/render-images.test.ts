import { Effect, Layer } from "effect";
import { HttpClient, HttpClientResponse } from "effect/http";
import { describe, expect, it } from "vite-plus/test";
import type { Environment } from "../render/capabilities.js";
import { CliEnvironment } from "../services/cli-environment.js";
import { captureOutput, testSession } from "../testing/test-layers.js";
import { pngBytes, solid } from "./image-fixtures.js";
import { showImages } from "./render-images.js";

const stream = { isTTY: true, columns: 40 };
const png = pngBytes(2, 4, solid(2, 4, [0, 128, 0, 255]));

function run(
  env: Environment,
  options: { readonly mode?: "json" | "human"; readonly max?: number } = {},
) {
  const requested: { url: string; authorization: string | undefined }[] = [];
  const output = captureOutput(options.mode ?? "human", { columns: 40 });
  const client = Layer.succeed(
    HttpClient.HttpClient,
    HttpClient.make((request, url) => {
      requested.push({
        url: url.toString(),
        authorization: request.headers.authorization,
      });
      const body = url.pathname.endsWith("/missing")
        ? new Response("", { status: 404 })
        : new Response(png, {
            headers: { "content-type": "image/png" },
          });
      return Effect.succeed(HttpClientResponse.fromWeb(request, body));
    }),
  );
  const environment = Layer.succeed(CliEnvironment, {
    env,
    cwd: "/",
    home: "/",
    platform: "darwin",
    stdin: stream,
    stdout: stream,
    stderr: stream,
  });
  const images = [
    { url: "/api/asset/a1", alt: "Login page " + "x".repeat(50) },
    { url: "/api/asset/missing", alt: "Gone" },
    { url: "//cdn.test/api/asset/c.png", alt: "" },
  ];
  return Effect.runPromise(
    showImages(images, { max: options.max }).pipe(
      Effect.provide(
        Layer.mergeAll(client, environment, output.layer, testSession()),
      ),
    ),
  ).then(() => ({ text: output.stdout.join(""), requested }));
}

describe("showImages", () => {
  it("draws each image with its caption, and placeholders for failures", async () => {
    const { text, requested } = await run({ KANEO_IMAGES: "blocks" });
    expect(requested).toEqual([
      {
        url: "https://kaneo.test/api/asset/a1",
        authorization: "Bearer test-token",
      },
      {
        url: "https://kaneo.test/api/asset/missing",
        authorization: "Bearer test-token",
      },
      { url: "https://cdn.test/api/asset/c.png", authorization: undefined },
    ]);
    const green = "\u001b[38;2;0;128;0;48;2;0;128;0m▀▀\u001b[39;49m";
    expect(text).toBe(
      [
        `  ${green}`,
        `  ${green}`,
        "  Login page " + "x".repeat(26) + "…",
        "",
        "  [image: Gone] · not found",
        "",
        `  ${green}`,
        `  ${green}`,
        "  Image",
        "",
        "",
      ].join("\n"),
    );
  });

  it("lists links when the terminal cannot show images", async () => {
    const { text, requested } = await run({ KANEO_IMAGES: "off" }, { max: 2 });
    expect(requested).toEqual([]);
    expect(text).toBe(
      [
        "  1. Login page " + "x".repeat(23) + "…",
        "     https://kaneo.test/api/asset/a1",
        "  2. Gone",
        "     https://kaneo.test/api/asset/missing",
        "  1 more image not shown",
        "",
        "",
      ].join("\n"),
    );
  });

  it("prints nothing in JSON mode", async () => {
    const { text, requested } = await run(
      { KANEO_IMAGES: "blocks" },
      { mode: "json" },
    );
    expect(text).toBe("");
    expect(requested).toEqual([]);
  });
});
