import type { Context, Next } from "hono";
import { ApiError } from "../../errors/api-error";
import { getUserAccess } from "./get-instance-access";

/**
 * For settings that could be used to take over an administrator's account, so
 * no custom role can grant them. Runs after `requireUserSession`.
 */
export async function requireInstanceAdmin(c: Context, next: Next) {
  if (!(await getUserAccess(c.get("user").id)).isAdmin) {
    throw new ApiError(403, {
      code: "INSTANCE_ADMIN_REQUIRED",
      message: "Only administrators can do this.",
    });
  }
  return next();
}
