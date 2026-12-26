import type { createNodeWebSocket } from "@hono/node-ws";
import type { OpenAPIHono } from "@hono/zod-openapi";
import { eq } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import type { ApiEnvironment } from "../api-environment";
import db, { schema } from "../database";
import { assertProjectAccess } from "../project-access/assert-project-access";
import { requireWorkspacePermission } from "../utils/require-workspace-permission";
import { validateWorkspaceAccess } from "../utils/validate-workspace-access";
import {
  addConnection,
  addUserConnection,
  removeConnection,
  removeUserConnection,
} from ".";
import { PROJECT_READ_PERMISSIONS } from "./project-read-permissions";
import { assertWebSocketOrigin, handleWebSocketMessage } from "./security";
import { syncWorkspaceAccess } from "./workspace-access";

export function registerWebSocketRoutes(
  api: OpenAPIHono<ApiEnvironment>,
  upgradeWebSocket: ReturnType<typeof createNodeWebSocket>["upgradeWebSocket"],
) {
  // User-scoped WebSocket endpoint; MUST be registered before /ws/:projectId
  // so the literal path "user" isn't consumed by the param route.
  api.get(
    "/ws/user",
    upgradeWebSocket(async (c) => {
      assertWebSocketOrigin(c.req.raw.headers);

      const userId = c.get("userId");
      const sessionId = c.get("session")?.id ?? null;
      const apiKeyId = c.get("apiKey")?.id;
      let conn: ReturnType<typeof addUserConnection> | null = null;

      return {
        onOpen(_evt, ws) {
          if (userId) {
            conn = addUserConnection(userId, ws, sessionId, apiKeyId);
            void syncWorkspaceAccess(userId, ws);
          }
        },
        onMessage: handleWebSocketMessage,
        onClose() {
          if (conn && userId) {
            removeUserConnection(userId, conn);
          }
        },
      };
    }),
  );

  api.get(
    "/ws/:projectId",
    upgradeWebSocket(async (c) => {
      assertWebSocketOrigin(c.req.raw.headers);
      const projectId = c.req.param("projectId");

      const userId = c.get("userId");

      let workspaceId: string | undefined;
      if (projectId) {
        const [project] = await db
          .select({ workspaceId: schema.projectTable.workspaceId })
          .from(schema.projectTable)
          .where(eq(schema.projectTable.id, projectId))
          .limit(1);

        if (!project) {
          throw new HTTPException(404, { message: "Project not found" });
        }

        await validateWorkspaceAccess(userId, project.workspaceId, undefined, {
          notFoundMessage: "Project not found",
        });
        await assertProjectAccess(userId, projectId);
        workspaceId = project.workspaceId;
        c.set("workspaceId", workspaceId);
        await requireWorkspacePermission(PROJECT_READ_PERMISSIONS)(
          c,
          async () => {},
        );
      }

      const windowId = c.req.query("windowId");
      const initiatorId = windowId ? `${userId}:${windowId}` : userId;
      const sessionId = c.get("session")?.id ?? null;
      let conn: ReturnType<typeof addConnection> | null = null;

      return {
        onOpen(_evt, ws) {
          if (projectId && workspaceId) {
            conn = addConnection(
              projectId,
              ws,
              userId,
              initiatorId,
              workspaceId,
              c.get("apiKey")?.id,
              sessionId,
            );
          }
        },
        onMessage: handleWebSocketMessage,
        onClose() {
          if (conn && projectId) {
            removeConnection(projectId, conn);
          }
        },
      };
    }),
  );
}
