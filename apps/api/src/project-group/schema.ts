import { z } from "../openapi";

export const projectGroupParam = z.object({ id: z.string() });

export const workspaceIdQuery = z.object({ workspaceId: z.string() });

export const createProjectGroupBody = z.object({
  workspaceId: z.string(),
  name: z.string(),
});

export const updateProjectGroupBody = z.object({
  name: z.string(),
});
