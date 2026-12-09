import type { client } from "@kaneo/libs";
import type { InferResponseType } from "hono/client";

export type Milestone = InferResponseType<
  (typeof client)["milestone"][":projectId"]["$get"],
  200
>[number];

export type MilestoneInput = {
  title?: string;
  description?: string | null;
  dueDate?: string | null;
  state?: "active" | "closed";
};
