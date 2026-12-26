import { Cause, Effect } from "effect";
import { describe, expect, it } from "vite-plus/test";
import { EntryMissing } from "../errors/errors.js";
import type { OutputShape } from "./output.js";
import { classifyFailure, reportOutcome } from "./report-failure.js";
import { makeTheme } from "./theme.js";

function captureOutput() {
  const stdout: string[] = [];
  const stderr: string[] = [];
  const theme = makeTheme(false);
  const output: OutputShape = {
    mode: "json",
    theme,
    errTheme: theme,
    out: (text) => Effect.sync(() => void stdout.push(text)),
    err: (text) => Effect.sync(() => void stderr.push(text)),
  };
  return { output, stdout, stderr };
}

describe("classifyFailure", () => {
  it("describes build errors and unexpected defects", () => {
    const missing = classifyFailure(Cause.fail(new EntryMissing()), "");
    expect(missing.kind === "failure" && missing.failure.message).toBe(
      "src/index.ts is missing. It must default-export definePlugin(import.meta.url, { ... }).",
    );
    const defect = classifyFailure(Cause.die(new Error("boom")), "");
    expect(defect.kind === "failure" && defect.failure.message).toBe(
      "Unexpected error: boom",
    );
  });
});

describe("reportOutcome", () => {
  const failure = {
    kind: "failure",
    failure: { message: "Nope", hint: "Try x" },
  } as const;

  it("prints exactly the JSON error contract on stdout", async () => {
    const { output, stdout, stderr } = captureOutput();
    expect(await Effect.runPromise(reportOutcome(output, failure))).toBe(1);
    expect(stdout.join("")).toBe('{"error":"Nope"}\n');
    expect(stderr).toEqual([]);
  });

  it("exits with 130 after Ctrl+C", async () => {
    const { output } = captureOutput();
    const outcome = classifyFailure(Cause.interrupt(), "");
    expect(await Effect.runPromise(reportOutcome(output, outcome))).toBe(130);
  });
});
