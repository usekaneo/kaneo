import { Effect, type Option } from "effect";
import { Argument, Command } from "effect/cli";
import { createComment } from "../../api/task-actions.js";
import { readCommentText } from "../../comments/read-comment-input.js";
import { emit } from "../../output/emit.js";
import { withSpinner } from "../../output/spinner.js";
import { renderCommentAdded } from "../../tasks/render-comment-added.js";
import { resolveTask } from "../../tasks/resolve-task.js";
import { ApiLayer } from "../api-layer.js";

export const runTaskComment = Effect.fn("command.task.comment")(
  function* (options: {
    readonly task: string;
    readonly text: ReadonlyArray<string>;
    readonly file?: Option.Option<string>;
  }) {
    const content = yield* readCommentText({
      words: options.text,
      file: options.file,
      command: `kaneo ${options.file ? "comment add" : "task comment"} ${options.task}`,
      prompt: `Comment on ${options.task}`,
      emptyHint: "Pass the text after the task, or pipe it on stdin.",
    });
    const resolved = yield* withSpinner(`Loading ${options.task}`)(
      resolveTask(options.task),
    );
    const label = resolved.ticketId ?? resolved.task.id.slice(0, 8);
    const comment = yield* withSpinner(`Commenting on ${label}`)(
      createComment(resolved.task.id, content),
    );

    yield* emit(
      {
        id: comment.id,
        taskId: comment.taskId,
        content: comment.content ?? content,
        createdAt: comment.createdAt,
        url: resolved.url,
      },
      (ui) =>
        renderCommentAdded(ui, {
          label,
          url: resolved.url,
          content: comment.content ?? content,
        }),
    );
  },
);

export const taskComment = Command.make(
  "comment",
  {
    task: Argument.String("task").pipe(
      Argument.withDescription("Ticket id such as KAN-12, or the task id"),
    ),
    text: Argument.String("text").pipe(
      Argument.withDescription("The comment; read from stdin when left out"),
      Argument.variadic(),
    ),
  },
  runTaskComment,
).pipe(
  Command.withDescription("Add a comment to a task"),
  Command.provide(ApiLayer),
);
