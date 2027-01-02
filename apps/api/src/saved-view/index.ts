import {
  apiRouter,
  createRoute,
  errorResponse,
  jsonResponse,
  z,
} from "../openapi";
import { requireWorkspacePermission } from "../utils/require-workspace-permission";
import { workspaceAccess } from "../utils/workspace-access-middleware";
import createSavedView from "./controllers/create-saved-view";
import deleteSavedView from "./controllers/delete-saved-view";
import getSavedViews from "./controllers/get-saved-views";
import updateSavedView from "./controllers/update-saved-view";
import { savedViewSchema } from "./response";
import {
  createSavedViewBody,
  savedViewParam,
  savedViewProjectParam,
  updateSavedViewBody,
} from "./schema";

// Views are personal, so anyone who can open the project can keep their own.
const middleware = [
  workspaceAccess.fromProject("projectId"),
  requireWorkspacePermission({ project: ["read"] }),
];

const accessErrors = {
  403: errorResponse("No access to the project, or missing read permission"),
  404: errorResponse("Project not found"),
};

const getSavedViewsRoute = createRoute({
  method: "get",
  operationId: "getSavedViews",
  path: "/project/{projectId}",
  tags: ["Saved Views"],
  summary: "Get saved views",
  description: "Get the current user's saved views of a project, oldest first.",
  middleware,
  request: { params: savedViewProjectParam },
  responses: {
    200: jsonResponse("Saved views", z.array(savedViewSchema)),
    ...accessErrors,
  },
});

const createSavedViewRoute = createRoute({
  method: "post",
  operationId: "createSavedView",
  path: "/project/{projectId}",
  tags: ["Saved Views"],
  summary: "Create saved view",
  description:
    "Save filters, sorting, display options and layout under a name. Only the current user can see the view.",
  middleware,
  request: {
    params: savedViewProjectParam,
    body: {
      required: true,
      content: { "application/json": { schema: createSavedViewBody } },
    },
  },
  responses: {
    201: jsonResponse("The saved view", savedViewSchema),
    400: errorResponse("Invalid request"),
    ...accessErrors,
    409: errorResponse("The user has too many saved views in this project"),
  },
});

const updateSavedViewRoute = createRoute({
  method: "patch",
  operationId: "updateSavedView",
  path: "/project/{projectId}/{id}",
  tags: ["Saved Views"],
  summary: "Update saved view",
  description:
    "Rename one of the current user's saved views or replace its config. Omitted fields are left unchanged.",
  middleware,
  request: {
    params: savedViewParam,
    body: {
      required: true,
      content: { "application/json": { schema: updateSavedViewBody } },
    },
  },
  responses: {
    200: jsonResponse("The updated view", savedViewSchema),
    400: errorResponse("Invalid request"),
    ...accessErrors,
    404: errorResponse("Project or saved view not found"),
  },
});

const deleteSavedViewRoute = createRoute({
  method: "delete",
  operationId: "deleteSavedView",
  path: "/project/{projectId}/{id}",
  tags: ["Saved Views"],
  summary: "Delete saved view",
  description: "Delete one of the current user's saved views.",
  middleware,
  request: { params: savedViewParam },
  responses: {
    200: jsonResponse("The deleted view", savedViewSchema),
    ...accessErrors,
    404: errorResponse("Project or saved view not found"),
  },
});

const savedView = apiRouter()
  .openapi(getSavedViewsRoute, async (c) =>
    c.json(
      await getSavedViews(c.req.valid("param").projectId, c.get("userId")),
      200,
    ),
  )
  .openapi(createSavedViewRoute, async (c) =>
    c.json(
      await createSavedView({
        ...c.req.valid("json"),
        projectId: c.req.valid("param").projectId,
        userId: c.get("userId"),
      }),
      201,
    ),
  )
  .openapi(updateSavedViewRoute, async (c) =>
    c.json(
      await updateSavedView(
        { ...c.req.valid("param"), userId: c.get("userId") },
        c.req.valid("json"),
      ),
      200,
    ),
  )
  .openapi(deleteSavedViewRoute, async (c) =>
    c.json(
      await deleteSavedView({
        ...c.req.valid("param"),
        userId: c.get("userId"),
      }),
      200,
    ),
  );

export default savedView;
