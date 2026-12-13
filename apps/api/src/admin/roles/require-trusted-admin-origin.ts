import type { Context, Next } from "hono";
import { auth } from "../../auth";
import { ApiError } from "../../errors/api-error";

export async function requireTrustedAdminOrigin(c: Context, next: Next) {
  // A verified bearer session is explicit. Browser cookies are ambient.
  if (/^Bearer\s+\S+$/i.test(c.req.header("authorization") ?? "")) {
    return next();
  }

  const origin = c.req.header("origin");
  const context = await auth.$context;
  if (
    !origin ||
    !context.isTrustedOrigin(origin, { allowRelativePaths: false })
  ) {
    throw new ApiError(403, {
      code: "FORBIDDEN",
      message: "A trusted request origin is required.",
    });
  }
  return next();
}
