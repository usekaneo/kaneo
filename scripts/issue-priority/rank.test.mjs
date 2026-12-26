import assert from "node:assert/strict";
import { test } from "node:test";
import { rankAndLabel } from "./rank.mjs";

const event = { action: "opened", issue: { number: 42 } };
const env = {
  GITHUB_REPOSITORY: "usekaneo/kaneo",
  GH_TOKEN: "github-test-token",
  OPENROUTER_API_KEY: "openrouter-test-key",
};

const issue = {
  state: "open",
  title: "Broken board $(touch /tmp/should-not-run)",
  body: "Tasks disappear after refresh.",
  labels: [{ name: "bug" }],
};
const triaged = { ...issue, labels: [{ name: "priority:urgent" }] };
const decisionFor = (choice) => ({
  answers: { priority: { type: "choice", choice } },
});

test("Jev ranks issue content and adds the matching existing label", async () => {
  const calls = [];
  const replies = [
    issue,
    decisionFor("high"),
    issue,
    [{ name: "priority:high" }],
  ];
  const fetcher = async (url, options) => {
    calls.push({ url, options });
    return Response.json(replies.shift());
  };
  assert.equal(await rankAndLabel(event, env, fetcher), "high");
  assert.equal(calls[1].url, "https://openrouter.ai/api/alpha/decisions");
  assert.equal(
    calls[1].options.headers.Authorization,
    "Bearer openrouter-test-key",
  );
  const decision = JSON.parse(calls[1].options.body);
  assert.match(decision.model, /\S/);
  assert.equal(decision.state.title, issue.title);
  assert.deepEqual(decision.state.labels, ["bug"]);
  assert.deepEqual(Object.keys(decision.questions.priority.criteria), [
    "urgent",
    "high",
    "medium",
    "low",
  ]);
  const writes = calls.filter(({ url }) => url.endsWith("/issues/42/labels"));
  assert.equal(writes.length, 1);
  assert.equal(writes[0].options.method, "POST");
  assert.deepEqual(JSON.parse(writes[0].options.body), {
    labels: ["priority:high"],
  });
});

test("an existing priority keeps human triage and skips Jev", async (t) => {
  const fetcher = t.mock.fn(async () => Response.json(triaged));
  assert.equal(await rankAndLabel(event, env, fetcher), null);
  assert.equal(fetcher.mock.callCount(), 1);
});

test("an unknown Jev answer never writes a label", async (t) => {
  const replies = [issue, decisionFor("critical")];
  const fetcher = t.mock.fn(async () => Response.json(replies.shift()));
  await assert.rejects(rankAndLabel(event, env, fetcher), /invalid priority/);
  assert.equal(fetcher.mock.callCount(), 2);
});

test("a priority added during ranking wins over Jev", async (t) => {
  const replies = [issue, decisionFor("low"), triaged];
  const fetcher = t.mock.fn(async () => Response.json(replies.shift()));
  assert.equal(await rankAndLabel(event, env, fetcher), null);
  assert.equal(fetcher.mock.callCount(), 3);
});
