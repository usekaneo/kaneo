import { startWebhookWorker } from "./admin/webhooks/start-webhook-worker";
import integrationSync from "./integration-sync";
import { syncWorkspaceAccess } from "./ws/workspace-access";
import { drainPasswordResetDeliveries } from "./utils/password-reset-delivery";
import "./instrument";

import { dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { serve } from "@hono/node-server";
import { createNodeWebSocket } from "@hono/node-ws";
import { OpenAPIHono } from "@hono/zod-openapi";
import * as Sentry from "@sentry/node";
import type { Session, User } from "better-auth/types";
import { eq, sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Hono } from "hono";
import { compress } from "hono/compress";
import { cors } from "hono/cors";
import { HTTPException } from "hono/http-exception";
import activity from "./activity";
import admin from "./admin";
import { auth } from "./auth";
import { forwardAuthRequest } from "./utils/forward-auth-request";
import { organizationRoutes } from "./auth-openapi";
import {
  handleBackchannelLogoutRoute,
  MAX_LOGOUT_REQUEST_BYTES,
  noStore,
} from "./backchannel-logout";
import billing from "./billing";
import calendarFeed, { publicCalendarFeed } from "./calendar-feed";
import column from "./column";
import comment from "./comment";
import config from "./config";
import customField from "./custom-field";
import db, { getDatabase, schema } from "./database";
import { apiErrorSchema } from "./errors/api-error-schema";
import { httpExceptionResponse } from "./errors/http-exception-response";
import { notFoundResponse } from "./errors/not-found-response";
import { withJsonRateLimit } from "./errors/rate-limit-response";
import {
  validationHook,
  validationHookWithMessage,
} from "./errors/validation-error";
import { prepareDatabaseStartup } from "./database/prepare-database-startup";
import { waitForDatabase } from "./database/wait-for-database";
import discordIntegration from "./discord-integration";
import { eventContext } from "./events";
import externalLink from "./external-link";
import genericWebhookIntegration from "./generic-webhook-integration";
import giteaIntegration, { handleGiteaWebhookRoute } from "./gitea-integration";
import tangledIntegration from "./tangled-integration";
import { tangledWebhook } from "./tangled-integration/webhook";
import githubIntegration, {
  handleGithubWebhookRoute,
} from "./github-integration";
import gitlabIntegration, {
  handleGitlabWebhookRoute,
} from "./gitlab-integration";
import importRoutes from "./import";
import { stopActiveImports } from "./import/runs/stop-active-imports";
import { stopActiveRequestLeases } from "./database/with-request-lease";
import getInstanceStatus from "./instance/controllers/get-instance-status";
import invitation from "./invitation";
import label from "./label";
import { isPendingLabelDeletionError } from "./label/is-pending-label-deletion-error";
import mattermostIntegration from "./mattermost-integration";
import mcpRoutes, { mcpWellKnownRoutes } from "./mcp";
import { migrateColumns } from "./migrations/column-migration";
import notification from "./notification";
import notificationPreferences from "./notification-preferences";
import oauth from "./oauth";
import { createRoute, errorResponse, jsonResponse, z } from "./openapi";
import {
  dispatchPluginRoute,
  dispatchPluginWebhook,
  loadConfiguredPlugins,
  PluginLoadError,
  pluginRoutes,
  servePluginAsset,
  startPluginEventBridge,
  stopPluginJobs,
} from "./plugin-host";
import { initializePlugins, integrationPlugins } from "./plugins";
import { migrateGitHubIntegration } from "./plugins/github/migration";
import project from "./project";
import { assertProjectAccess } from "./project-access/assert-project-access";
import { getPublicProject } from "./project/controllers/get-public-project";
import { initializeScheduler, shutdownScheduler } from "./scheduler";
import search from "./search";
import slackIntegration from "./slack-integration";
import { getPrivateObject } from "./storage/s3";
import task from "./task";
import {
  getDescriptionPage,
  getPublicProjectDescriptionPage,
} from "./task/description-pages";
import { boardSchema, descriptionPageSchema } from "./task/response";
import { descriptionPageQuery, listTasksQuery } from "./task/schema";
import taskRelation from "./task-relation";
import telegramIntegration from "./telegram-integration";
import timeEntry from "./time-entry";
import user from "./user";
import getAvatar from "./user/controllers/get-avatar";
import { apiKeyRejection } from "./utils/api-key-rejection";
import { applyApiKeyHeaders } from "./utils/apply-api-key-headers";
import { authenticateApiRequest } from "./utils/authenticate-api-request";
import { requireIntegrationProviderEnabled } from "./instance-settings/require-integration-provider-enabled";
import {
  authorizeAssetAccess,
  isPublicAsset,
} from "./utils/authorize-asset-access";
import { boundedRequestBody } from "./utils/bounded-request-body";
import { getInvitationDetails } from "./utils/check-registration-allowed";
import { clientIpMiddleware } from "./utils/client-ip";
import { runCustomOAuthCallback } from "./utils/custom-oauth-sign-in";
import { migrateApiKeyReferenceId } from "./utils/migrate-apikey-reference-id";
import { migrateNotificationPreferencesSchema } from "./utils/migrate-notification-preferences-schema";
import { migrateSessionColumn } from "./utils/migrate-session-column";
import { migrateWorkspaceUserEmail } from "./utils/migrate-workspace-user-email";
import { normalizeApiServerUrl } from "./utils/openapi-spec";
import { seedDefaultWorkspaceRoles } from "./utils/seed-default-workspace-roles";
import { drainSignInEmails } from "./utils/sign-in-email-tasks";
import { validateWorkspaceAccess } from "./utils/validate-workspace-access";
import { requireWorkspacePermission } from "./utils/require-workspace-permission";
import { PROJECT_READ_PERMISSIONS } from "./ws/project-read-permissions";
import { apiKeyResponseHeaders } from "./utils/rate-limit-headers";
import { readApiKeyCheck, verifyApiKey } from "./utils/verify-api-key";
import workflowRule from "./workflow-rule";
import workspace from "./workspace";
import {
  addConnection,
  addUserConnection,
  initializeWebSocketAdapter,
  removeConnection,
  removeUserConnection,
  shutdownWebSocketAdapter,
} from "./ws";
import {
  assertWebSocketOrigin,
  handleWebSocketMessage,
  MAX_WEBSOCKET_MESSAGE_BYTES,
} from "./ws/security";

type ApiKey = {
  id: string;
  userId: string;
  enabled: boolean;
  permissions: Record<string, string[]> | null;
};

type AppVariables = {
  Variables: {
    user: User | null;
    session: Session | null;
    userId: string;
    apiKey?: ApiKey;
  };
};

type ApiVariables = {
  Variables: {
    user: User | null;
    session: Session | null;
    userId: string;
    userEmail: string;
    apiKey?: ApiKey;
    apiKeyHeaders?: Record<string, string>;
    workspaceId?: string;
  };
};

const SAFE_INLINE_ASSET_TYPES = new Set([
  "image/apng",
  "image/avif",
  "image/gif",
  "image/heic",
  "image/heif",
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
]);

function buildContentDisposition(filename: string, inline: boolean) {
  const normalized = filename
    .normalize("NFC")
    .replace(/[\r\n"]/g, "")
    .trim();
  const safeFilename = normalized || "file";
  const asciiFallback =
    safeFilename
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[\\/]/g, "-")
      .replace(/[^\x20-\x7E]+/g, "_")
      .replace(/\s+/g, " ")
      .trim() || "file";
  const encodedFilename = encodeURIComponent(safeFilename).replace(
    /['()*]/g,
    (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`,
  );

  const disposition = inline ? "inline" : "attachment";
  return `${disposition}; filename="${asciiFallback}"; filename*=UTF-8''${encodedFilename}`;
}

export function createApp() {
  const app = new Hono<AppVariables>();
  app.use("*", clientIpMiddleware());

  app.onError((err) => {
    if (isPendingLabelDeletionError(err)) {
      return httpExceptionResponse(
        new HTTPException(409, {
          message:
            "This label is being deleted; finish its deletion before assigning it again",
        }),
      );
    }
    if (err instanceof HTTPException) {
      // expected errors (401/404/...) are not reported; real failures are
      if (err.status >= 500) {
        Sentry.captureException(err);
      }
      return httpExceptionResponse(err);
    }

    Sentry.captureException(err);
    return httpExceptionResponse(
      new HTTPException(500, { message: "Internal Server Error" }),
    );
  });

  app.notFound((c) => {
    const path = c.req.path;
    if (path === "/api" || path.startsWith("/api/")) {
      return notFoundResponse();
    }
    return c.text("404 Not Found", 404);
  });

  const nodeWs = createNodeWebSocket({ app });
  // node-ws exposes its ws server, but does not accept constructor options.
  // Set the receiver limit before any connection can upgrade, including
  // fragmented messages, before node-ws converts text buffers to strings.
  nodeWs.wss.options.maxPayload = MAX_WEBSOCKET_MESSAGE_BYTES;
  nodeWs.wss.options.perMessageDeflate = false;
  const { upgradeWebSocket, injectWebSocket } = nodeWs;
  const corsOriginSource = [
    process.env.CORS_ORIGINS,
    process.env.KANEO_CLIENT_URL,
  ].find((value) => value?.trim());
  const corsOrigins = corsOriginSource
    ?.split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);

  const reflectUnconfiguredOrigins = process.env.NODE_ENV !== "production";

  if (!corsOrigins && !reflectUnconfiguredOrigins) {
    console.warn(
      "[cors] Neither CORS_ORIGINS nor KANEO_CLIENT_URL is set, so cross-origin requests are refused. Same-origin deployments (the bundled image) are unaffected; set KANEO_CLIENT_URL if the web app is served from another origin.",
    );
  }

  app.use(
    "*",
    cors({
      credentials: true,
      exposeHeaders: [
        "Retry-After",
        "X-RateLimit-Limit",
        "X-RateLimit-Remaining",
        "X-RateLimit-Reset",
      ],
      origin: (origin) => {
        // Reflecting an arbitrary origin alongside credentials lets any site
        // read authenticated responses, so it stays a development convenience.
        if (!corsOrigins) {
          return reflectUnconfiguredOrigins ? origin || "*" : null;
        }

        if (!origin) {
          return null;
        }

        return corsOrigins.includes(origin) ? origin : null;
      },
    }),
  );

  // Large boards return multi-MB JSON (board/task list responses embed
  // labels and external links per task); gzip cuts that by 85-95% since
  // JSON with repeated keys compresses extremely well.
  app.use(compress());

  const api = new OpenAPIHono<ApiVariables>({ defaultHook: validationHook });

  api.use("*", applyApiKeyHeaders);

  const apiKeyRateLimited = api.openAPIRegistry.registerComponent(
    "responses",
    "ApiKeyRateLimited",
    {
      description:
        "The API key exceeded its rate limit or usage quota. Wait the number of seconds in Retry-After before retrying. The X-RateLimit headers are sent only when the rate limit was hit.",
      headers: {
        "Retry-After": {
          description:
            "Seconds to wait before retrying. Omitted when an exhausted usage quota never refills.",
          schema: { type: "integer" },
        },
        "X-RateLimit-Limit": {
          description: "Requests the API key may make per window.",
          schema: { type: "integer" },
        },
        "X-RateLimit-Remaining": {
          description: "Requests left in the current window.",
          schema: { type: "integer" },
        },
        "X-RateLimit-Reset": {
          description: "Unix time in seconds when the current window resets.",
          schema: { type: "integer" },
        },
      },
      content: {
        "application/json": {
          schema: { $ref: "#/components/schemas/ApiError" },
        },
      },
    },
  );

  api.get("/health", (c) => {
    return c.json({ status: "ok" });
  });

  api.openapi(
    createRoute({
      method: "get",
      operationId: "getInstanceStatus",
      path: "/instance/status",
      tags: ["Instance"],
      summary: "Get instance status",
      description:
        "Public instance setup status. When hasUsers is false the next signup becomes the instance admin.",
      security: [],
      responses: {
        200: jsonResponse(
          "Instance status",
          z
            .object({ hasUsers: z.boolean(), hasAdmin: z.boolean() })
            .openapi("InstanceStatus"),
        ),
      },
    }),
    async (c) => c.json(await getInstanceStatus(), 200),
  );

  const publicProjectApi = api
    .openapi(
      createRoute({
        method: "get",
        operationId: "getPublicProject",
        path: "/public-project/{id}",
        tags: ["Projects"],
        summary: "Get a public project board",
        description:
          "Read a public board in bounded task pages. Visibility is checked before loading tasks. Continue through pagination.totalPages for all tasks and through relatedPage/pagination.relatedTotalPages for their complete related records.",
        security: [],
        request: {
          params: z.object({ id: z.string() }),
          query: listTasksQuery,
        },
        responses: {
          200: jsonResponse(
            "A public board page",
            boardSchema.shape.data
              .extend({ pagination: boardSchema.shape.pagination })
              .openapi("PublicBoardPage"),
          ),
          403: errorResponse("Project is not public"),
          404: errorResponse("Project not found"),
          400: errorResponse("Invalid pagination or filters"),
          503: errorResponse("Task list request timed out"),
        },
      }),
      async (c) => {
        const { id } = c.req.valid("param");
        const project = await getPublicProject(id, c.req.valid("query"));
        return c.json(project, 200);
      },
      validationHookWithMessage("Invalid task pagination or filters"),
    )
    .openapi(
      createRoute({
        method: "get",
        operationId: "getPublicProjectDescriptionPage",
        path: "/public-project/{id}/description",
        tags: ["Projects"],
        summary: "Read a public project description page",
        security: [],
        request: {
          params: z.object({ id: z.string() }),
          query: descriptionPageQuery,
        },
        responses: {
          200: jsonResponse(
            "Public project description page",
            descriptionPageSchema,
          ),
          400: errorResponse("Invalid description cursor"),
          404: errorResponse("Public project not found"),
          409: errorResponse("Description changed or no longer public"),
          503: errorResponse("Description request timed out"),
        },
      }),
      async (c) =>
        c.json(
          await getPublicProjectDescriptionPage(
            c.req.valid("param").id,
            c.req.valid("query"),
          ),
          200,
        ),
      validationHookWithMessage("Invalid description cursor"),
    )
    .openapi(
      createRoute({
        method: "get",
        operationId: "getPublicTaskDescriptionPage",
        path: "/public-project/{id}/task/{taskId}/description",
        tags: ["Projects"],
        summary: "Read a public task description page",
        security: [],
        request: {
          params: z.object({ id: z.string(), taskId: z.string() }),
          query: descriptionPageQuery,
        },
        responses: {
          200: jsonResponse(
            "Public task description page",
            descriptionPageSchema,
          ),
          400: errorResponse("Invalid description cursor"),
          404: errorResponse("Public task not found"),
          409: errorResponse("Description changed or no longer public"),
          503: errorResponse("Description request timed out"),
        },
      }),
      async (c) => {
        const { id, taskId } = c.req.valid("param");
        return c.json(
          await getDescriptionPage(taskId, {
            ...c.req.valid("query"),
            publicProjectId: id,
          }),
          200,
        );
      },
      validationHookWithMessage("Invalid description cursor"),
    );

  api.route("/calendar-feed", publicCalendarFeed);

  const tangledWebhookApi = api.route("/tangled-integration", tangledWebhook);

  api.post("/github-integration/webhook", handleGithubWebhookRoute);

  api.post(
    "/gitea-integration/webhook/:integrationId",
    handleGiteaWebhookRoute,
  );

  api.post(
    "/gitlab-integration/webhook/:integrationId",
    handleGitlabWebhookRoute,
  );

  api.get("/plugins/:pluginId/assets/*", servePluginAsset);
  api.all("/plugins/:pluginId/webhooks/*", dispatchPluginWebhook);

  api.post(
    "/auth/oauth2/backchannel-logout/custom",
    noStore,
    boundedRequestBody(MAX_LOGOUT_REQUEST_BYTES),
    handleBackchannelLogoutRoute,
  );

  const invitationPublicApi = api.get("/invitation/public/:id", async (c) => {
    const { id } = c.req.param();
    const result = await getInvitationDetails(id);
    return c.json(result);
  });

  api.use("/auth/*", async (c, next) => {
    const apiKeyHeader = c.req.header("x-api-key")?.trim();
    if (!apiKeyHeader) return next();
    const apiKeyResult = await verifyApiKey(apiKeyHeader, { consume: false });
    if (apiKeyResult?.status !== "valid") throw apiKeyRejection(apiKeyResult);
    await next();
    c.set(
      "apiKeyHeaders",
      await apiKeyResponseHeaders(
        await readApiKeyCheck(apiKeyHeader),
        c.res,
        new Date(),
      ),
    );
  });

  // Lets the sign-in refresh in auth.ts read the claims the provider sent.
  api.use("/auth/oauth2/callback/custom", (_c, next) =>
    runCustomOAuthCallback(next),
  );

  api.openapi(
    createRoute({
      method: "get",
      operationId: "getSession",
      path: "/auth/get-session",
      tags: ["Authentication"],
      summary: "Get session",
      description:
        "Get the current authenticated session, or null when the caller is not signed in. Served by Better Auth.",
      security: [],
      responses: {
        200: {
          description: "Current session details, or null when unauthenticated",
        },
        429: apiKeyRateLimited.ref,
      },
    }),
    forwardAuthRequest,
  );

  api.openapi(
    createRoute({
      method: "get",
      operationId: "getAsset",
      path: "/asset/{id}",
      tags: ["Assets"],
      summary: "Download asset",
      description:
        "Download an uploaded asset. Readable without signing in only when it belongs to a public project; image types are served inline, everything else as an attachment.",
      security: [],
      request: { params: z.object({ id: z.string() }) },
      responses: {
        200: {
          description: "The requested asset binary stream",
          content: { "*/*": { schema: { type: "string", format: "binary" } } },
        },
        304: { description: "Not modified" },
        403: errorResponse(
          "Staged upload owned by another user, or no access to the asset's project",
        ),
        404: errorResponse("Asset not found"),
        429: apiKeyRateLimited.ref,
      },
    }),
    async (c) => {
      const { id } = c.req.param();
      const [asset] = await db
        .select({
          id: schema.assetTable.id,
          objectKey: schema.assetTable.objectKey,
          mimeType: schema.assetTable.mimeType,
          filename: schema.assetTable.filename,
          surface: schema.assetTable.surface,
          createdBy: schema.assetTable.createdBy,
          workspaceId: schema.assetTable.workspaceId,
          projectId: schema.assetTable.projectId,
          isPublic: schema.projectTable.isPublic,
          workspaceArchived: sql<boolean>`${schema.workspaceTable.archivedAt} is not null`,
        })
        .from(schema.assetTable)
        .innerJoin(
          schema.projectTable,
          eq(schema.assetTable.projectId, schema.projectTable.id),
        )
        .innerJoin(
          schema.workspaceTable,
          eq(schema.projectTable.workspaceId, schema.workspaceTable.id),
        )
        .where(eq(schema.assetTable.id, id))
        .limit(1);

      if (!asset) {
        throw new HTTPException(404, { message: "Asset not found" });
      }

      await authorizeAssetAccess(c, asset);

      try {
        const object = await getPrivateObject(asset.objectKey);
        const storedContentType =
          (object.contentType || asset.mimeType)
            .toLowerCase()
            .split(";")[0]
            ?.trim() ?? "";
        const inline = SAFE_INLINE_ASSET_TYPES.has(storedContentType);

        return new Response(object.body as BodyInit, {
          headers: {
            "Cache-Control": isPublicAsset(asset)
              ? "public, max-age=300"
              : "private, max-age=120",
            "Content-Disposition": buildContentDisposition(
              asset.filename,
              inline,
            ),
            "Content-Length": object.contentLength?.toString() || "",
            "Content-Type": inline
              ? storedContentType
              : "application/octet-stream",
            "X-Content-Type-Options": "nosniff",
            ETag: object.etag || "",
            "Last-Modified": object.lastModified?.toUTCString() || "",
          },
        });
      } catch (error) {
        console.error("Failed to stream asset:", error);
        throw new HTTPException(404, { message: "Asset object not found" });
      }
    },
  );

  api.openapi(
    createRoute({
      method: "get",
      operationId: "getUserAvatar",
      path: "/user/avatar/{id}",
      tags: ["User"],
      summary: "Download avatar",
      description:
        "Download a user avatar by its avatar ID. Public, immutable, and cache-friendly: the id changes whenever the avatar is replaced.",
      security: [],
      request: { params: z.object({ id: z.string() }) },
      responses: {
        200: {
          description: "The avatar image",
          content: {
            "image/*": { schema: { type: "string", format: "binary" } },
          },
        },
        304: { description: "Not modified" },
        404: errorResponse("Avatar not found"),
      },
    }),
    async (c) => {
      const { id } = c.req.valid("param");
      const avatar = await getAvatar(id);

      if (!avatar) {
        throw new HTTPException(404, { message: "Avatar not found" });
      }

      const etag = `"${avatar.id}"`;
      if (c.req.header("If-None-Match") === etag) {
        return new Response(null, { status: 304, headers: { ETag: etag } });
      }

      return new Response(new Uint8Array(avatar.data) as BodyInit, {
        headers: {
          "Cache-Control": "public, max-age=31536000, immutable",
          "Content-Length": avatar.size.toString(),
          "Content-Type": avatar.mimeType,
          "X-Content-Type-Options": "nosniff",
          ETag: etag,
          "Last-Modified": avatar.updatedAt.toUTCString(),
        },
      });
    },
  );

  const configApi = api.route("/config", config);

  api.openAPIRegistry.registerComponent("securitySchemes", "bearerAuth", {
    type: "http",
    scheme: "bearer",
    description: "API key or session token (Bearer)",
  });
  api.openAPIRegistry.register("ApiError", apiErrorSchema);
  organizationRoutes(api.openAPIRegistry);

  api.get("/openapi", (c) => {
    const document = api.getOpenAPI31Document({
      openapi: "3.1.0",
      info: {
        title: "Kaneo API",
        version: "1.0.0",
        description:
          "Kaneo Project Management API - Manage projects, tasks, labels, and more",
      },
      servers: [
        {
          url: normalizeApiServerUrl(
            process.env.KANEO_API_URL || "https://cloud.kaneo.app",
          ),
          description: "Kaneo API Server",
        },
      ],
      security: [{ bearerAuth: [] }],
    });

    // Every authenticated route sits behind the same app-wide
    // authenticateApiRequest middleware, so the shared 401 and 429 are injected
    // here rather than repeated on all ~120 route definitions. Routes that opt
    // out of auth declare `security: []` and are skipped.
    const httpMethods = [
      "get",
      "post",
      "put",
      "delete",
      "patch",
      "options",
      "head",
      "trace",
    ];
    const paths = (document.paths ?? {}) as Record<
      string,
      Record<
        string,
        { responses?: Record<string, unknown>; security?: unknown[] }
      >
    >;
    for (const operations of Object.values(paths)) {
      for (const [method, operation] of Object.entries(operations)) {
        if (!httpMethods.includes(method) || !operation.responses) continue;
        if (
          Array.isArray(operation.security) &&
          operation.security.length === 0
        ) {
          continue;
        }
        operation.responses["401"] ??= {
          description: "Missing or invalid credentials",
          content: {
            "application/json": {
              schema: { $ref: "#/components/schemas/ApiError" },
            },
          },
        };
        operation.responses["429"] ??= apiKeyRateLimited.ref;
      }
    }

    return c.json(document);
  });

  // Better Auth serves GET /auth/device as JSON. Browsers that open the API URL
  // directly expect a page, so redirect full document navigations to the web app.
  const authDeviceQuerySchema = z.object({
    user_code: z.string().optional().openapi({
      description: "The device authorization user code.",
    }),
    ui: z.enum(["1"]).optional().openapi({
      description:
        "Force a redirect to the web UI, for clients that do not send Sec-Fetch-* headers.",
    }),
  });

  api.openapi(
    createRoute({
      method: "get",
      operationId: "getDeviceAuthorizationPage",
      path: "/auth/device",
      tags: ["Authentication"],
      summary: "Device authorization page",
      description:
        "Better Auth serves this as JSON. A top-level browser navigation is redirected to the web app's device screen instead, so opening the URL by hand shows a page rather than a JSON blob.",
      security: [],
      request: { query: authDeviceQuerySchema },
      responses: {
        302: {
          description: "Redirects the browser to the web app device screen",
        },
        200: { description: "Device authorization payload from Better Auth" },
        429: apiKeyRateLimited.ref,
      },
    }),
    async (c) => {
      const { user_code: userCode, ui } = c.req.valid("query");
      const secFetchDest = c.req.header("Sec-Fetch-Dest");
      const forceUiRedirect = ui === "1";
      // Top-level browser tab / address bar (not `fetch()` / XHR from the SPA).
      // Optional `ui=1` forces redirect when Sec-Fetch-* headers are missing (e.g. some clients).
      if (forceUiRedirect || secFetchDest === "document") {
        const clientUrl = (
          process.env.KANEO_CLIENT_URL || "http://localhost:5173"
        ).replace(/\/$/, "");
        const deviceUrl = new URL(`${clientUrl}/device`);
        if (userCode) {
          deviceUrl.searchParams.set("user_code", userCode);
        }
        return c.redirect(deviceUrl.toString(), 302);
      }
      return withJsonRateLimit(await auth.handler(c.req.raw));
    },
  );

  api.on(
    ["POST", "GET", "PUT", "PATCH", "DELETE"],
    "/auth/*",
    forwardAuthRequest,
  );

  api.route("/", mcpRoutes);

  api.use("*", async (c, next) => {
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
  });

  const oauthApi = api.route("/oauth", oauth);

  const billingApi = api.route("/billing", billing);
  const projectApi = api.route("/project", project);
  const calendarFeedApi = api.route("/calendar-feed", calendarFeed);
  const taskApi = api.route("/task", task);
  const columnApi = api.route("/column", column);
  const activityApi = api.route("/activity", activity);
  const commentApi = api.route("/comment", comment);
  const timeEntryApi = api.route("/time-entry", timeEntry);
  const labelApi = api.route("/label", label);
  const notificationApi = api.route("/notification", notification);
  const notificationPreferencesApi = api.route(
    "/notification-preferences",
    notificationPreferences,
  );
  const searchApi = api.route("/search", search);
  // Turned-off providers: registered before their routes so they run first.
  // Inbound provider webhooks are mounted earlier and answer on their own;
  // their work is skipped through `activeIntegrationCondition`.
  for (const { type } of integrationPlugins) {
    api.use(`/${type}-integration/*`, requireIntegrationProviderEnabled(type));
  }
  // Saving sync rules and resuming paused links write through the provider.
  const syncProvider = requireIntegrationProviderEnabled((c) =>
    c.req.param("provider"),
  );
  api.use("/integration-sync/project/:projectId/:provider", syncProvider);
  api.use("/integration-sync/project/:projectId/:provider/*", syncProvider);
  const integrationSyncApi = api.route("/integration-sync", integrationSync);
  const githubIntegrationApi = api.route(
    "/github-integration",
    githubIntegration,
  );
  const giteaIntegrationApi = api.route("/gitea-integration", giteaIntegration);
  const tangledIntegrationApi = api.route(
    "/tangled-integration",
    tangledIntegration,
  );
  const gitlabIntegrationApi = api.route(
    "/gitlab-integration",
    gitlabIntegration,
  );
  const genericWebhookIntegrationApi = api.route(
    "/generic-webhook-integration",
    genericWebhookIntegration,
  );
  const discordIntegrationApi = api.route(
    "/discord-integration",
    discordIntegration,
  );
  const mattermostIntegrationApi = api.route(
    "/mattermost-integration",
    mattermostIntegration,
  );
  const slackIntegrationApi = api.route("/slack-integration", slackIntegration);
  const telegramIntegrationApi = api.route(
    "/telegram-integration",
    telegramIntegration,
  );
  const taskRelationApi = api.route("/task-relation", taskRelation);
  const externalLinkApi = api.route("/external-link", externalLink);
  const workflowRuleApi = api.route("/workflow-rule", workflowRule);
  const invitationApi = api.route("/invitation", invitation);
  const workspaceApi = api.route("/workspace", workspace);
  const customFieldApi = api.route("/custom-field", customField);
  const importApi = api.route("/import", importRoutes);
  const userApi = api.route("/user", user);
  const adminApi = api.route("/admin", admin);
  const pluginApi = api.route("/plugins", pluginRoutes);
  api.all("/plugins/:pluginId/*", dispatchPluginRoute);

  app.route(
    "/",
    mcpWellKnownRoutes(
      (process.env.KANEO_API_URL || "http://localhost:1337").replace(
        /\/api\/?$/,
        "",
      ),
    ),
  );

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

  app.route("/api", api);

  return {
    app,
    api,
    injectWebSocket,
    activityApi,
    billingApi,
    columnApi,
    commentApi,
    configApi,
    discordIntegrationApi,
    externalLinkApi,
    genericWebhookIntegrationApi,
    integrationSyncApi,
    tangledWebhookApi,
    githubIntegrationApi,
    giteaIntegrationApi,
    tangledIntegrationApi,
    gitlabIntegrationApi,
    invitationApi,
    invitationPublicApi,
    labelApi,
    notificationApi,
    notificationPreferencesApi,
    projectApi,
    calendarFeedApi,
    publicProjectApi,
    searchApi,
    mattermostIntegrationApi,
    slackIntegrationApi,
    taskApi,
    taskRelationApi,
    telegramIntegrationApi,
    timeEntryApi,
    userApi,
    adminApi,
    workflowRuleApi,
    workspaceApi,
    customFieldApi,
    importApi,
    oauthApi,
    pluginApi,
  };
}

export async function runStartupTasks() {
  const currentDir = dirname(fileURLToPath(import.meta.url));

  await prepareDatabaseStartup({
    waitForDatabase: async () => {
      await waitForDatabase({
        query: async () => {
          await getDatabase().execute(sql`SELECT 1`);
        },
      });
    },
    runStartupMigrations: async () => {
      await migrateWorkspaceUserEmail();
      await migrateSessionColumn();

      console.log("🔄 Migrating database...");
      await migrate(getDatabase(), {
        migrationsFolder: `${currentDir}/../drizzle`,
      });
      console.log("✅ Database migrated successfully!");
    },
  });

  // After Drizzle migrations: apikey table must exist so we can align columns
  // with Better Auth (reference_id + nullable user_id).
  await migrateApiKeyReferenceId();

  await migrateNotificationPreferencesSchema();
  await migrateGitHubIntegration();
  await migrateColumns();
  await seedDefaultWorkspaceRoles();

  initializePlugins();
  await loadConfiguredPlugins();
  startPluginEventBridge();
  initializeScheduler();
  await initializeWebSocketAdapter();
}

export async function startServer(
  injectWebSocket: ReturnType<typeof createNodeWebSocket>["injectWebSocket"],
  port = 1337,
) {
  try {
    await runStartupTasks();
  } catch (error) {
    if (error instanceof PluginLoadError) {
      console.error(error.format());
    } else {
      console.error("❌ Database migration failed!", error);
    }
    process.exit(1);
  }

  let shuttingDown = false;

  const server = serve(
    {
      fetch: app.fetch,
      port,
    },
    () => {
      console.log(
        `⚡ API is running at ${process.env.KANEO_API_URL || "http://localhost:1337"}`,
      );
    },
  );

  injectWebSocket(server);
  const stopWebhookWorker = startWebhookWorker();

  const gracefulShutdown = async () => {
    if (shuttingDown) return;
    shuttingDown = true;

    console.log("🛑 Shutting down gracefully...");
    server.close();
    const requestLeasesStopped = stopActiveRequestLeases();
    shutdownScheduler();
    stopPluginJobs();
    await stopWebhookWorker();
    await shutdownWebSocketAdapter();
    const [, signInEmailsDrained, , requestLeasesReleased] = await Promise.all([
      drainPasswordResetDeliveries(),
      drainSignInEmails(),
      stopActiveImports(),
      requestLeasesStopped,
    ]);
    if (!signInEmailsDrained) {
      console.warn("Timed out waiting for pending sign-in emails");
    }
    if (!requestLeasesReleased) {
      console.warn(
        "Request leases could not be released before shutdown; expiry will recover them",
      );
    }
    process.exit(0);
  };

  process.on("SIGTERM", () => {
    void gracefulShutdown();
  });

  process.on("SIGINT", () => {
    void gracefulShutdown();
  });
}

const createdApp = createApp();
const {
  app,
  injectWebSocket,
  activityApi,
  billingApi,
  columnApi,
  commentApi,
  configApi,
  discordIntegrationApi,
  externalLinkApi,
  genericWebhookIntegrationApi,
  integrationSyncApi,
  tangledWebhookApi,
  githubIntegrationApi,
  giteaIntegrationApi,
  tangledIntegrationApi,
  gitlabIntegrationApi,
  invitationApi,
  invitationPublicApi,
  labelApi,
  mattermostIntegrationApi,
  notificationApi,
  notificationPreferencesApi,
  projectApi,
  calendarFeedApi,
  publicProjectApi,
  searchApi,
  slackIntegrationApi,
  taskApi,
  taskRelationApi,
  telegramIntegrationApi,
  timeEntryApi,
  userApi,
  adminApi,
  workflowRuleApi,
  workspaceApi,
  customFieldApi,
  importApi,
  oauthApi,
  pluginApi,
} = createdApp;

const entrypoint = process.argv[1];
const isMainModule =
  entrypoint !== undefined &&
  entrypoint !== "" &&
  import.meta.url === pathToFileURL(entrypoint).href;

if (isMainModule) {
  void startServer(injectWebSocket);
}

export type AppType =
  | typeof billingApi
  | typeof configApi
  | typeof projectApi
  | typeof calendarFeedApi
  | typeof taskApi
  | typeof columnApi
  | typeof activityApi
  | typeof commentApi
  | typeof timeEntryApi
  | typeof labelApi
  | typeof notificationApi
  | typeof notificationPreferencesApi
  | typeof searchApi
  | typeof integrationSyncApi
  | typeof tangledWebhookApi
  | typeof githubIntegrationApi
  | typeof giteaIntegrationApi
  | typeof tangledIntegrationApi
  | typeof gitlabIntegrationApi
  | typeof genericWebhookIntegrationApi
  | typeof discordIntegrationApi
  | typeof mattermostIntegrationApi
  | typeof slackIntegrationApi
  | typeof telegramIntegrationApi
  | typeof taskRelationApi
  | typeof externalLinkApi
  | typeof workflowRuleApi
  | typeof invitationApi
  | typeof workspaceApi
  | typeof customFieldApi
  | typeof importApi
  | typeof userApi
  | typeof adminApi
  | typeof publicProjectApi
  | typeof invitationPublicApi
  | typeof oauthApi
  | typeof pluginApi;

export default app;
