import test from "node:test";
import assert from "node:assert/strict";
import { assessGate } from "./ci-gate.mjs";

const successfulCiJobs = {
  "smoke-dependencies": "success",
  "peekareq-tests": "success",
  "slop-labeler-tests": "success",
  quality: "success",
  typecheck: "success",
  unit: "success",
  "unit-web": "success",
  build: "success",
  "release-controls": "success",
  integration: "success",
  "docker-build": "success",
  workflows: "success",
  storage: "success",
  "split-images": "success",
  "secret-scan": "success",
  smoke: "success",
};

test("PR result gate requires smoke success and a present result", () => {
  const input = {
    eventName: "pull_request",
    jobs: successfulCiJobs,
  };
  assert.equal(assessGate(input), "success");
  for (const job of [
    "smoke",
    "integration",
    "storage",
    "docker-build",
    "split-images",
  ]) {
    for (const status of ["failure", "cancelled", "skipped"]) {
      assert.equal(
        assessGate({ ...input, jobs: { ...successfulCiJobs, [job]: status } }),
        "failure",
        `${job}: ${status} blocks PRs`,
      );
    }
  }
  const withoutSmoke = { ...successfulCiJobs };
  delete withoutSmoke.smoke;
  assert.equal(assessGate({ ...input, jobs: withoutSmoke }), "failure");
});

test("non-PR result gate allows smoke skips but keeps runtime suites required", () => {
  for (const [eventName, skippedSecretResult] of [
    ["push", "failure"],
    ["workflow_dispatch", "failure"],
    ["workflow_call", "failure"],
    ["schedule", "success"],
  ]) {
    const jobs = { ...successfulCiJobs, smoke: "skipped" };
    const input = { eventName, jobs };
    assert.equal(assessGate(input), "success", eventName);
    assert.equal(
      assessGate({ ...input, jobs: { ...jobs, "secret-scan": "skipped" } }),
      skippedSecretResult,
      `${eventName}: scheduled secret-scan exception stays narrow`,
    );
    for (const status of ["failure", "cancelled"]) {
      assert.equal(
        assessGate({ ...input, jobs: { ...jobs, smoke: status } }),
        "failure",
      );
    }
    for (const job of [
      "integration",
      "storage",
      "docker-build",
      "split-images",
    ]) {
      assert.equal(
        assessGate({ ...input, jobs: { ...jobs, [job]: "skipped" } }),
        "failure",
      );
    }
    const withoutSmoke = { ...jobs };
    delete withoutSmoke.smoke;
    assert.equal(assessGate({ ...input, jobs: withoutSmoke }), "failure");
  }
});

test("unknown event context does not authorize a smoke skip", () => {
  for (const eventName of [undefined, "unknown-event"]) {
    assert.equal(
      assessGate({
        eventName,
        jobs: { ...successfulCiJobs, smoke: "skipped" },
      }),
      "failure",
    );
  }
});

test("result gate requires successful quality checks on every CI event", () => {
  for (const eventName of [
    "pull_request",
    "push",
    "workflow_dispatch",
    "workflow_call",
    "schedule",
  ]) {
    const jobs = {
      ...successfulCiJobs,
      smoke: eventName === "pull_request" ? "success" : "skipped",
    };
    const input = { eventName, jobs };
    assert.equal(assessGate(input), "success", `${eventName}: all checks pass`);
    const withoutQuality = { ...jobs };
    delete withoutQuality.quality;
    assert.equal(
      assessGate({ ...input, jobs: withoutQuality }),
      "failure",
      `${eventName}: missing quality result blocks the gate`,
    );
    for (const quality of ["failure", "cancelled", "skipped"]) {
      assert.equal(
        assessGate({ ...input, jobs: { ...jobs, quality } }),
        "failure",
        `${eventName}: ${quality} quality checks block the gate`,
      );
    }
  }
});
