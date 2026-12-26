import {
  apiRouter,
  type BaseVariables,
  createRoute,
  errorResponse,
  jsonResponse,
} from "../openapi";
import { requireWorkspacePermission } from "../utils/require-workspace-permission";
import { workspaceAccess } from "../utils/workspace-access-middleware";
import createCustomField from "./controllers/create-custom-field";
import deleteCustomField from "./controllers/delete-custom-field";
import getCustomFieldFilterValues from "./controllers/get-custom-field-filter-values";
import getCustomFieldValues from "./controllers/get-custom-field-values";
import getCustomFieldsByProject from "./controllers/get-custom-fields-by-project";
import reorderCustomFields from "./controllers/reorder-custom-field";
import setCustomFieldValue from "./controllers/set-custom-field-value";
import updateCustomField from "./controllers/update-custom-field";
import {
  customFieldDefinitionListSchema,
  customFieldDefinitionSchema,
  customFieldFilterValuesListSchema,
  customFieldValueListSchema,
  reorderCustomFieldsResponseSchema,
  setCustomFieldValueResponseSchema,
} from "./response";
import {
  createCustomFieldBody,
  customFieldIdParam,
  projectIdParam,
  reorderCustomFieldsBody,
  setCustomFieldValueBody,
  taskIdParam,
  updateCustomFieldBody,
} from "./schema";

const getCustomFieldsRoute = createRoute({
  method: "get",
  operationId: "getCustomFieldsByProject",
  path: "/project/{projectId}",
  tags: ["Custom Fields"],
  summary: "Get custom fields",
  description: "Get all custom field definitions for a project.",
  middleware: [
    workspaceAccess.fromProject("projectId"),
    requireWorkspacePermission({ project: ["read"] }),
  ] as const,
  request: { params: projectIdParam },
  responses: {
    200: jsonResponse(
      "List of custom field definitions",
      customFieldDefinitionListSchema,
    ),
    403: errorResponse("No access to the project, or missing read permission"),
    404: errorResponse("Project not found"),
  },
});

const getCustomFieldValuesByProjectRoute = createRoute({
  method: "get",
  operationId: "getCustomFieldValuesByProject",
  path: "/project/{projectId}/values",
  tags: ["Custom Fields"],
  summary: "Get project custom field values",
  description: "Get all custom field values for every task in a project.",
  middleware: [
    workspaceAccess.fromProject("projectId"),
    requireWorkspacePermission({ task: ["read"] }),
  ] as const,
  request: { params: projectIdParam },
  responses: {
    200: jsonResponse(
      "List of custom field values for the project",
      customFieldValueListSchema,
    ),
    403: errorResponse("No access to the project, or missing read permission"),
    404: errorResponse("Project not found"),
  },
});

const getCustomFieldValuesByTaskRoute = createRoute({
  method: "get",
  operationId: "getCustomFieldValuesByTask",
  path: "/task/{taskId}",
  tags: ["Custom Fields"],
  summary: "Get task custom field values",
  description: "Get all custom field values for a task with their definitions.",
  middleware: [
    workspaceAccess.fromTaskId("taskId"),
    requireWorkspacePermission({ task: ["read"] }),
  ] as const,
  request: { params: taskIdParam },
  responses: {
    200: jsonResponse(
      "List of custom field values for the task",
      customFieldValueListSchema,
    ),
    403: errorResponse(
      "No access to the project, or missing task:read permission",
    ),
    404: errorResponse("Task not found"),
  },
});

const getCustomFieldFilterValuesRoute = createRoute({
  method: "get",
  operationId: "getCustomFieldFilterValues",
  path: "/project/{projectId}/filter-values",
  tags: ["Custom Fields"],
  summary: "Get custom field filter values",
  description:
    "Get distinct values used by tasks for each custom field of a project.",
  middleware: [
    workspaceAccess.fromProject("projectId"),
    requireWorkspacePermission({ task: ["read"] }),
  ] as const,
  request: { params: projectIdParam },
  responses: {
    200: jsonResponse(
      "Distinct values used for each custom field",
      customFieldFilterValuesListSchema,
    ),
    403: errorResponse("No access to the project, or missing read permission"),
    404: errorResponse("Project not found"),
  },
});

const createCustomFieldRoute = createRoute({
  method: "post",
  operationId: "createCustomField",
  path: "/",
  tags: ["Custom Fields"],
  summary: "Create custom field",
  description: "Create a custom field definition for a project.",
  middleware: [
    workspaceAccess.fromProject("projectId"),
    requireWorkspacePermission({ project: ["update"] }),
  ] as const,
  request: {
    body: {
      required: true,
      content: { "application/json": { schema: createCustomFieldBody } },
    },
  },
  responses: {
    200: jsonResponse("The created custom field", customFieldDefinitionSchema),
    400: errorResponse("Invalid body"),
    403: errorResponse(
      "No access to the project, or missing project:update permission",
    ),
    404: errorResponse("Project not found"),
  },
});

const reorderCustomFieldsRoute = createRoute({
  method: "put",
  operationId: "reorderCustomFields",
  path: "/reorder/{projectId}",
  tags: ["Custom Fields"],
  summary: "Reorder custom fields",
  description: "Set new positions for a project's custom fields.",
  middleware: [
    workspaceAccess.fromProject("projectId"),
    requireWorkspacePermission({ project: ["update"] }),
  ] as const,
  request: {
    params: projectIdParam,
    body: {
      required: true,
      content: { "application/json": { schema: reorderCustomFieldsBody } },
    },
  },
  responses: {
    200: jsonResponse(
      "The reordered custom fields",
      reorderCustomFieldsResponseSchema,
    ),
    400: errorResponse("A custom field does not belong to this project"),
    403: errorResponse(
      "No access to the project, or missing project:update permission",
    ),
    404: errorResponse("Project not found"),
  },
});

const setCustomFieldValueRoute = createRoute({
  method: "put",
  operationId: "setCustomFieldValue",
  path: "/value",
  tags: ["Custom Fields"],
  summary: "Set custom field value",
  description:
    "Set a task's custom field value. Send an empty string to clear an optional field, or an empty JSON array string for a multiselect. Changes are recorded in activity and notify connected project clients. Saving an unchanged value does neither.",
  middleware: [
    workspaceAccess.fromTaskId("taskId"),
    requireWorkspacePermission({ task: ["update"] }),
  ] as const,
  request: {
    body: {
      required: true,
      content: { "application/json": { schema: setCustomFieldValueBody } },
    },
  },
  responses: {
    200: jsonResponse(
      "The saved custom field value",
      setCustomFieldValueResponseSchema,
    ),
    400: errorResponse("Invalid body or custom field value"),
    403: errorResponse(
      "No access to the project, or missing task:update permission",
    ),
    404: errorResponse("Task or custom field not found in the project"),
  },
});

const deleteCustomFieldRoute = createRoute({
  method: "delete",
  operationId: "deleteCustomField",
  path: "/{id}",
  tags: ["Custom Fields"],
  summary: "Delete custom field",
  description: "Delete a custom field definition by ID.",
  middleware: [
    workspaceAccess.fromCustomField("id"),
    requireWorkspacePermission({ project: ["update"] }),
  ] as const,
  request: { params: customFieldIdParam },
  responses: {
    200: jsonResponse("The deleted custom field", customFieldDefinitionSchema),
    403: errorResponse(
      "No access to the project, or missing project:update permission",
    ),
    404: errorResponse("Custom field not found"),
  },
});

const updateCustomFieldRoute = createRoute({
  method: "put",
  operationId: "updateCustomField",
  path: "/{id}",
  tags: ["Custom Fields"],
  summary: "Update custom field",
  description:
    "Update a custom field's name, required flag, default, or options. The type can't change, except between dropdown and multiselect. Options that tasks still use can't be removed or renamed; the request is rejected instead of changing task values.",
  middleware: [
    workspaceAccess.fromCustomField("id"),
    requireWorkspacePermission({ project: ["update"] }),
  ] as const,
  request: {
    params: customFieldIdParam,
    body: {
      required: true,
      content: { "application/json": { schema: updateCustomFieldBody } },
    },
  },
  responses: {
    200: jsonResponse("The updated custom field", customFieldDefinitionSchema),
    400: errorResponse(
      "Invalid body, a type change, or removing an option that tasks still use",
    ),
    403: errorResponse(
      "No access to the project, or missing project:update permission",
    ),
    404: errorResponse("Custom field not found"),
  },
});

const customField = apiRouter<BaseVariables & { workspaceId: string }>()
  .openapi(getCustomFieldsRoute, async (c) =>
    c.json(await getCustomFieldsByProject(c.req.valid("param").projectId), 200),
  )
  .openapi(getCustomFieldValuesByProjectRoute, async (c) =>
    c.json(
      await getCustomFieldValues(
        c.req.valid("param"),
        c.get("workspaceId"),
        c.get("userId"),
      ),
      200,
    ),
  )
  .openapi(getCustomFieldValuesByTaskRoute, async (c) =>
    c.json(
      await getCustomFieldValues(
        c.req.valid("param"),
        c.get("workspaceId"),
        c.get("userId"),
      ),
      200,
    ),
  )
  .openapi(getCustomFieldFilterValuesRoute, async (c) =>
    c.json(
      await getCustomFieldFilterValues(c.req.valid("param").projectId),
      200,
    ),
  )
  .openapi(createCustomFieldRoute, async (c) => {
    const { projectId, name, type, required, defaultValue, options } =
      c.req.valid("json");

    return c.json(
      await createCustomField(
        projectId,
        name,
        type,
        required,
        defaultValue,
        options,
      ),
      200,
    );
  })
  .openapi(reorderCustomFieldsRoute, async (c) => {
    const { projectId } = c.req.valid("param");
    const { fields } = c.req.valid("json");

    return c.json(await reorderCustomFields(projectId, fields), 200);
  })
  .openapi(setCustomFieldValueRoute, async (c) => {
    return c.json(
      await setCustomFieldValue({
        ...c.req.valid("json"),
        userId: c.get("userId"),
        workspaceId: c.get("workspaceId"),
      }),
      200,
    );
  })
  .openapi(deleteCustomFieldRoute, async (c) =>
    c.json(await deleteCustomField(c.req.valid("param").id), 200),
  )
  .openapi(updateCustomFieldRoute, async (c) =>
    c.json(
      await updateCustomField(c.req.valid("param").id, c.req.valid("json")),
      200,
    ),
  );

export default customField;
