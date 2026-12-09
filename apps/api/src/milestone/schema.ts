import { z } from "../openapi";

export const projectIdParam = z.object({ projectId: z.string() });

export const milestoneParam = z.object({ id: z.string() });

const title = z.string().trim().min(1).max(255);
const description = z.string().max(10_000).nullable();
const dueDate = z.string().nullable().openapi({
  description: "ISO 8601 date or date-time; null clears it.",
});
const state = z.enum(["active", "closed"]);

export const createMilestoneBody = z.object({
  title,
  description: description.optional(),
  dueDate: dueDate.optional(),
  state: state.optional(),
});

export const updateMilestoneBody = z
  .object({ title, description, dueDate, state })
  .partial()
  .refine(
    (changes) => Object.keys(changes).length > 0,
    "Provide at least one milestone field",
  );

export const updateTaskMilestoneBody = z.object({
  milestoneId: z.string().nullable().openapi({
    description:
      "A milestone of the task's project, or null to remove the task from its milestone.",
  }),
});
