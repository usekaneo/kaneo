import { responseTimestamp, z } from "../openapi";
import { savedViewConfigSchema } from "./config";

export const savedViewSchema = z
  .object({
    id: z.string(),
    projectId: z.string(),
    name: z.string(),
    config: savedViewConfigSchema,
    createdAt: responseTimestamp,
    updatedAt: responseTimestamp,
  })
  .openapi("SavedView");
