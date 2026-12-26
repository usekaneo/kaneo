import { Cause, Effect } from "effect";
import { expect, it, vi } from "vite-plus/test";
import { makeOutput } from "./output.js";
import { classifyFailure, reportOutcome } from "./report-failure.js";

function captureOutput() {
  const sinks = { out: vi.fn(), err: vi.fn() };
  const output = makeOutput(
    "json",
    {
      env: {},
      cwd: "/plugin",
      stdout: { isTTY: false },
      stderr: { isTTY: false },
    },
    sinks,
  );
  return { output, ...sinks };
}

it("reports unexpected defects as one JSON error without the human hint", async () => {
  const { output, out, err } = captureOutput();
  const outcome = classifyFailure(Cause.die(new Error("boom")), "");
  expect(await Effect.runPromise(reportOutcome(output, outcome))).toBe(1);
  expect(out).toHaveBeenCalledExactlyOnceWith(
    '{"error":"Unexpected error: boom"}\n',
  );
  expect(err).not.toHaveBeenCalled();
});

it("exits with 130 after Ctrl+C", async () => {
  const { output } = captureOutput();
  const outcome = classifyFailure(Cause.interrupt(), "");
  expect(await Effect.runPromise(reportOutcome(output, outcome))).toBe(130);
});
