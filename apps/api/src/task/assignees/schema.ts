import { z } from "../../openapi";

export const MAX_ASSIGNEES = 50;

export const assigneeIdsSchema = z.array(z.string().min(1)).max(MAX_ASSIGNEES);

export const taskAssigneesSchema = z
  .array(
    z
      .object({
        id: z.string(),
        name: z.string(),
        image: z.string().nullable(),
      })
      .openapi("TaskAssignee"),
  )
  .openapi({
    description:
      "Everyone assigned to the task, in the order they were assigned. The first one is also in the singular assignee fields.",
  });
