import assert from "node:assert/strict";
import test from "node:test";
import { GitHub } from "./github.mjs";

const token = "synthetic-token";

test("GraphQL permission diagnostics are bounded and redact tokens and response data", async () => {
  const response = {
    data: { privateData: "not-for-logs" },
    errors: [
      {
        type: "FORBIDDEN",
        message: `Rejected ${token}\n::error::injected${"x".repeat(10_000)}`,
        extensions: { privateData: "not-for-logs" },
      },
    ],
  };
  const github = new GitHub(
    { GITHUB_REPOSITORY: "test/repo", GH_TOKEN: token },
    async () => Response.json(response),
  );
  await assert.rejects(github.convertToDraft("PR_test_1"), (error) => {
    assert.match(error.message, /FORBIDDEN: Rejected \[redacted\]/);
    assert.ok(error.message.length < 1_100);
    assert.equal(error.message.includes(token), false);
    assert.equal(error.message.includes("not-for-logs"), false);
    assert.equal(/\p{Cc}/u.test(error.message), false);
    return true;
  });
});

test("pagination rejects a cursor that cycles back to an earlier page", async () => {
  const cursors = ["a", "b", "a", null];
  const github = new GitHub(
    { GITHUB_REPOSITORY: "test/repo", GH_TOKEN: token },
    async () => {
      const endCursor = cursors.shift();
      const timelineItems = {
        nodes: [],
        pageInfo: { hasNextPage: Boolean(endCursor), endCursor },
      };
      return Response.json({
        data: { repository: { pullRequest: { timelineItems } } },
      });
    },
  );
  await assert.rejects(github.readyForReviewActors(1), /pagination cursor/);
  assert.deepEqual(cursors, [null]);
});
