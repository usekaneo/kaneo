import { Argument, Command, Flag } from "effect/cli";
import { ApiLayer } from "../api-layer.js";
import { runTaskComment } from "../task/comment.js";

export const commentAdd = Command.make(
  "add",
  {
    task: Argument.String("task").pipe(
      Argument.withDescription("Ticket id such as KAN-12, or the task id"),
    ),
    text: Argument.String("text").pipe(
      Argument.withDescription(
        "The comment in Markdown, or - for stdin; read from stdin when left out",
      ),
      Argument.variadic(),
    ),
    file: Flag.String("file").pipe(
      Flag.withAlias("F"),
      Flag.withDescription("Read the comment from a file, or - for stdin"),
      Flag.optional,
    ),
  },
  runTaskComment,
).pipe(
  Command.withDescription("Add a comment to a task"),
  Command.provide(ApiLayer),
);
