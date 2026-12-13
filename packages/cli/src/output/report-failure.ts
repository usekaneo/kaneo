import { Cause, Effect } from "effect";
import { CliError } from "effect/cli";
import { describeError, type Failure } from "../errors/describe.js";
import { isAppError } from "../errors/is-app-error.js";
import type { Ui } from "../render/ui.js";
import type { OutputShape } from "./output.js";

export type Outcome =
  | { readonly kind: "help"; readonly text: string }
  | { readonly kind: "interrupted" }
  | { readonly kind: "failure"; readonly failure: Failure };

export function classifyFailure(
  cause: Cause.Cause<unknown>,
  captured: string,
  loginCommand?: string,
): Outcome {
  if (Cause.hasInterruptsOnly(cause)) return { kind: "interrupted" };
  const error = Cause.squash(cause);
  if (CliError.isCliError(error)) {
    if (error._tag === "ShowHelp") {
      const [first] = error.errors;
      if (!first) return { kind: "help", text: captured };
      return {
        kind: "failure",
        failure: {
          message: first.message,
          hint: `Run ${error.commandPath.join(" ")} --help to see the options.`,
        },
      };
    }
    return { kind: "failure", failure: { message: error.message, hint: null } };
  }
  if (isAppError(error)) {
    const failure = describeError(error);
    if (!loginCommand || !failure.hint) return { kind: "failure", failure };
    const hint =
      error._tag === "NotSignedIn"
        ? `Run ${loginCommand}.`
        : failure.hint.replace("kaneo login", loginCommand);
    return { kind: "failure", failure: { ...failure, hint } };
  }
  const message = error instanceof Error ? error.message : String(error);
  return {
    kind: "failure",
    failure: {
      message: `Unexpected error: ${message}`,
      hint: "Please report this at https://github.com/usekaneo/kaneo/issues",
    },
  };
}

export function renderFailure(ui: Ui, failure: Failure): string[] {
  const { theme, glyphs } = ui;
  const lines = [`${theme.danger(glyphs.cross)} ${failure.message}`];
  if (failure.hint)
    lines.push(`  ${theme.muted(`${glyphs.arrow} ${failure.hint}`)}`);
  return lines;
}

export const reportOutcome = (output: OutputShape, outcome: Outcome) =>
  Effect.gen(function* () {
    if (outcome.kind === "help") {
      yield* output.out(outcome.text);
      return;
    }
    if (outcome.kind === "interrupted") {
      if (output.mode === "human") yield* output.err("\n");
      yield* Effect.sync(() => {
        process.exitCode = 130;
      });
      return;
    }
    if (output.mode === "json") {
      yield* output.out(
        `${JSON.stringify({ error: outcome.failure.message })}\n`,
      );
    } else {
      yield* output.err(
        `${renderFailure(output.errUi, outcome.failure).join("\n")}\n`,
      );
    }
    yield* Effect.sync(() => {
      process.exitCode = 1;
    });
  });
