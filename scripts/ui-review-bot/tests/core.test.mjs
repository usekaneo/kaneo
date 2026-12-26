import assert from "node:assert/strict";
import test from "node:test";
import { cliOptions } from "../cli.mjs";
import {
  completion,
  localPath,
  prNumber,
  samplePlan,
  validatePlan,
} from "../core.mjs";
import { installFixtures } from "../fixtures.mjs";
import { readKey } from "../read-key.mjs";
import { DEFAULT_MODEL, getModelReasoning } from "../vision-model.mjs";

test("key-file parsing handles quotes and comments without evaluating shell expressions", () => {
  assert.equal(
    readKey('API_KEY="example-token-for-testing" # comment'),
    "example-token-for-testing",
  );
  assert.equal(
    readKey("export OPENROUTER_API_KEY=example-token-for-testing # comment"),
    "example-token-for-testing",
  );
  assert.throws(() => readKey("API_KEY="));
  assert.throws(() => readKey("API_KEY=\nANOTHER_OPTION=not-a-key"));
  assert.throws(() => readKey("OPENROUTER_API_KEY= # deliberately empty"));
  assert.equal(
    readKey("API_KEY='$(do-not-execute-this)'"),
    "$(do-not-execute-this)",
  );
});

test("vision model selection works without unrelated catalog pricing", async (t) => {
  const architecture = {
    input_modalities: ["image"],
    output_modalities: ["text"],
  };
  t.mock.method(globalThis, "fetch", async () =>
    Response.json({
      data: [
        { id: "other/vision", architecture },
        { id: "test/vision:batch", architecture },
        { id: "test/text", architecture: { input_modalities: ["text"] } },
        {
          id: "test/vision",
          architecture,
          reasoning: { supports_max_tokens: true },
        },
      ],
    }),
  );
  assert.deepEqual(await getModelReasoning("test/vision"), {
    max_tokens: 512,
    exclude: true,
  });
  assert.equal(await getModelReasoning("other/vision"), undefined);
  for (const id of ["test/vision:batch", "test/text", "test/missing"])
    await assert.rejects(getModelReasoning(id), /unavailable/);
});

test("only Kaneo PRs and local application routes are accepted", () => {
  assert.equal(prNumber("https://github.com/usekaneo/kaneo/pull/1719"), 1719);
  for (const input of [
    "1;echo token",
    "https://github.com/other/repo/pull/1",
    "-1",
  ])
    assert.throws(() => prNumber(input));
  for (const input of [
    "//evil.example",
    "/\\evil.example",
    "https://evil.example",
    "/api/auth/change-password",
    "/x/../api/auth",
  ])
    assert.throws(() => localPath(input));
  assert.equal(
    localPath("/dashboard/settings?tab=account"),
    "/dashboard/settings?tab=account",
  );
});

test("AI plans cannot execute code and remain bounded", () => {
  const scenario = samplePlan().scenarios[0];
  for (const action of [
    { type: "evaluate", by: "text", name: "x" },
    { type: "click", by: "css", name: "body" },
  ]) {
    assert.throws(() =>
      validatePlan({ scenarios: [{ ...scenario, actions: [action] }] }),
    );
  }
  assert.equal(
    validatePlan({ scenarios: Array(4).fill(scenario) }).scenarios.length,
    3,
  );
});

test("browser requests cannot leak to external endpoints or mutate a real API", async () => {
  let intercept;
  const context = {
    addInitScript: async () => {},
    route: async (_, fn) => {
      intercept = fn;
    },
    routeWebSocket: async () => {},
  };
  const diagnostics = { unhandled: [], blocked: [] };
  await installFixtures(context, "http://127.0.0.1:1234", diagnostics);
  async function request(url, method = "GET") {
    let result;
    await intercept({
      request: () => ({ url: () => url, method: () => method }),
      abort: () => {
        result = "blocked";
      },
      continue: () => {
        result = "continue";
      },
      fulfill: (x) => {
        result = x;
      },
    });
    return result;
  }
  assert.equal(await request("https://example.com/tracker"), "blocked");
  assert.equal(await request("http://127.0.0.1:1234/src/main.tsx"), "continue");
  assert.equal(
    (await request("http://127.0.0.1:4799/api/auth/change-password", "POST"))
      .status,
    200,
  );
  assert.equal(
    (await request("http://127.0.0.1:4799/api/unknown")).status,
    501,
  );
});

function completionArgs(model = "test/model") {
  return {
    token: "test-key",
    model,
    messages: [],
    signal: new AbortController().signal,
    run: {
      calls: 0,
      usage: { input: 0, output: 0, cost: 0, costKnown: true },
    },
  };
}

test("provider errors never echo a request or credential", async (t) => {
  const args = completionArgs();
  t.mock.method(globalThis, "fetch", async () =>
    Response.json(
      { error: { code: 401, message: args.token } },
      { status: 401 },
    ),
  );
  await assert.rejects(
    completion(args),
    (error) =>
      !error.message.includes(args.token) && error.message.includes("401"),
  );
});

test("CLI requires an explicit PR and rejects misspelled flags before spending or posting", () => {
  assert.throws(() => cliOptions([]), /exactly one/);
  assert.throws(() => cliOptions(["1719", "1720"]), /exactly one/);
  assert.throws(() => cliOptions(["1719", "--no-pots"]));
  assert.throws(() => cliOptions(["1719", "--model"]));
  const options = cliOptions(["1719", "--no-post", "--capture-only"]);
  assert.equal(options.number, 1719);
  assert.equal(options.post, false);
  assert.equal(options.mode, "capture");
});

const throttled = () =>
  Response.json(
    { error: { code: 429 } },
    { status: 429, headers: { "retry-after": "0" } },
  );
const success = () =>
  Response.json({
    choices: [{ message: { content: '{"summary":"done"}' } }],
    usage: { prompt_tokens: 100, completion_tokens: 20, cost: 0.001 },
  });

test("OpenRouter retries a selected model within budget and records returned usage", async (t) => {
  const args = completionArgs();
  const responses = [throttled(), success(), throttled()];
  const fetcher = t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.equal(url, "https://openrouter.ai/api/v1/chat/completions");
    assert.equal(
      new Headers(options.headers).get("Authorization"),
      "Bearer test-key",
    );
    assert.equal(JSON.parse(options.body).model, "test/model");
    return responses.shift();
  });
  assert.deepEqual(await completion(args), { summary: "done" });
  assert.equal(args.run.calls, 2);
  assert.deepEqual(args.run.usage, {
    input: 100,
    output: 20,
    cost: 0.001,
    costKnown: true,
  });
  args.run.calls = 4;
  await assert.rejects(completion(args), /429/);
  assert.equal(args.run.calls, 5);
  await assert.rejects(completion(args), /five-call limit/);
  assert.equal(fetcher.mock.callCount(), 3);
});

test("default provider outage switches to a vision fallback and keeps it for the run", async (t) => {
  const args = completionArgs(DEFAULT_MODEL);
  args.run.reasoning = { max_tokens: 512 };
  const requests = [];
  t.mock.method(globalThis, "fetch", async (_, options) => {
    const body = JSON.parse(options.body);
    requests.push(body);
    return body.model === DEFAULT_MODEL ? throttled() : success();
  });
  await completion(args);
  await completion(args);
  const fallback = "google/gemini-2.5-flash-lite";
  assert.deepEqual(
    requests.map((request) => request.model),
    [DEFAULT_MODEL, fallback, fallback],
  );
  assert.equal(requests[1].reasoning, undefined);
  assert.deepEqual(args.run.modelsUsed, [fallback]);
});

test("framing accepts only bounded semantic targets, never selectors or executable code", () => {
  const scenario = samplePlan().scenarios[0];
  for (const focus of [
    { by: "css", name: "body" },
    { by: "text", name: "" },
    { by: "text", name: "x".repeat(201) },
  ])
    assert.throws(
      () => validatePlan({ scenarios: [{ ...scenario, focus }] }),
      /Invalid screenshot target/,
    );
});
