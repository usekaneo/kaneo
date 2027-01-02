import { z } from "../../openapi";

export const moveSubtasks = z.boolean().optional().openapi({
  description:
    "Also move subtasks in the same project, in the same transaction. A move takes the subtasks that share their parent's column; a move to a final column takes every unfinished subtask. Archived subtasks never move. Defaults to false, which leaves subtasks where they are.",
});

export const previewSubtaskMovesBody = z.object({
  taskIds: z.array(z.string()).min(1),
  status: z
    .string()
    .min(1)
    .openapi({ description: "The status the tasks are about to move to." }),
});

export const subtaskMovesSchema = z
  .object({
    subtasks: z
      .object({
        id: z.string(),
        projectId: z.string(),
        title: z.string(),
        number: z.number().nullable(),
      })
      .array(),
  })
  .openapi("SubtaskMoves");
