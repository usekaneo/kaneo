import test from "node:test";
import assert from "node:assert/strict";
import { assessGate } from "./ci-gate.mjs";

const successfulCiJobs = {
  "smoke-dependencies": "success",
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

test("only known non-PR events may skip smoke", () => {
  const jobs = { ...successfulCiJobs, smoke: "skipped" };
  assert.equal(
    assessGate({ eventName: "pull_request", jobs: successfulCiJobs }),
    "success",
  );
  for (const job of ["integration", "secret-scan"]) {
    assert.equal(
      assessGate({
        eventName: "pull_request",
        jobs: { ...successfulCiJobs, [job]: "skipped" },
      }),
      "failure",
      job,
    );
  }
  for (const eventName of ["pull_request", "unknown-event", undefined]) {
    assert.equal(assessGate({ eventName, jobs }), "failure");
  }
  for (const eventName of [
    "push",
    "workflow_dispatch",
    "workflow_call",
    "schedule",
  ]) {
    assert.equal(assessGate({ eventName, jobs }), "success", eventName);
    assert.equal(
      assessGate({ eventName, jobs: { ...jobs, "secret-scan": "skipped" } }),
      eventName === "schedule" ? "success" : "failure",
      eventName,
    );
  }
});

test("even scheduled runs require job results and reject non-successes", () => {
  const eventName = "schedule";
  const jobs = { ...successfulCiJobs, smoke: "skipped" };
  for (const job of ["smoke", "smoke-dependencies", "quality"]) {
    const incomplete = { ...jobs };
    delete incomplete[job];
    assert.equal(assessGate({ eventName, jobs: incomplete }), "failure", job);
  }
  for (const [job, status] of [
    ["smoke", "failure"],
    ["smoke-dependencies", "failure"],
    ["smoke-dependencies", "skipped"],
    ["quality", "cancelled"],
    ["quality", "skipped"],
    ["integration", "skipped"],
    ["storage", "skipped"],
    ["docker-build", "skipped"],
    ["split-images", "skipped"],
  ]) {
    assert.equal(
      assessGate({ eventName, jobs: { ...jobs, [job]: status } }),
      "failure",
      `${job}: ${status}`,
    );
  }
});
