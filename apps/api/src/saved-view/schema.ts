import { z } from "../openapi";
import { savedViewConfigSchema } from "./config";

const name = z.string().trim().min(1).max(100);

export const savedViewProjectParam = z.object({ projectId: z.string() });
export const savedViewParam = savedViewProjectParam.extend({ id: z.string() });

export const createSavedViewBody = z.object({
  name,
  config: savedViewConfigSchema,
});

export const updateSavedViewBody = z
  .object({
    name: name.optional(),
    config: savedViewConfigSchema.optional(),
  })
  .refine((body) => body.name !== undefined || body.config !== undefined, {
    message: "Provide a name or a config",
  });
