import { responseTimestamp, z } from "../openapi";

export const projectGroupSchema = z
  .object({
    id: z.string(),
    workspaceId: z.string(),
    name: z.string(),
    position: z.number().openapi({ description: "Sidebar order, ascending." }),
    createdAt: responseTimestamp,
    updatedAt: responseTimestamp,
  })
  .openapi("ProjectGroup");

export const projectGroupStatisticsSchema = z
  .object({
    completionPercentage: z.number().openapi({
      description:
        "Combined progress of the group's active projects, weighted by task count.",
    }),
    totalTasks: z.number().openapi({
      description: "Tasks across the group's active projects.",
    }),
    projectCount: z.number().openapi({
      description: "Active projects in the group.",
    }),
  })
  .openapi("ProjectGroupStatistics");

export const projectGroupListItemSchema = projectGroupSchema
  .extend({ statistics: projectGroupStatisticsSchema })
  .openapi("ProjectGroupListItem");

export const projectGroupListSchema = z.array(projectGroupListItemSchema);
