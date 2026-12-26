import { Effect, Option } from "effect";
import { Prompt } from "effect/cli";
import { COMMENT_MAX_LENGTH } from "../api/task-actions.js";
import { Cancelled, InvalidArgument } from "../errors/errors.js";
import { readTextSource } from "../input/read-text-input.js";
import { Output } from "../output/output.js";
import { promptTheme } from "../prompts/prompt-theme.js";
import { CliEnvironment } from "../services/cli-environment.js";
import { normalizeComment } from "../tasks/comment-text.js";

type CommentInput = {
  readonly words: ReadonlyArray<string>;
  readonly file?: Option.Option<string>;
  readonly command: string;
  readonly prompt: string;
  readonly emptyHint: string;
};

const readComment = Effect.fnUntraced(function* (input: CommentInput) {
  const file = input.file ? Option.getOrUndefined(input.file) : undefined;
  if (input.words.length > 0 && file !== undefined) {
    return yield* new InvalidArgument({
      message: "Pass the comment as text or with --file, not both.",
    });
  }
  const dash =
    input.file !== undefined &&
    input.words.length === 1 &&
    input.words[0] === "-";
  if (input.words.length > 0 && !dash) return input.words.join(" ");
  const environment = yield* CliEnvironment;
  if (file !== undefined || dash || !environment.stdin.isTTY) {
    return yield* readTextSource(file ?? "-", {
      message: "- reads the comment from stdin, but nothing is piped in.",
      hint: `Pipe the text in, for example: cat notes.md | ${input.command} -F -`,
    });
  }
  const output = yield* Output;
  if (!output.interactive) {
    return yield* new InvalidArgument({
      message: "Pass the comment text.",
      hint: `Pass it after the id or on stdin, for example: ${input.command} "New text".`,
    });
  }
  return yield* Prompt.run(
    Prompt.String({
      message: input.prompt,
      validate: (value) =>
        value.trim() === ""
          ? Effect.fail("Write the comment, or press Ctrl+C to cancel")
          : Effect.succeed(value),
      theme: promptTheme(output.ui),
    }),
  ).pipe(Effect.catchTag("QuitError", () => Effect.fail(new Cancelled())));
});

export const readCommentText = Effect.fnUntraced(function* (
  input: CommentInput,
) {
  const content = normalizeComment(yield* readComment(input));
  if (content === "") {
    return yield* new InvalidArgument({
      message: "The comment is empty.",
      hint: input.emptyHint,
    });
  }
  if (content.length > COMMENT_MAX_LENGTH) {
    return yield* new InvalidArgument({
      message: `The comment is ${content.length} characters long, and the limit is ${COMMENT_MAX_LENGTH}.`,
    });
  }
  return content;
});
