import {
  apiRouter,
  createRoute,
  errorResponse,
  jsonResponse,
} from "../openapi";
import { requireWorkspacePermission } from "../utils/require-workspace-permission";
import { workspaceAccess } from "../utils/workspace-access-middleware";
import createMilestone from "./controllers/create-milestone";
import deleteMilestone from "./controllers/delete-milestone";
import getMilestones from "./controllers/get-milestones";
import updateMilestone from "./controllers/update-milestone";
import { milestoneListSchema, milestoneSchema } from "./response";
import {
  createMilestoneBody,
  milestoneParam,
  projectIdParam,
  updateMilestoneBody,
} from "./schema";

const getMilestonesRoute = createRoute({
  method: "get",
  operationId: "getMilestones",
  path: "/{projectId}",
  tags: ["Milestones"],
  summary: "List milestones",
  description:
    "Get a project's milestones: active ones first, then by due date and title.",
  middleware: [
    workspaceAccess.fromProject("projectId"),
    requireWorkspacePermission({ project: ["read"] }),
  ] as const,
  request: { params: projectIdParam },
  responses: {
    200: jsonResponse("The project's milestones", milestoneListSchema),
    403: errorResponse("No access to the project, or missing read permission"),
    404: errorResponse("Project not found"),
  },
});

const createMilestoneRoute = createRoute({
  method: "post",
  operationId: "createMilestone",
  path: "/{projectId}",
  tags: ["Milestones"],
  summary: "Create milestone",
  description:
    "Add a milestone to a project. Titles are unique within a project. A project connected to GitLab creates the same milestone there.",
  middleware: [
    workspaceAccess.fromProject("projectId"),
    requireWorkspacePermission({ project: ["update"] }),
  ] as const,
  request: {
    params: projectIdParam,
    body: {
      required: true,
      content: { "application/json": { schema: createMilestoneBody } },
    },
  },
  responses: {
    200: jsonResponse("The created milestone", milestoneSchema),
    400: errorResponse("Invalid body"),
    403: errorResponse(
      "No access to the project, or missing project:update permission",
    ),
    404: errorResponse("Project not found"),
    409: errorResponse("The project already has a milestone with this title"),
  },
});

const updateMilestoneRoute = createRoute({
  method: "put",
  operationId: "updateMilestone",
  path: "/{id}",
  tags: ["Milestones"],
  summary: "Update milestone",
  description:
    "Rename, describe, reschedule, close or reopen a milestone. Omitted fields are left unchanged; description and dueDate accept null to clear them.",
  middleware: [
    workspaceAccess.fromMilestone("id"),
    requireWorkspacePermission({ project: ["update"] }),
  ] as const,
  request: {
    params: milestoneParam,
    body: {
      required: true,
      content: { "application/json": { schema: updateMilestoneBody } },
    },
  },
  responses: {
    200: jsonResponse("The updated milestone", milestoneSchema),
    400: errorResponse("Invalid body"),
    403: errorResponse(
      "No access to the project, or missing project:update permission",
    ),
    404: errorResponse("Milestone not found"),
    409: errorResponse("The project already has a milestone with this title"),
  },
});

const deleteMilestoneRoute = createRoute({
  method: "delete",
  operationId: "deleteMilestone",
  path: "/{id}",
  tags: ["Milestones"],
  summary: "Delete milestone",
  description:
    "Delete a milestone. Its tasks are kept and no longer belong to a milestone.",
  middleware: [
    workspaceAccess.fromMilestone("id"),
    requireWorkspacePermission({ project: ["update"] }),
  ] as const,
  request: { params: milestoneParam },
  responses: {
    200: jsonResponse("The deleted milestone", milestoneSchema),
    403: errorResponse(
      "No access to the project, or missing project:update permission",
    ),
    404: errorResponse("Milestone not found"),
  },
});

const milestone = apiRouter()
  .openapi(getMilestonesRoute, async (c) =>
    c.json(await getMilestones(c.req.valid("param").projectId), 200),
  )
  .openapi(createMilestoneRoute, async (c) =>
    c.json(
      await createMilestone(
        c.req.valid("param").projectId,
        c.req.valid("json"),
      ),
      200,
    ),
  )
  .openapi(updateMilestoneRoute, async (c) =>
    c.json(
      await updateMilestone(c.req.valid("param").id, c.req.valid("json")),
      200,
    ),
  )
  .openapi(deleteMilestoneRoute, async (c) =>
    c.json(await deleteMilestone(c.req.valid("param").id), 200),
  );

export default milestone;
