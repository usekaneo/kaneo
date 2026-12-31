import {
  apiRouter,
  createRoute,
  errorResponse,
  jsonResponse,
} from "../openapi";
import { requireUserSession } from "../utils/require-user-session";
import { adminAuditRequest } from "./audit/admin-audit-request";
import deleteEmailSettings from "./controllers/delete-email-settings";
import updateEmailCodeSignIn from "./controllers/update-email-code-sign-in";
import updateEmailSettings from "./controllers/update-email-settings";
import { readEmailSettings } from "./email/read-email-settings";
import {
  emailSettingsSchema,
  updateCodeSignInBody,
  updateEmailBody,
} from "./email/schema";
import { requireInstanceAdmin } from "./roles/require-instance-admin";

const common = {
  tags: ["Admin"],
  middleware: [requireUserSession, requireInstanceAdmin],
};
const forbidden = errorResponse(
  "The caller is not an administrator or used an API key",
);
const access =
  "Requires the built-in administrator role, because whoever controls the mail server can read password reset links. API keys are rejected.";

const getRoute = createRoute({
  ...common,
  method: "get",
  operationId: "getInstanceEmailSettings",
  path: "/",
  summary: "Get email settings",
  description: `Read the saved SMTP settings without the password, and whether environment variables override them. ${access}`,
  responses: {
    200: jsonResponse("Email settings", emailSettingsSchema),
    403: forbidden,
  },
});

const updateRoute = createRoute({
  ...common,
  method: "put",
  operationId: "updateInstanceEmailSettings",
  path: "/",
  summary: "Save email settings",
  description: `Turn off required email verification before editing. Connect and sign in to the mail server, then replace the saved SMTP settings. Nothing is saved when that fails. Sign-in codes turn off until a test email succeeds and an administrator turns them on again. ${access}`,
  request: {
    body: {
      required: true,
      content: { "application/json": { schema: updateEmailBody } },
    },
  },
  responses: {
    200: jsonResponse("The saved settings", emailSettingsSchema),
    400: errorResponse(
      "Invalid value, a host that is unknown or not public, a missing password for a new server or username, or a mail server Kaneo can't connect and sign in to",
    ),
    403: forbidden,
    409: errorResponse(
      "Environment SMTP (SETTING_LOCKED_BY_ENV), missing encryption key (ENCRYPTION_KEY_MISSING), required verification (EMAIL_VERIFICATION_REQUIRED), or a concurrent edit (SMTP_SETTINGS_CHANGED)",
    ),
  },
});

const deleteRoute = createRoute({
  ...common,
  method: "delete",
  operationId: "deleteInstanceEmailSettings",
  path: "/",
  summary: "Remove email settings",
  description: `Delete the saved SMTP settings and password. ${access}`,
  responses: {
    200: jsonResponse("Email settings", emailSettingsSchema),
    403: forbidden,
    409: errorResponse("Email verification is still required for new sign-ups"),
  },
});

const codeSignInRoute = createRoute({
  ...common,
  method: "put",
  operationId: "updateInstanceEmailCodeSignIn",
  path: "/code-sign-in",
  summary: "Turn email code sign-in on or off",
  description: `Replace the password form with emailed sign-in codes. Needs a successful test email with the saved settings. ${access}`,
  request: {
    body: {
      required: true,
      content: { "application/json": { schema: updateCodeSignInBody } },
    },
  },
  responses: {
    200: jsonResponse("Email settings", emailSettingsSchema),
    403: forbidden,
    409: errorResponse(
      "No successful test email (code SMTP_TEST_REQUIRED), or an environment variable decides this (code SETTING_LOCKED_BY_ENV)",
    ),
  },
});

const adminEmailRoutes = apiRouter()
  .openapi(getRoute, async (c) => c.json(await readEmailSettings(), 200))
  .openapi(updateRoute, async (c) =>
    c.json(
      await updateEmailSettings(c.req.valid("json"), adminAuditRequest(c)),
      200,
    ),
  )
  .openapi(deleteRoute, async (c) =>
    c.json(await deleteEmailSettings(adminAuditRequest(c)), 200),
  )
  .openapi(codeSignInRoute, async (c) =>
    c.json(
      await updateEmailCodeSignIn(
        c.req.valid("json").enabled,
        adminAuditRequest(c),
      ),
      200,
    ),
  );

export default adminEmailRoutes;
