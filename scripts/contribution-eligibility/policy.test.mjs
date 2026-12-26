import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { assessIssues, authorExemption, validatePolicy } from "./policy.mjs";

const account = {
  id: 123,
  login: "trusted",
  reason: "Reviewed contributions.",
};
const policy = {
  maintainers: [],
  vouchedContributors: [account],
  exemptBots: [{ ...account, id: 456 }],
};
const author = { id: 123, login: "trusted", type: "User" };

test("checked-in policy grants match the reviewed account IDs", async () => {
  const current = validatePolicy(
    JSON.parse(
      await readFile(
        new URL("../../.github/contribution-policy.json", import.meta.url),
        "utf8",
      ),
    ),
  );
  assert.deepEqual(
    current.exemptBots.map((entry) => entry.id).sort((a, b) => a - b),
    [29139614, 49699333],
  );
  assert.deepEqual(
    current.vouchedContributors.map((entry) => entry.id),
    [115077240, 651050],
  );
  assert.deepEqual(
    current.maintainers.map((entry) => entry.id),
    [44305048, 127273550, 176929823],
  );
});

test("a reused username cannot inherit a voucher", () => {
  assert.equal(authorExemption({ ...author, id: 999 }, null, policy), null);
});

test("only explicit bots are exempt; human and bot vouchers cannot be exchanged", () => {
  assert.ok(authorExemption({ ...author, id: 456, type: "Bot" }, null, policy));
  assert.equal(
    authorExemption(
      { ...author, type: "Bot" },
      { permission: "admin" },
      policy,
    ),
    null,
  );
  assert.equal(authorExemption({ ...author, id: 456 }, null, policy), null);
});

test("maintainer permissions are checked rather than contributor association", () => {
  const newcomer = { ...author, id: 999, author_association: "MEMBER" };
  assert.ok(authorExemption(newcomer, { permission: "admin" }, policy));
  assert.ok(authorExemption(newcomer, { permission: "maintain" }, policy));
  assert.equal(
    authorExemption(newcomer, { permission: "write" }, policy),
    null,
  );
  assert.equal(authorExemption(newcomer, null, policy), null);
});

test("policy rejects missing lists, ambiguous identities and undocumented grants", () => {
  assert.throws(() => validatePolicy({ maintainers: [], exemptBots: [] }));
  for (const invalid of [
    { id: "123" },
    { id: 0 },
    { id: Number.MAX_SAFE_INTEGER + 1 },
    { login: "" },
    { reason: " " },
  ]) {
    assert.throws(() =>
      validatePolicy({
        ...policy,
        vouchedContributors: [{ ...account, ...invalid }],
      }),
    );
  }
  assert.throws(() => validatePolicy({ ...policy, exemptBots: [account] }));
  assert.throws(() => authorExemption({}, null, policy));
});

test("an existing open approved issue is required; one valid link suffices", () => {
  const approved = {
    number: 12,
    state: "open",
    labels: [{ name: "ready-for-contribution" }],
  };
  for (const invalid of [
    { ...approved, labels: [{ name: "good first issue" }] },
    { ...approved, pull_request: { url: "https://example.invalid" } },
  ]) {
    assert.equal(assessIssues([invalid]).state, "failure");
  }
  assert.equal(
    assessIssues([{ ...approved, state: "closed" }, approved]).state,
    "success",
  );
});
