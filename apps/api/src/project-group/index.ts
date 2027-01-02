import {
  apiRouter,
  type BaseVariables,
  createRoute,
  errorResponse,
  jsonResponse,
} from "../openapi";
import { requireWorkspacePermission } from "../utils/require-workspace-permission";
import { workspaceAccess } from "../utils/workspace-access-middleware";
import createProjectGroup from "./controllers/create-project-group";
import deleteProjectGroup from "./controllers/delete-project-group";
import getProjectGroups from "./controllers/get-project-groups";
import updateProjectGroup from "./controllers/update-project-group";
import { projectGroupListSchema, projectGroupSchema } from "./response";
import {
  createProjectGroupBody,
  projectGroupParam,
  updateProjectGroupBody,
  workspaceIdQuery,
} from "./schema";

const listProjectGroupsRoute = createRoute({
  method: "get",
  operationId: "listProjectGroups",
  path: "/",
  tags: ["Project groups"],
  summary: "List project groups",
  description:
    "List a workspace's project groups in sidebar order, each with combined progress from its active projects.",
  middleware: [
    workspaceAccess.fromQuery(),
    requireWorkspacePermission({ project: ["read"] }),
  ] as const,
  request: { query: workspaceIdQuery },
  responses: {
    200: jsonResponse("List of project groups", projectGroupListSchema),
    400: errorResponse("Workspace ID could not be determined"),
    403: errorResponse("Missing read permission"),
    404: errorResponse("Workspace not found"),
  },
});

const createProjectGroupRoute = createRoute({
  method: "post",
  operationId: "createProjectGroup",
  path: "/",
  tags: ["Project groups"],
  summary: "Create project group",
  description:
    "Create a named group that projects can be assigned to. Groups render as collapsible sections in the sidebar with combined progress.",
  middleware: [
    workspaceAccess.fromBody(),
    requireWorkspacePermission({ project: ["create"] }),
  ] as const,
  request: {
    body: {
      required: true,
      content: {
        "application/json": { schema: createProjectGroupBody },
      },
    },
  },
  responses: {
    200: jsonResponse("The created project group", projectGroupSchema),
    400: errorResponse("Invalid body, or workspace ID could not be determined"),
    403: errorResponse("Missing project:create permission"),
    404: errorResponse("Workspace not found"),
  },
});

const updateProjectGroupRoute = createRoute({
  method: "put",
  operationId: "updateProjectGroup",
  path: "/{id}",
  tags: ["Project groups"],
  summary: "Update project group",
  description: "Rename a project group.",
  middleware: [
    workspaceAccess.fromProjectGroup(),
    requireWorkspacePermission({ project: ["update"] }),
  ] as const,
  request: {
    params: projectGroupParam,
    body: {
      required: true,
      content: {
        "application/json": { schema: updateProjectGroupBody },
      },
    },
  },
  responses: {
    200: jsonResponse("The updated project group", projectGroupSchema),
    400: errorResponse("Invalid body"),
    403: errorResponse(
      "No access to the group, or missing project:update permission",
    ),
    404: errorResponse("Project group not found"),
  },
});

const deleteProjectGroupRoute = createRoute({
  method: "delete",
  operationId: "deleteProjectGroup",
  path: "/{id}",
  tags: ["Project groups"],
  summary: "Delete project group",
  description:
    "Delete a project group. Its projects are kept and become ungrouped.",
  middleware: [
    workspaceAccess.fromProjectGroup(),
    requireWorkspacePermission({ project: ["delete"] }),
  ] as const,
  request: { params: projectGroupParam },
  responses: {
    200: jsonResponse("The deleted project group", projectGroupSchema),
    403: errorResponse(
      "No access to the group, or missing project:delete permission",
    ),
    404: errorResponse("Project group not found"),
  },
});

const projectGroup = apiRouter<BaseVariables & { workspaceId: string }>()
  .openapi(listProjectGroupsRoute, async (c) => {
    const workspaceId = c.get("workspaceId");
    const groups = await getProjectGroups(workspaceId, c.get("userId"));
    return c.json(groups, 200);
  })
  .openapi(createProjectGroupRoute, async (c) => {
    const { name } = c.req.valid("json");
    const workspaceId = c.get("workspaceId");
    return c.json(await createProjectGroup(workspaceId, name), 200);
  })
  .openapi(updateProjectGroupRoute, async (c) => {
    const { id } = c.req.valid("param");
    const { name } = c.req.valid("json");
    return c.json(await updateProjectGroup(id, name), 200);
  })
  .openapi(deleteProjectGroupRoute, async (c) => {
    const { id } = c.req.valid("param");
    return c.json(await deleteProjectGroup(id), 200);
  });

export default projectGroup;
