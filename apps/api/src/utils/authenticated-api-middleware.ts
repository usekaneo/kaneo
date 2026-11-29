import * as Sentry from "@sentry/node";
import { createMiddleware } from "hono/factory";
import { HTTPException } from "hono/http-exception";
import type { ApiEnvironment } from "../api-environment";
import { eventContext } from "../events";
import { authenticateApiRequest } from "./authenticate-api-request";

export const authenticatedApiMiddleware = createMiddleware<ApiEnvironment>(
  async (c, next) => {
    const path = c.req.path;
    if (
      path.startsWith("/api/mcp") ||
      path.startsWith("/api/.well-known/") ||
      path === "/api/billing/webhook"
    ) {
      return next();
    }
    return Sentry.withIsolationScope(async () => {
      Sentry.setUser(null);
      try {
        await authenticateApiRequest(c);
        const windowId = c.req.header("X-Kaneo-Window-Id");
        const userId = c.get("userId");
        const initiatorId = windowId ? `${userId}:${windowId}` : userId;
        return await eventContext.run({ initiatorId }, next);
      } catch (error) {
        if (!(error instanceof HTTPException)) {
          console.error("API authentication failed:", error);
          throw new HTTPException(500, { message: "Internal Server Error" });
        }
        throw error;
      } finally {
        Sentry.setUser(null);
      }
    });
  },
);
