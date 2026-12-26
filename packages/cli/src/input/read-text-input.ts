import { readFile } from "node:fs/promises";
import { Effect, Option } from "effect";
import { InvalidArgument } from "../errors/errors.js";
import { CliEnvironment } from "../services/cli-environment.js";
import { readStream } from "../tasks/read-stdin.js";

export type TextInput = {
  readonly value: Option.Option<string>;
  readonly file: Option.Option<string>;
  readonly flag: string;
};

export function stripByteOrderMark(text: string): string {
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

export const readTextSource = Effect.fnUntraced(function* (
  path: string,
  stdinError: { message: string; hint: string },
) {
  if (path === "-" && (yield* CliEnvironment).stdin.isTTY) {
    return yield* new InvalidArgument(stdinError);
  }
  const text = yield* Effect.tryPromise({
    try: () =>
      path === "-" ? readStream(process.stdin) : readFile(path, "utf8"),
    catch: () =>
      new InvalidArgument(
        path === "-"
          ? { message: "Could not read from stdin." }
          : {
              message: `Could not read ${path}.`,
              hint: "Check the path and that the file is readable.",
            },
      ),
  });
  return stripByteOrderMark(text);
});

export const readTextInput = Effect.fnUntraced(function* (input: TextInput) {
  if (Option.isSome(input.value) && Option.isSome(input.file)) {
    return yield* new InvalidArgument({
      message: `Pass either ${input.flag} or a file, not both.`,
    });
  }
  const file = Option.getOrUndefined(input.file);
  if (file === undefined && Option.getOrUndefined(input.value) !== "-")
    return input.value;
  const flag = file === undefined ? input.flag : `${input.flag}-file`;
  const text = yield* readTextSource(file ?? "-", {
    message: `${flag} - reads from stdin, but nothing is piped in.`,
    hint: `Pipe the text in, for example: cat notes.md | kaneo ... ${flag} -`,
  });
  return Option.some(text);
});
