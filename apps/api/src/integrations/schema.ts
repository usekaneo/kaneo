import { z } from "../openapi";

export const projectIdParam = z.object({ projectId: z.string() });

export const deletedSchema = z.object({ success: z.boolean() });

const integrationId = z.string().min(1).max(128).optional().openapi({
  description:
    "Which connected repository to use. Required once the project has several repositories from this provider.",
});

export const repositoryQuery = z.object({ integrationId });

export const importIssuesBody = z.object({
  projectId: z.string(),
  integrationId,
});
