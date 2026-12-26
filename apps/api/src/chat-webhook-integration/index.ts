import { deletedSchema, projectIdParam } from "../integrations/schema";
import {
  apiRouter,
  type BaseVariables,
  createRoute,
  errorResponse,
  jsonResponse,
} from "../openapi";
import { discordPlugin } from "../plugins/discord";
import { mattermostPlugin } from "../plugins/mattermost";
import { slackPlugin } from "../plugins/slack";
import type { IntegrationPlugin } from "../plugins/types";
import { requireWorkspacePermission } from "../utils/require-workspace-permission";
import { workspaceAccess } from "../utils/workspace-access-middleware";
import { chatWebhookController } from "./controller";
import {
  chatWebhookResponse,
  createChatWebhookBody,
  updateChatWebhookBody,
} from "./schema";

function chatWebhookIntegration(plugin: IntegrationPlugin) {
  const { name, type } = plugin;
  const controller = chatWebhookController(plugin);
  const response = chatWebhookResponse(name);
  const manageAccess = [
    workspaceAccess.fromProject("projectId"),
    requireWorkspacePermission({ workspace: ["manage_settings"] }),
  ];

  const getIntegrationRoute = createRoute({
    method: "get",
    operationId: `get${name}Integration`,
    path: "/project/{projectId}",
    tags: [name],
    summary: `Get ${name} integration`,
    description: `Get the ${name} integration for a project, or null when none is configured.`,
    middleware: [
      workspaceAccess.fromProject("projectId"),
      requireWorkspacePermission({ project: ["read"] }),
    ] as const,
    request: { params: projectIdParam },
    responses: {
      200: jsonResponse(
        `${name} integration details, or null`,
        response.nullable(),
      ),
      403: errorResponse(
        "No access to the project, or missing project:read permission",
      ),
      404: errorResponse("Project not found"),
    },
  });

  const createIntegrationRoute = createRoute({
    method: "post",
    operationId: `create${name}Integration`,
    path: "/project/{projectId}",
    tags: [name],
    summary: `Create ${name} integration`,
    description:
      type === "mattermost"
        ? `Create or replace the ${name} integration for a project. The webhook URL must use HTTPS and pass destination validation; delivery failures surface later.`
        : `Create or replace the ${name} integration for a project. The webhook URL is checked for shape only; delivery failures surface later.`,
    middleware: manageAccess,
    request: {
      params: projectIdParam,
      body: {
        required: true,
        content: { "application/json": { schema: createChatWebhookBody } },
      },
    },
    responses: {
      200: jsonResponse("The stored integration", response.nullable()),
      400: errorResponse("The webhook URL failed validation"),
      403: errorResponse(
        "No access to the project, or missing workspace:manage_settings",
      ),
      404: errorResponse("Project not found"),
    },
  });

  const updateIntegrationRoute = createRoute({
    method: "patch",
    operationId: `update${name}Integration`,
    path: "/project/{projectId}",
    tags: [name],
    summary: `Update ${name} integration`,
    description: `Update the ${name} integration. Omitted fields keep their current value, and event toggles are merged into the existing set.`,
    middleware: manageAccess,
    request: {
      params: projectIdParam,
      body: {
        required: true,
        content: { "application/json": { schema: updateChatWebhookBody } },
      },
    },
    responses: {
      200: jsonResponse("The updated integration", response.nullable()),
      400: errorResponse("The resulting config failed validation"),
      403: errorResponse(
        "No access to the project, or missing workspace:manage_settings",
      ),
      404: errorResponse(`Project or ${name} integration not found`),
      409: errorResponse("Integration settings changed during validation"),
    },
  });

  const deleteIntegrationRoute = createRoute({
    method: "delete",
    operationId: `delete${name}Integration`,
    path: "/project/{projectId}",
    tags: [name],
    summary: `Delete ${name} integration`,
    description: `Remove the ${name} integration from a project.`,
    middleware: manageAccess,
    request: { params: projectIdParam },
    responses: {
      200: jsonResponse("The integration was removed", deletedSchema),
      403: errorResponse(
        "No access to the project, or missing workspace:manage_settings",
      ),
      404: errorResponse(`Project or ${name} integration not found`),
    },
  });

  return apiRouter<BaseVariables & { workspaceId: string }>()
    .openapi(getIntegrationRoute, async (c) => {
      const { projectId } = c.req.valid("param");
      return c.json(await controller.get(projectId), 200);
    })
    .openapi(createIntegrationRoute, async (c) => {
      const { projectId } = c.req.valid("param");
      return c.json(
        await controller.create(projectId, c.req.valid("json")),
        200,
      );
    })
    .openapi(updateIntegrationRoute, async (c) => {
      const { projectId } = c.req.valid("param");
      return c.json(
        await controller.update(projectId, c.req.valid("json")),
        200,
      );
    })
    .openapi(deleteIntegrationRoute, async (c) => {
      const { projectId } = c.req.valid("param");
      await controller.remove(projectId);
      return c.json({ success: true }, 200);
    });
}

export const discordIntegration = chatWebhookIntegration(discordPlugin);
export const mattermostIntegration = chatWebhookIntegration(mattermostPlugin);
export const slackIntegration = chatWebhookIntegration(slackPlugin);
