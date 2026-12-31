import { genericWebhookController as controller } from "./controller";
import { deletedSchema, projectIdParam } from "../integrations/schema";
import {
  apiRouter,
  type BaseVariables,
  createRoute,
  errorResponse,
  jsonResponse,
} from "../openapi";
import { requireWorkspacePermission } from "../utils/require-workspace-permission";
import { workspaceAccess } from "../utils/workspace-access-middleware";
import { genericWebhookIntegrationSchema } from "./response";
import { createWebhookBody, updateWebhookBody } from "./schema";

const manageAccess = [
  workspaceAccess.fromProject("projectId"),
  requireWorkspacePermission({ workspace: ["manage_settings"] }),
];

const getGenericWebhookIntegrationRoute = createRoute({
  method: "get",
  operationId: "getGenericWebhookIntegration",
  path: "/project/{projectId}",
  tags: ["Generic Webhook"],
  summary: "Get webhook integration",
  description:
    "Get the outgoing webhook integration for a project, or null when none is configured.",
  middleware: [
    workspaceAccess.fromProject("projectId"),
    requireWorkspacePermission({ project: ["read"] }),
  ] as const,
  request: { params: projectIdParam },
  responses: {
    200: jsonResponse(
      "Webhook integration details, or null",
      genericWebhookIntegrationSchema.nullable(),
    ),
    403: errorResponse(
      "No access to the project, or missing project:read permission",
    ),
    404: errorResponse("Project not found"),
  },
});

const createGenericWebhookIntegrationRoute = createRoute({
  method: "post",
  operationId: "createGenericWebhookIntegration",
  path: "/project/{projectId}",
  tags: ["Generic Webhook"],
  summary: "Create webhook integration",
  description:
    "Create or replace the outgoing webhook for a project. Kaneo POSTs the selected task events to this URL, signed with the secret when one is set.",
  middleware: manageAccess,
  request: {
    params: projectIdParam,
    body: {
      required: true,
      content: { "application/json": { schema: createWebhookBody } },
    },
  },
  responses: {
    200: jsonResponse(
      "The stored integration",
      genericWebhookIntegrationSchema.nullable(),
    ),
    400: errorResponse("The webhook URL failed validation"),
    403: errorResponse(
      "No access to the project, or missing workspace:manage_settings",
    ),
    404: errorResponse("Project not found"),
  },
});

const updateGenericWebhookIntegrationRoute = createRoute({
  method: "patch",
  operationId: "updateGenericWebhookIntegration",
  path: "/project/{projectId}",
  tags: ["Generic Webhook"],
  summary: "Update webhook integration",
  description:
    "Update the outgoing webhook. Omitted fields keep their current value, event toggles merge into the existing set, and a null secret clears it.",
  middleware: manageAccess,
  request: {
    params: projectIdParam,
    body: {
      required: true,
      content: { "application/json": { schema: updateWebhookBody } },
    },
  },
  responses: {
    200: jsonResponse(
      "The updated integration",
      genericWebhookIntegrationSchema.nullable(),
    ),
    400: errorResponse("The resulting config failed validation"),
    403: errorResponse(
      "No access to the project, or missing workspace:manage_settings",
    ),
    404: errorResponse("Project or webhook integration not found"),
    409: errorResponse("Integration settings changed during validation"),
  },
});

const deleteGenericWebhookIntegrationRoute = createRoute({
  method: "delete",
  operationId: "deleteGenericWebhookIntegration",
  path: "/project/{projectId}",
  tags: ["Generic Webhook"],
  summary: "Delete webhook integration",
  description: "Remove the outgoing webhook from a project.",
  middleware: manageAccess,
  request: { params: projectIdParam },
  responses: {
    200: jsonResponse("The integration was removed", deletedSchema),
    403: errorResponse(
      "No access to the project, or missing workspace:manage_settings",
    ),
    404: errorResponse("Project or webhook integration not found"),
  },
});

const genericWebhookIntegration = apiRouter<
  BaseVariables & { workspaceId: string }
>()
  .openapi(getGenericWebhookIntegrationRoute, async (c) => {
    const { projectId } = c.req.valid("param");
    return c.json(await controller.get(projectId), 200);
  })
  .openapi(createGenericWebhookIntegrationRoute, async (c) => {
    const { projectId } = c.req.valid("param");
    return c.json(await controller.create(projectId, c.req.valid("json")), 200);
  })
  .openapi(updateGenericWebhookIntegrationRoute, async (c) => {
    const { projectId } = c.req.valid("param");
    return c.json(await controller.update(projectId, c.req.valid("json")), 200);
  })
  .openapi(deleteGenericWebhookIntegrationRoute, async (c) => {
    const { projectId } = c.req.valid("param");
    await controller.remove(projectId);
    return c.json({ success: true }, 200);
  });

export default genericWebhookIntegration;
