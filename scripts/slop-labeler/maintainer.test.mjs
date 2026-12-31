import assert from "node:assert/strict";
import { test } from "node:test";
import { checkPullRequest } from "./check.mjs";
import { fixture, flagged, writes, env, event } from "./test-fixtures.mjs";

test("the API author controls exclusion even if the actor and event author disagree", async () => {
  const changedEvent = {
    sender: { login: "maintainer" },
    pull_request: { number: 42, user: { login: "maintainer" } },
  };
  const { state, fetcher } = fixture({
    authorAccess: { permission: "none", role_name: "none" },
  });
  assert.equal(
    await checkPullRequest(
      changedEvent,
      { ...env, GITHUB_ACTOR: "maintainer" },
      fetcher,
      flagged,
    ),
    "flagged",
  );
  assert.ok(
    state.calls.some(({ pathname }) =>
      pathname.endsWith("/collaborators/contributor/permission"),
    ),
  );
});

test("write and admin access exclude the author before scanning or publishing", async (t) => {
  for (const permission of ["write", "admin"]) {
    const { state, fetcher } = fixture({
      pull: { user: { login: "maintainer" } },
      authorAccess: { permission },
    });
    const scan = t.mock.fn(flagged);
    assert.equal(
      await checkPullRequest(event, env, fetcher, scan),
      "maintainer",
    );
    assert.ok(
      state.calls[1].pathname.endsWith("/collaborators/maintainer/permission"),
    );
    assert.equal(scan.mock.callCount(), 0);
    assert.equal(writes(state).length, 0);
    assert.equal(
      state.calls.some(({ pathname }) => pathname.endsWith("/files")),
      false,
    );
  }
});

test("unavailable or invalid author permissions stop the scan without mutations", async (t) => {
  for (const options of [
    { authorAccess: { permission: "unknown" } },
    { pull: { user: null } },
    {
      intercept: ({ pathname, response }) =>
        pathname.endsWith("/permission") ? response({}, 404) : null,
    },
  ]) {
    const { state, fetcher } = fixture(options);
    const scan = t.mock.fn(flagged);
    await assert.rejects(checkPullRequest(event, env, fetcher, scan));
    assert.equal(scan.mock.callCount(), 0);
    assert.equal(writes(state).length, 0);
    assert.equal(
      state.calls.some((call) => call.pathname.endsWith("/files")),
      false,
    );
  }
});
