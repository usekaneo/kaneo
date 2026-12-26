import { Effect, Option } from "effect";
import { Prompt } from "effect/cli";
import { Cancelled, InvalidArgument } from "../errors/errors.js";
import { Output } from "../output/output.js";
import { promptTheme } from "./prompt-theme.js";

const examples = {
  column: '"QA"',
  field: '"Story points" --type number',
  label: "Bug",
  project: '"Kaneo Web"',
  task: '"Fix login redirect"',
  workspace: '"Acme Studio"',
};

export const createName = Effect.fnUntraced(function* (
  item: keyof typeof examples,
  input: Option.Option<string>,
) {
  const given = Option.getOrUndefined(input)?.trim();
  if (given) return given;

  const output = yield* Output;
  const field = item === "task" ? "title" : "name";
  if (!output.interactive) {
    return yield* new InvalidArgument({
      message: `A ${item} ${field} is required.`,
      hint: `Pass it as the first argument, for example kaneo ${item} create ${examples[item]}.`,
    });
  }
  return yield* Prompt.run(
    Prompt.String({
      message: `${item.charAt(0).toUpperCase()}${item.slice(1)} ${field}`,
      validate: (value) =>
        value.trim()
          ? Effect.succeed(value.trim())
          : Effect.fail(`Enter a ${field}`),
      theme: promptTheme(output.ui),
    }),
  ).pipe(Effect.catchTag("QuitError", () => Effect.fail(new Cancelled())));
});
