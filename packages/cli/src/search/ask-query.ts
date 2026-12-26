import { Effect } from "effect";
import { Prompt } from "effect/cli";
import { Cancelled } from "../errors/errors.js";
import { Output } from "../output/output.js";
import { promptTheme } from "../prompts/prompt-theme.js";

export const askQuery = Effect.fnUntraced(function* () {
  const output = yield* Output;
  return yield* Prompt.run(
    Prompt.String({
      message: "Search for",
      validate: (value) =>
        value.trim() === ""
          ? Effect.fail("Type a few words to search for")
          : Effect.succeed(value.trim()),
      theme: promptTheme(output.ui),
    }),
  ).pipe(Effect.catchTag("QuitError", () => Effect.fail(new Cancelled())));
});
