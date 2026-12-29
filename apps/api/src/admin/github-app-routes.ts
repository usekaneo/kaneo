import type { Context } from "hono";
import { HTTPException } from "hono/http-exception";
import {
  apiRouter,
  createRoute,
  errorResponse,
  jsonResponse,
} from "../openapi";
import { requireUserSession } from "../utils/require-user-session";
import { adminAuditRequest } from "./audit/admin-audit-request";
import deleteGithubApp from "./controllers/delete-github-app";
import finishGithubAppSetup from "./controllers/finish-github-app-setup";
import startGithubAppSetup from "./controllers/start-github-app-setup";
import updateGithubSignIn from "./controllers/update-github-sign-in";
import { readGithubAppSettings } from "./github-app/read-github-app-settings";
import {
  appParam,
  finishSetupBody,
  githubAppSettingsSchema,
  setupSchema,
  signInBody,
  startSetupBody,
} from "./github-app/schema";
import { requireInstanceAdmin } from "./roles/require-instance-admin";

function currentSessionId(c: Context) {
  const id: unknown = c.get("session")?.id;
  if (typeof id === "string" && id) return id;
  throw new HTTPException(403, { message: "Sign in to continue" });
}

const common = {
  tags: ["Admin"],
  middleware: [requireUserSession, requireInstanceAdmin],
};
const forbidden = errorResponse(
  "The caller is not an administrator or used an API key",
);
const access =
  "Requires the built-in administrator role. API keys are rejected.";
const settings = jsonResponse("GitHub App settings", githubAppSettingsSchema);
const body = <Schema>(schema: Schema) => ({
  body: { required: true, content: { "application/json": { schema } } },
});

const getRoute = createRoute({
  ...common,
  method: "get",
  operationId: "getInstanceGitHubApp",
  path: "/",
  summary: "Get the GitHub App",
  description: `Read the App created from Kaneo, without its credentials, and what depends on it. ${access}`,
  responses: { 200: settings, 403: forbidden },
});

const startRoute = createRoute({
  ...common,
  method: "post",
  operationId: "startInstanceGitHubAppSetup",
  path: "/setup",
  summary: "Start creating a GitHub App",
  description: `Returns a form to submit to GitHub, where the administrator confirms the new App. The request works once, for this session, within an hour. ${access}`,
  request: body(startSetupBody),
  responses: {
    200: jsonResponse("The form to submit to GitHub", setupSchema),
    400: errorResponse("Invalid organization name"),
    403: forbidden,
    409: errorResponse(
      "An App exists (code GITHUB_APP_EXISTS), the instance has no public address (code PUBLIC_URL_REQUIRED), environment variables set the App (code SETTING_LOCKED_BY_ENV), or secrets can't be stored (code ENCRYPTION_KEY_MISSING)",
    ),
  },
});

const finishRoute = createRoute({
  ...common,
  method: "post",
  operationId: "finishInstanceGitHubAppSetup",
  path: "/setup/finish",
  summary: "Finish creating a GitHub App",
  description: `Trades the code GitHub returned for the App's credentials and saves them encrypted. GitHub sign-in stays off. ${access}`,
  request: body(finishSetupBody),
  responses: {
    200: settings,
    400: errorResponse("The request was used, expired, or started elsewhere"),
    403: forbidden,
    409: errorResponse("An App exists or environment variables set it"),
    502: errorResponse("GitHub did not return the App"),
  },
});

const signInRoute = createRoute({
  ...common,
  method: "put",
  operationId: "updateInstanceGitHubSignIn",
  path: "/sign-in",
  summary: "Turn GitHub sign-in on or off",
  description: `Offer GitHub on the sign-in page. The caller must first link their own GitHub account with the current App. ${access}`,
  request: body(signInBody),
  responses: {
    200: settings,
    403: forbidden,
    409: errorResponse(
      "The caller has not linked their account (code GITHUB_LINK_REQUIRED), the App changed, or environment variables decide this",
    ),
  },
});

const deleteRoute = createRoute({
  ...common,
  method: "delete",
  operationId: "deleteInstanceGitHubApp",
  path: "/{appId}",
  summary: "Remove the GitHub App",
  description: `Delete the saved App and its credentials. Connected projects keep their links and stop syncing until someone reconnects them through a new App. The App stays on GitHub until someone deletes it there. ${access}`,
  request: { params: appParam },
  responses: {
    200: settings,
    403: forbidden,
    409: errorResponse("This App was already removed or replaced"),
  },
});

const adminGithubAppRoutes = apiRouter()
  .openapi(getRoute, async (c) =>
    c.json(await readGithubAppSettings(c.get("userId")), 200),
  )
  .openapi(startRoute, async (c) =>
    c.json(
      await startGithubAppSetup(c.req.valid("json"), currentSessionId(c)),
      200,
    ),
  )
  .openapi(finishRoute, async (c) =>
    c.json(
      await finishGithubAppSetup(
        c.req.valid("json"),
        { id: c.get("userId"), sessionId: currentSessionId(c) },
        adminAuditRequest(c),
      ),
      200,
    ),
  )
  .openapi(signInRoute, async (c) =>
    c.json(
      await updateGithubSignIn(
        c.req.valid("json"),
        c.get("userId"),
        adminAuditRequest(c),
      ),
      200,
    ),
  )
  .openapi(deleteRoute, async (c) =>
    c.json(
      await deleteGithubApp(
        c.req.valid("param").appId,
        c.get("userId"),
        adminAuditRequest(c),
      ),
      200,
    ),
  );

export default adminGithubAppRoutes;
