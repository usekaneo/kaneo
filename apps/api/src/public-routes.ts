import type { OpenAPIHono } from "@hono/zod-openapi";
import type { ApiEnvironment } from "./api-environment";
import {
  handleBackchannelLogoutRoute,
  MAX_LOGOUT_REQUEST_BYTES,
  noStore,
} from "./backchannel-logout";
import { publicCalendarFeed } from "./calendar-feed";
import { validationHookWithMessage } from "./errors/validation-error";
import { handleGiteaWebhookRoute } from "./gitea-integration";
import { handleGithubWebhookRoute } from "./github-integration";
import { handleGitlabWebhookRoute } from "./gitlab-integration";
import { tangledWebhook } from "./tangled-integration/webhook";
import getInstanceStatus from "./instance/controllers/get-instance-status";
import { createRoute, errorResponse, jsonResponse, z } from "./openapi";
import { dispatchPluginWebhook, servePluginAsset } from "./plugin-host";
import { getPublicProject } from "./project/controllers/get-public-project";
import {
  getDescriptionPage,
  getPublicProjectDescriptionPage,
} from "./task/description-pages";
import { boardSchema, descriptionPageSchema } from "./task/response";
import { descriptionPageQuery, publicBoardQuery } from "./task/schema";
import { boundedRequestBody } from "./utils/bounded-request-body";
import { getInvitationDetails } from "./utils/check-registration-allowed";

export function registerPublicRoutes(api: OpenAPIHono<ApiEnvironment>) {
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
          query: publicBoardQuery,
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

  return { publicProjectApi, invitationPublicApi, tangledWebhookApi };
}
