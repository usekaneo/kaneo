import type { client } from "@kaneo/libs";
import type { InferResponseType } from "hono/client";

// A project group with its combined statistics, as returned by the list route.
export type ProjectGroup = InferResponseType<
  (typeof client)["project-group"]["$get"],
  200
>[number];
