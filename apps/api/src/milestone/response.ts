import { nullableResponseTimestamp, responseTimestamp, z } from "../openapi";

export const milestoneSchema = z
  .object({
    id: z.string(),
    projectId: z.string(),
    title: z.string().openapi({ description: "Unique within the project." }),
    description: z.string().nullable(),
    dueDate: nullableResponseTimestamp,
    state: z.enum(["active", "closed"]),
    createdAt: responseTimestamp,
    updatedAt: responseTimestamp,
  })
  .openapi("Milestone");

export const milestoneListSchema = z.array(milestoneSchema);
